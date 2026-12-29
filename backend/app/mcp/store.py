"""Encrypted per-user MCP config store (Supabase REST + in-memory fallback)."""

from __future__ import annotations

import datetime as dt
import json
import os
from typing import Any

import httpx

from app.mcp.crypto import decrypt_secret, encrypt_secret, mask_secret

# Encrypted in-memory fallback store keyed by user_id
_MEM_CONFIGS: dict[str, dict[str, Any]] = {}


def _supabase_url() -> str:
    return (os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")


def _supabase_key() -> str:
    return (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()


def _supabase_configured() -> bool:
    return bool(_supabase_url() and _supabase_key())


def _sb_headers(*, prefer: str | None = None) -> dict[str, str]:
    key = _supabase_key()
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _parse_headers_json(raw: str) -> dict[str, str]:
    if not raw or not raw.strip():
        return {}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return {str(k).strip(): str(v).strip() for k, v in parsed.items() if str(k).strip()}
    except Exception:
        pass
    return {}


async def save_user_mcp_config(
    *,
    user_id: str,
    server_url: str,
    transport: str = "auto",
    auth_token: str | None = None,
    custom_headers: dict[str, str] | None = None,
    poll_interval_sec: int = 5,
    enabled: bool = True,
    preserve_existing_secrets: bool = True,
) -> tuple[dict[str, Any], str]:
    """Persist encrypted MCP configuration for a user."""
    existing, _ = await load_user_mcp_config(user_id)

    if auth_token is not None and auth_token.strip() != "":
        auth_enc = encrypt_secret(auth_token.strip())
    elif preserve_existing_secrets and existing:
        auth_enc = existing.get("auth_header_encrypted", "")
    else:
        auth_enc = ""

    if custom_headers is not None:
        clean_headers = {str(k).strip(): str(v).strip() for k, v in custom_headers.items() if str(k).strip()}
        hdr_enc = encrypt_secret(json.dumps(clean_headers)) if clean_headers else ""
    elif preserve_existing_secrets and existing:
        hdr_enc = existing.get("custom_headers_encrypted", "")
    else:
        hdr_enc = ""

    row = {
        "user_id": user_id,
        "server_url": server_url.strip(),
        "transport": transport if transport in ("auto", "streamable_http", "sse") else "auto",
        "auth_header_encrypted": auth_enc,
        "custom_headers_encrypted": hdr_enc,
        "poll_interval_sec": max(3, min(60, int(poll_interval_sec))),
        "enabled": bool(enabled),
        "updated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
    }

    if _supabase_configured():
        url = f"{_supabase_url()}/rest/v1/mcp_configs"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    url,
                    headers=_sb_headers(prefer="resolution=merge-duplicates,return=representation"),
                    params={"on_conflict": "user_id"},
                    json=row,
                )
                if resp.status_code in (200, 201):
                    data = resp.json()
                    saved = data[0] if isinstance(data, list) and data else row
                    _MEM_CONFIGS[user_id] = saved
                    return saved, "supabase"
        except Exception:
            pass

    _MEM_CONFIGS[user_id] = row
    return row, "memory_dev"


async def load_user_mcp_config(user_id: str) -> tuple[dict[str, Any] | None, str]:
    """Load raw encrypted config record for internal backend use only."""
    if _supabase_configured():
        url = f"{_supabase_url()}/rest/v1/mcp_configs"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    url,
                    headers=_sb_headers(),
                    params={"user_id": f"eq.{user_id}", "select": "*", "limit": "1"},
                )
                if resp.status_code == 200:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        _MEM_CONFIGS[user_id] = rows[0]
                        return rows[0], "supabase"
                    return None, "supabase"
        except Exception:
            pass
    return _MEM_CONFIGS.get(user_id), "memory_dev"


def resolve_auth_headers(config_row: dict[str, Any] | None) -> dict[str, str]:
    """Decrypt and assemble outbound HTTP headers for MCP calls."""
    if not config_row:
        return {}
    headers: dict[str, str] = {}
    raw_hdrs = decrypt_secret(config_row.get("custom_headers_encrypted", ""))
    headers.update(_parse_headers_json(raw_hdrs))

    auth_token = decrypt_secret(config_row.get("auth_header_encrypted", ""))
    if auth_token:
        if ":" in auth_token and auth_token.lower().startswith(("x-", "authorization:")):
            k, v = auth_token.split(":", 1)
            headers[k.strip()] = v.strip()
        elif auth_token.lower().startswith("bearer "):
            headers["Authorization"] = auth_token
        else:
            headers["Authorization"] = f"Bearer {auth_token}"
    return headers


def to_public_config(config_row: dict[str, Any] | None, storage: str) -> dict[str, Any]:
    """Return UI-safe MCP configuration without exposing decrypted secrets."""
    if not config_row:
        return {
            "configured": False,
            "server_url": "",
            "transport": "auto",
            "has_auth": False,
            "auth_masked": "",
            "has_custom_headers": False,
            "custom_header_keys": [],
            "poll_interval_sec": 5,
            "enabled": False,
            "storage": storage,
            "updated_at": None,
        }
    auth_plain = decrypt_secret(config_row.get("auth_header_encrypted", ""))
    hdr_plain = decrypt_secret(config_row.get("custom_headers_encrypted", ""))
    hdr_dict = _parse_headers_json(hdr_plain)
    return {
        "configured": True,
        "server_url": config_row.get("server_url", ""),
        "transport": config_row.get("transport", "auto"),
        "has_auth": bool(auth_plain),
        "auth_masked": mask_secret(auth_plain),
        "has_custom_headers": bool(hdr_dict),
        "custom_header_keys": sorted(hdr_dict.keys()),
        "poll_interval_sec": int(config_row.get("poll_interval_sec", 5)),
        "enabled": bool(config_row.get("enabled", False)),
        "storage": storage,
        "updated_at": config_row.get("updated_at"),
    }
