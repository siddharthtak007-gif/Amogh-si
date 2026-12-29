"""Protected FastAPI router for NSE Live Data MCP Client + SSE stream."""

from __future__ import annotations

import asyncio
import json
import os
import re
import time
from typing import Any, AsyncIterator

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.mcp.client import mcp_manager, probe_mcp_server, validate_mcp_url
from app.mcp.store import (
    load_user_mcp_config,
    resolve_auth_headers,
    save_user_mcp_config,
    to_public_config,
)

router = APIRouter(prefix="/api/mcp", tags=["mcp"])

_SAFE_USER_RE = re.compile(r"[^a-zA-Z0-9._:@-]")


async def require_mcp_auth(request: Request) -> str:
    """Protect all /api/mcp/* routes using existing dashboard auth conventions.

    Accepts:
      1. Valid Supabase Auth JWT in `Authorization: Bearer <token>` (verified with Supabase).
      2. Existing AMOGH dashboard cookie `custom_auth=1` (same-origin).
      3. Cross-origin dashboard header `X-Amogh-Auth: 1` (set by logged-in Dashboard client).

    Rejects unauthenticated requests with HTTP 401.
    """
    auth_header = request.headers.get("authorization", "").strip()
    sb_url = (os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
    sb_anon = (os.getenv("SUPABASE_ANON_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()

    if auth_header.lower().startswith("bearer ") and sb_url and sb_anon:
        token = auth_header[7:].strip()
        if token:
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    resp = await client.get(
                        f"{sb_url}/auth/v1/user",
                        headers={"Authorization": f"Bearer {token}", "apikey": sb_anon},
                    )
                    if resp.status_code == 200:
                        uid = str(resp.json().get("id") or "").strip()
                        if uid:
                            return _SAFE_USER_RE.sub("_", uid)[:80]
            except Exception:
                pass

    cookie_ok = request.cookies.get("custom_auth") == "1"
    header_ok = request.headers.get("x-amogh-auth") == "1"
    if cookie_ok or header_ok:
        raw_user = (
            request.headers.get("x-mcp-user")
            or request.query_params.get("user_id")
            or "default_trader"
        ).strip()
        cleaned = _SAFE_USER_RE.sub("_", raw_user)[:80]
        return cleaned or "default_trader"

    raise HTTPException(
        status_code=401,
        detail="Authentication required. Sign in to the AMOGH dashboard to configure MCP.",
    )


class McpTestRequest(BaseModel):
    server_url: str = Field(..., min_length=8)
    transport: str = Field("auto", pattern="^(auto|streamable_http|sse)$")
    auth_token: str | None = None
    custom_headers: dict[str, str] | None = None


class McpConnectRequest(McpTestRequest):
    poll_interval_sec: int = Field(5, ge=3, le=60)
    symbol: str = Field("NIFTY", min_length=1, max_length=24)


def _merge_outbound_headers(
    existing_row: dict[str, Any] | None,
    auth_token: str | None,
    custom_headers: dict[str, str] | None,
) -> dict[str, str]:
    headers = resolve_auth_headers(existing_row) if existing_row else {}
    if custom_headers:
        for k, v in custom_headers.items():
            if str(k).strip():
                headers[str(k).strip()] = str(v).strip()
    if auth_token and auth_token.strip():
        tok = auth_token.strip()
        if ":" in tok and tok.lower().startswith(("x-", "authorization:")):
            k, v = tok.split(":", 1)
            headers[k.strip()] = v.strip()
        elif tok.lower().startswith("bearer "):
            headers["Authorization"] = tok
        else:
            headers["Authorization"] = f"Bearer {tok}"
    return headers


@router.get("/config")
async def get_mcp_config(user_id: str = Depends(require_mcp_auth)) -> dict[str, Any]:
    row, storage = await load_user_mcp_config(user_id)
    session = mcp_manager.get_session(user_id)
    return {
        "config": to_public_config(row, storage),
        "state": session.public_status(),
    }


@router.get("/status")
async def get_mcp_status(user_id: str = Depends(require_mcp_auth)) -> dict[str, Any]:
    session = mcp_manager.get_session(user_id)
    return session.public_status()


@router.post("/test")
async def test_mcp_connection(
    body: McpTestRequest,
    user_id: str = Depends(require_mcp_auth),
) -> dict[str, Any]:
    try:
        url = validate_mcp_url(body.server_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    existing, _ = await load_user_mcp_config(user_id)
    headers = _merge_outbound_headers(existing, body.auth_token, body.custom_headers)

    try:
        result = await probe_mcp_server(
            server_url=url,
            transport=body.transport,
            headers=headers,
        )
        return result
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"MCP handshake failed: {exc}",
        ) from exc


@router.post("/connect")
async def connect_mcp(
    body: McpConnectRequest,
    user_id: str = Depends(require_mcp_auth),
) -> dict[str, Any]:
    try:
        url = validate_mcp_url(body.server_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    saved, storage = await save_user_mcp_config(
        user_id=user_id,
        server_url=url,
        transport=body.transport,
        auth_token=body.auth_token,
        custom_headers=body.custom_headers,
        poll_interval_sec=body.poll_interval_sec,
        enabled=True,
        preserve_existing_secrets=True,
    )
    headers = resolve_auth_headers(saved)
    try:
        state = await mcp_manager.connect_user(
            user_id=user_id,
            server_url=url,
            transport=body.transport,
            headers=headers,
            poll_interval_sec=body.poll_interval_sec,
            symbol=body.symbol,
        )
    except Exception as exc:
        # Mark disabled on hard failure? Keep config saved so user can inspect & retry easily.
        return {
            "ok": False,
            "error": str(exc),
            "config": to_public_config(saved, storage),
            "state": mcp_manager.get_session(user_id).public_status(),
        }

    return {
        "ok": True,
        "config": to_public_config(saved, storage),
        "state": state,
    }


@router.post("/disconnect")
async def disconnect_mcp(user_id: str = Depends(require_mcp_auth)) -> dict[str, Any]:
    existing, storage = await load_user_mcp_config(user_id)
    if existing:
        existing, storage = await save_user_mcp_config(
            user_id=user_id,
            server_url=existing.get("server_url", ""),
            transport=existing.get("transport", "auto"),
            poll_interval_sec=int(existing.get("poll_interval_sec", 5)),
            enabled=False,
            preserve_existing_secrets=True,
        )
    state = await mcp_manager.disconnect_user(user_id)
    return {
        "ok": True,
        "config": to_public_config(existing, storage),
        "state": state,
    }


def _sse_frame(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


@router.get("/stream")
async def stream_mcp_data(
    request: Request,
    symbol: str = Query("NIFTY"),
    user_id: str = Depends(require_mcp_auth),
) -> StreamingResponse:
    """Server-Sent Events (SSE) stream pushing normalized NSE MCP F&O updates."""
    mcp_manager.set_symbol(user_id, symbol)
    await mcp_manager.ensure_running_from_store(user_id)

    async def event_gen() -> AsyncIterator[str]:
        q = mcp_manager.subscribe(user_id)
        try:
            session = mcp_manager.get_session(user_id)
            yield _sse_frame("status", session.public_status())
            if session.latest_payload and session.status == "connected":
                yield _sse_frame("snapshot", session.latest_payload)

            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15.0)
                    ev = str(msg.get("event") or "message")
                    data = msg.get("data") or {}
                    yield _sse_frame(ev, data)
                except asyncio.TimeoutError:
                    yield _sse_frame("heartbeat", {"ts": int(time.time()), "status": session.status})
        finally:
            mcp_manager.unsubscribe(user_id, q)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
