"""Modular NSE Live Data MCP Client & Normalization Engine.

Supports the official Python `mcp` SDK (`sse_client` / `streamablehttp_client`)
when installed, with a standards-compliant Streamable HTTP JSON-RPC 2.0 `httpx`
fallback for slim runtimes. Automatically discovers NSE F&O tools, polls within
rate limits, and normalizes payloads into AMOGH's OptionContract / Candle /
ChainMetrics / Prediction schema.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse

import httpx

from app.instruments import get_instrument
from app.mcp.store import load_user_mcp_config, resolve_auth_headers
from app.models.schemas import Candle, OptionContract, OptionType

logger = logging.getLogger("amogh.mcp")

# Optional official Python MCP SDK imports
try:
    from mcp import ClientSession  # type: ignore
    from mcp.client.sse import sse_client  # type: ignore

    HAS_MCP_SDK = True
except Exception:  # pragma: no cover
    ClientSession = None  # type: ignore
    sse_client = None  # type: ignore
    HAS_MCP_SDK = False

try:
    from mcp.client.streamable_http import streamablehttp_client  # type: ignore

    HAS_STREAMABLE_HTTP_SDK = True
except Exception:  # pragma: no cover
    streamablehttp_client = None  # type: ignore
    HAS_STREAMABLE_HTTP_SDK = False

BLOCKED_HOSTS = {
    "169.254.169.254",
    "metadata.google.internal",
    "metadata.azure.com",
}


def validate_mcp_url(url: str) -> str:
    """Validate MCP server URL scheme and guard against obvious SSRF targets."""
    cleaned = (url or "").strip()
    if not cleaned:
        raise ValueError("MCP Server URL is required.")
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("MCP Server URL must start with http:// or https://.")
    if not parsed.hostname:
        raise ValueError("MCP Server URL is missing a valid hostname.")
    if parsed.username or parsed.password:
        raise ValueError("Do not embed credentials inside the URL; use the Auth field instead.")
    host = parsed.hostname.lower()
    if host in BLOCKED_HOSTS:
        raise ValueError("This host is blocked for security reasons.")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_link_local or ip.is_multicast:
            raise ValueError("Link-local and multicast MCP endpoints are not allowed.")
    except ValueError as exc:
        if "not allowed" in str(exc):
            raise
    return cleaned


def _classify_tools(tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Tag discovered MCP tools with NSE F&O capabilities."""
    classified: list[dict[str, Any]] = []
    for t in tools:
        name = str(t.get("name", "")).strip()
        desc = str(t.get("description", "")).strip()
        hay = f"{name} {desc}".lower()
        caps: list[str] = []
        if any(k in hay for k in ("option_chain", "option chain", "chain", "optchain")):
            caps.append("option_chain")
        if any(k in hay for k in ("quote", "ltp", "price", "spot", "ticker", "live")):
            caps.append("quote")
        if any(k in hay for k in ("future", "fut", "nifty", "banknifty")):
            caps.append("futures")
        if any(k in hay for k in ("oi", "open_interest", "open interest")):
            caps.append("oi")
        if any(k in hay for k in ("greek", "delta", "theta", "gamma", "vega", "iv")):
            caps.append("greeks")
        if any(k in hay for k in ("candle", "ohlc", "intraday", "history", "bar")):
            caps.append("candles")
        classified.append(
            {
                "name": name,
                "description": desc[:240],
                "capabilities": caps or ["general"],
                "input_schema": t.get("inputSchema") or t.get("input_schema") or {},
            }
        )
    return classified


def _pick_tool(tools: list[dict[str, Any]], capability: str) -> dict[str, Any] | None:
    for t in tools:
        if capability in (t.get("capabilities") or []):
            return t
    return None


def _build_tool_args(tool: dict[str, Any], symbol: str) -> dict[str, Any]:
    """Infer common symbol argument names from the tool's JSON inputSchema."""
    schema = tool.get("input_schema") or {}
    props = schema.get("properties") if isinstance(schema, dict) else {}
    if not isinstance(props, dict) or not props:
        return {"symbol": symbol}
    for key in ("symbol", "underlying", "ticker", "index", "instrument", "name", "tradingsymbol"):
        if key in props:
            return {key: symbol}
    required = schema.get("required") if isinstance(schema, dict) else []
    if isinstance(required, list) and required:
        first_req = str(required[0])
        return {first_req: symbol}
    return {}


def _extract_json_payload(result: Any) -> Any:
    """Extract structured JSON from MCP CallToolResult or raw JSON-RPC response."""
    if result is None:
        return None
    if isinstance(result, (dict, list)):
        # Standard MCP tool result object: {"content": [{"type": "text", "text": "..."}], "structuredContent": ...}
        if isinstance(result, dict):
            if "structuredContent" in result and result["structuredContent"] is not None:
                return result["structuredContent"]
            content = result.get("content")
            if isinstance(content, list):
                for item in content:
                    if isinstance(item, dict) and item.get("type") == "text":
                        txt = str(item.get("text", "")).strip()
                        if not txt:
                            continue
                        try:
                            return json.loads(txt)
                        except Exception:
                            return {"text": txt}
        return result
    # Official SDK CallToolResult object
    structured = getattr(result, "structuredContent", None)
    if structured is not None:
        return structured
    content = getattr(result, "content", None)
    if isinstance(content, list):
        for item in content:
            txt = getattr(item, "text", None)
            if isinstance(txt, str) and txt.strip():
                try:
                    return json.loads(txt)
                except Exception:
                    return {"text": txt.strip()}
    return None


def _parse_rpc_response(resp: httpx.Response) -> dict[str, Any]:
    """Parse either JSON or SSE `data:` frame from Streamable HTTP MCP servers."""
    ctype = (resp.headers.get("content-type") or "").lower()
    if "text/event-stream" in ctype:
        last_obj: dict[str, Any] = {}
        for line in resp.text.splitlines():
            if line.startswith("data:"):
                raw = line[5:].strip()
                if not raw or raw == "[DONE]":
                    continue
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, dict):
                        last_obj = parsed
                except Exception:
                    continue
        if last_obj:
            return last_obj
        raise RuntimeError("MCP server returned empty SSE response.")
    data = resp.json()
    return data if isinstance(data, dict) else {"result": data}


class _HttpRpcClient:
    """Minimal standards-compliant MCP Streamable HTTP JSON-RPC 2.0 client."""

    def __init__(self, url: str, headers: dict[str, str], timeout: float = 12.0):
        self.url = url
        self.base_headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            **headers,
        }
        self.timeout = timeout
        self.session_id: str | None = None
        self._id = 0

    def _next_id(self) -> int:
        self._id += 1
        return self._id

    def _headers(self) -> dict[str, str]:
        h = dict(self.base_headers)
        if self.session_id:
            h["mcp-session-id"] = self.session_id
        return h

    async def rpc(self, client: httpx.AsyncClient, method: str, params: dict[str, Any] | None = None) -> Any:
        body: dict[str, Any] = {
            "jsonrpc": "2.0",
            "id": self._next_id(),
            "method": method,
        }
        if params is not None:
            body["params"] = params
        resp = await client.post(self.url, headers=self._headers(), json=body, timeout=self.timeout)
        sid = resp.headers.get("mcp-session-id")
        if sid:
            self.session_id = sid
        if resp.status_code >= 400:
            raise RuntimeError(f"MCP HTTP {resp.status_code}: {resp.text[:220]}")
        parsed = _parse_rpc_response(resp)
        if "error" in parsed and parsed["error"]:
            err = parsed["error"]
            msg = err.get("message") if isinstance(err, dict) else str(err)
            raise RuntimeError(f"MCP RPC error: {msg}")
        return parsed.get("result")

    async def notify(self, client: httpx.AsyncClient, method: str, params: dict[str, Any] | None = None) -> None:
        body: dict[str, Any] = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            body["params"] = params
        try:
            await client.post(self.url, headers=self._headers(), json=body, timeout=6.0)
        except Exception:
            pass

    async def initialize(self, client: httpx.AsyncClient) -> dict[str, Any]:
        result = await self.rpc(
            client,
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "amogh-fo-dashboard", "version": "1.0.0"},
            },
        )
        await self.notify(client, "notifications/initialized", {})
        return result if isinstance(result, dict) else {}

    async def list_tools(self, client: httpx.AsyncClient) -> list[dict[str, Any]]:
        result = await self.rpc(client, "tools/list", {})
        tools = result.get("tools", []) if isinstance(result, dict) else []
        return [t for t in tools if isinstance(t, dict)]

    async def call_tool(self, client: httpx.AsyncClient, name: str, arguments: dict[str, Any]) -> Any:
        result = await self.rpc(client, "tools/call", {"name": name, "arguments": arguments})
        return _extract_json_payload(result)


async def probe_mcp_server(
    *,
    server_url: str,
    transport: str = "auto",
    headers: dict[str, str] | None = None,
    timeout: float = 12.0,
) -> dict[str, Any]:
    """Perform MCP handshake + tools/list using official SDK when available, else HTTP JSON-RPC."""
    url = validate_mcp_url(server_url)
    hdrs = headers or {}
    t0 = time.perf_counter()

    # 1. Prefer official Python MCP SDK when installed
    if HAS_MCP_SDK:
        sdk_errors: list[str] = []
        candidates: list[str]
        if transport == "sse":
            candidates = ["sse"]
        elif transport == "streamable_http":
            candidates = ["streamable_http"]
        else:
            candidates = ["streamable_http", "sse"] if not url.lower().endswith("/sse") else ["sse", "streamable_http"]

        for mode in candidates:
            try:
                if mode == "streamable_http" and HAS_STREAMABLE_HTTP_SDK and streamablehttp_client is not None:
                    async with streamablehttp_client(url, headers=hdrs) as streams:
                        read_s, write_s = streams[0], streams[1]
                        async with ClientSession(read_s, write_s) as session:
                            init_res = await asyncio.wait_for(session.initialize(), timeout=timeout)
                            tool_res = await asyncio.wait_for(session.list_tools(), timeout=timeout)
                            raw_tools = [
                                {
                                    "name": t.name,
                                    "description": getattr(t, "description", "") or "",
                                    "inputSchema": getattr(t, "inputSchema", {}) or {},
                                }
                                for t in getattr(tool_res, "tools", [])
                            ]
                            server_info = getattr(init_res, "serverInfo", None)
                            return {
                                "ok": True,
                                "transport": "streamable_http",
                                "sdk": "mcp",
                                "server_name": getattr(server_info, "name", "NSE MCP Server") if server_info else "NSE MCP Server",
                                "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
                                "tools": _classify_tools(raw_tools),
                            }
                elif mode == "sse" and sse_client is not None:
                    async with sse_client(url, headers=hdrs) as (read_s, write_s):
                        async with ClientSession(read_s, write_s) as session:
                            init_res = await asyncio.wait_for(session.initialize(), timeout=timeout)
                            tool_res = await asyncio.wait_for(session.list_tools(), timeout=timeout)
                            raw_tools = [
                                {
                                    "name": t.name,
                                    "description": getattr(t, "description", "") or "",
                                    "inputSchema": getattr(t, "inputSchema", {}) or {},
                                }
                                for t in getattr(tool_res, "tools", [])
                            ]
                            server_info = getattr(init_res, "serverInfo", None)
                            return {
                                "ok": True,
                                "transport": "sse",
                                "sdk": "mcp",
                                "server_name": getattr(server_info, "name", "NSE MCP Server") if server_info else "NSE MCP Server",
                                "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
                                "tools": _classify_tools(raw_tools),
                            }
            except Exception as exc:
                sdk_errors.append(f"{mode}: {exc}")

        if transport == "sse" and sdk_errors:
            raise RuntimeError("; ".join(sdk_errors))

    # 2. Standards-compliant Streamable HTTP JSON-RPC 2.0 fallback via httpx
    rpc = _HttpRpcClient(url, hdrs, timeout=timeout)
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        init_res = await rpc.initialize(client)
        raw_tools = await rpc.list_tools(client)
        info = init_res.get("serverInfo") if isinstance(init_res, dict) else {}
        server_name = info.get("name", "NSE MCP Server") if isinstance(info, dict) else "NSE MCP Server"
        return {
            "ok": True,
            "transport": "streamable_http",
            "sdk": "httpx_jsonrpc",
            "server_name": server_name,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
            "tools": _classify_tools(raw_tools),
        }


async def _call_tool_once(
    *,
    server_url: str,
    transport: str,
    headers: dict[str, str],
    tool_name: str,
    arguments: dict[str, Any],
    timeout: float = 12.0,
) -> Any:
    """Invoke a single MCP tool cleanly."""
    if HAS_MCP_SDK:
        if transport == "sse" and sse_client is not None:
            async with sse_client(server_url, headers=headers) as (read_s, write_s):
                async with ClientSession(read_s, write_s) as session:
                    await asyncio.wait_for(session.initialize(), timeout=timeout)
                    res = await asyncio.wait_for(session.call_tool(tool_name, arguments), timeout=timeout)
                    return _extract_json_payload(res)
        if transport == "streamable_http" and HAS_STREAMABLE_HTTP_SDK and streamablehttp_client is not None:
            async with streamablehttp_client(server_url, headers=headers) as streams:
                read_s, write_s = streams[0], streams[1]
                async with ClientSession(read_s, write_s) as session:
                    await asyncio.wait_for(session.initialize(), timeout=timeout)
                    res = await asyncio.wait_for(session.call_tool(tool_name, arguments), timeout=timeout)
                    return _extract_json_payload(res)

    rpc = _HttpRpcClient(server_url, headers, timeout=timeout)
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        await rpc.initialize(client)
        return await rpc.call_tool(client, tool_name, arguments)


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        if val is None or val == "":
            return default
        if isinstance(val, str):
            val = val.replace(",", "").replace("₹", "").strip()
        return float(val)
    except Exception:
        return default


def _safe_int(val: Any, default: int = 0) -> int:
    try:
        return int(round(_safe_float(val, float(default))))
    except Exception:
        return default


def _parse_contracts_and_spot(raw: Any, fallback_spot: float) -> tuple[float, list[OptionContract]]:
    """Normalize common NSE option-chain JSON shapes into OptionContract[]."""
    spot = fallback_spot
    contracts: list[OptionContract] = []
    if not raw:
        return spot, contracts

    rows: list[Any] = []
    if isinstance(raw, dict):
        spot = _safe_float(
            raw.get("underlyingValue")
            or raw.get("spot")
            or raw.get("ltp")
            or raw.get("lastPrice")
            or raw.get("last_price")
            or (raw.get("records") or {}).get("underlyingValue")
            or fallback_spot,
            fallback_spot,
        )
        if isinstance(raw.get("records"), dict) and isinstance(raw["records"].get("data"), list):
            rows = raw["records"]["data"]
        elif isinstance(raw.get("option_chain"), list):
            rows = raw["option_chain"]
        elif isinstance(raw.get("chain"), list):
            rows = raw["chain"]
        elif isinstance(raw.get("options"), list):
            rows = raw["options"]
        elif isinstance(raw.get("data"), list):
            rows = raw["data"]
        elif isinstance(raw.get("filtered"), dict) and isinstance(raw["filtered"].get("data"), list):
            rows = raw["filtered"]["data"]
    elif isinstance(raw, list):
        rows = raw

    for row in rows:
        if not isinstance(row, dict):
            continue
        # Shape A: NSE nested {strikePrice: ..., CE: {...}, PE: {...}}
        if "CE" in row or "PE" in row:
            strike = _safe_float(row.get("strikePrice") or row.get("strike") or row.get("strike_price"))
            if strike <= 0:
                continue
            for opt_code in ("CE", "PE"):
                leg = row.get(opt_code)
                if not isinstance(leg, dict):
                    continue
                ltp = _safe_float(leg.get("lastPrice") or leg.get("ltp") or leg.get("close"))
                bid = _safe_float(leg.get("bidprice") or leg.get("bid") or ltp * 0.995)
                ask = _safe_float(leg.get("askPrice") or leg.get("ask") or ltp * 1.005)
                oi = _safe_int(leg.get("openInterest") or leg.get("oi"))
                oi_chg = _safe_int(leg.get("changeinOpenInterest") or leg.get("oi_change") or leg.get("oiChange"))
                vol = _safe_int(leg.get("totalTradedVolume") or leg.get("volume"))
                iv_raw = _safe_float(leg.get("impliedVolatility") or leg.get("iv"), 0.15)
                iv = iv_raw / 100.0 if iv_raw > 1.5 else iv_raw
                contracts.append(
                    OptionContract(
                        strike=strike,
                        option_type=OptionType(opt_code),
                        ltp=max(0.05, ltp),
                        bid=max(0.05, bid),
                        ask=max(0.05, ask),
                        oi=max(0, oi),
                        oi_change=oi_chg,
                        volume=max(0, vol),
                        iv=max(0.01, iv),
                    )
                )
        # Shape B: Flat {strike, option_type, ltp, oi, ...}
        elif row.get("option_type") in ("CE", "PE") or row.get("type") in ("CE", "PE"):
            strike = _safe_float(row.get("strike") or row.get("strikePrice"))
            opt_code = str(row.get("option_type") or row.get("type")).upper()
            if strike <= 0:
                continue
            ltp = _safe_float(row.get("ltp") or row.get("lastPrice"))
            iv_raw = _safe_float(row.get("iv") or row.get("impliedVolatility"), 0.15)
            iv = iv_raw / 100.0 if iv_raw > 1.5 else iv_raw
            contracts.append(
                OptionContract(
                    strike=strike,
                    option_type=OptionType(opt_code),
                    ltp=max(0.05, ltp),
                    bid=max(0.05, _safe_float(row.get("bid") or ltp * 0.995)),
                    ask=max(0.05, _safe_float(row.get("ask") or ltp * 1.005)),
                    oi=max(0, _safe_int(row.get("oi") or row.get("openInterest"))),
                    oi_change=_safe_int(row.get("oi_change") or row.get("changeinOpenInterest")),
                    volume=max(0, _safe_int(row.get("volume") or row.get("totalTradedVolume"))),
                    iv=max(0.01, iv),
                )
            )
    return spot, contracts


def _parse_candles(raw: Any) -> list[Candle]:
    if not isinstance(raw, dict) and not isinstance(raw, list):
        return []
    rows = raw if isinstance(raw, list) else (
        raw.get("candles") or raw.get("ohlc") or raw.get("bars") or raw.get("history") or []
    )
    out: list[Candle] = []
    for r in rows:
        if isinstance(r, dict):
            ts = _safe_int(r.get("time") or r.get("timestamp") or r.get("ts"))
            if ts > 10_000_000_000:
                ts = ts // 1000
            if ts <= 0:
                continue
            c = _safe_float(r.get("close") or r.get("c"))
            if c <= 0:
                continue
            o = _safe_float(r.get("open") or r.get("o"), c)
            h = _safe_float(r.get("high") or r.get("h"), max(o, c))
            l = _safe_float(r.get("low") or r.get("l"), min(o, c))
            v = _safe_float(r.get("volume") or r.get("v"), 0.0)
            out.append(Candle(time=ts, open=o, high=h, low=l, close=c, volume=v))
        elif isinstance(r, (list, tuple)) and len(r) >= 5:
            ts = _safe_int(r[0])
            if ts > 10_000_000_000:
                ts = ts // 1000
            if ts <= 0:
                continue
            o, h, l, c = _safe_float(r[1]), _safe_float(r[2]), _safe_float(r[3]), _safe_float(r[4])
            v = _safe_float(r[5], 0.0) if len(r) > 5 else 0.0
            out.append(Candle(time=ts, open=o, high=h, low=l, close=c, volume=v))
    return out[-120:]


def _extract_spot_from_quote(raw: Any) -> float | None:
    if isinstance(raw, dict):
        for k in ("ltp", "lastPrice", "last_price", "price", "spot", "underlyingValue", "close"):
            val = _safe_float(raw.get(k), 0.0)
            if val > 0:
                return val
        nested = raw.get("data") or raw.get("quote")
        if isinstance(nested, dict):
            return _extract_spot_from_quote(nested)
        if isinstance(raw.get("text"), str):
            return _extract_spot_from_quote(raw["text"])
    elif isinstance(raw, str):
        m = re.search(r"(\d{2,6}(?:\.\d{1,2})?)", raw.replace(",", ""))
        if m:
            val = _safe_float(m.group(1), 0.0)
            if val > 0:
                return val
    return None


@dataclass
class McpSessionState:
    user_id: str
    status: str = "disconnected"  # connected | connecting | disconnected | error
    server_url: str = ""
    server_name: str = ""
    transport: str = "auto"
    sdk: str = ""
    poll_interval_sec: int = 5
    symbol: str = "NIFTY"
    tools: list[dict[str, Any]] = field(default_factory=list)
    last_error: str | None = None
    last_sync_ts: int | None = None
    last_latency_ms: float | None = None
    consecutive_errors: int = 0
    latest_payload: dict[str, Any] | None = None
    candle_history: dict[str, list[Candle]] = field(default_factory=dict)
    task: asyncio.Task[None] | None = None
    subscribers: list[asyncio.Queue[dict[str, Any]]] = field(default_factory=list)

    def public_status(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "server_url": self.server_url,
            "server_name": self.server_name,
            "transport": self.transport,
            "sdk": self.sdk,
            "poll_interval_sec": self.poll_interval_sec,
            "symbol": self.symbol,
            "tool_count": len(self.tools),
            "tools": self.tools,
            "last_error": self.last_error,
            "last_sync_ts": self.last_sync_ts,
            "last_latency_ms": self.last_latency_ms,
        }


class McpManager:
    """Manages isolated per-user MCP polling sessions and SSE fan-out queues."""

    def __init__(self) -> None:
        self._sessions: dict[str, McpSessionState] = {}

    def get_session(self, user_id: str) -> McpSessionState:
        if user_id not in self._sessions:
            self._sessions[user_id] = McpSessionState(user_id=user_id)
        return self._sessions[user_id]

    def set_symbol(self, user_id: str, symbol: str) -> None:
        sym = (symbol or "NIFTY").strip().upper()
        if sym:
            self.get_session(user_id).symbol = sym

    def subscribe(self, user_id: str) -> asyncio.Queue[dict[str, Any]]:
        s = self.get_session(user_id)
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=32)
        s.subscribers.append(q)
        return q

    def unsubscribe(self, user_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        s = self._sessions.get(user_id)
        if s and q in s.subscribers:
            s.subscribers.remove(q)

    async def _broadcast(self, s: McpSessionState, event: dict[str, Any]) -> None:
        dead: list[asyncio.Queue[dict[str, Any]]] = []
        for q in list(s.subscribers):
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                try:
                    q.get_nowait()
                    q.put_nowait(event)
                except Exception:
                    dead.append(q)
        for q in dead:
            if q in s.subscribers:
                s.subscribers.remove(q)

    async def connect_user(
        self,
        *,
        user_id: str,
        server_url: str,
        transport: str = "auto",
        headers: dict[str, str] | None = None,
        poll_interval_sec: int = 5,
        symbol: str = "NIFTY",
    ) -> dict[str, Any]:
        s = self.get_session(user_id)
        await self.disconnect_user(user_id, keep_status=True)

        s.status = "connecting"
        s.server_url = validate_mcp_url(server_url)
        s.transport = transport
        s.poll_interval_sec = max(3, min(60, int(poll_interval_sec)))
        s.symbol = (symbol or "NIFTY").strip().upper()
        s.last_error = None
        s.consecutive_errors = 0
        await self._broadcast(s, {"event": "status", "data": s.public_status()})

        try:
            probe = await probe_mcp_server(
                server_url=s.server_url,
                transport=s.transport,
                headers=headers or {},
            )
            s.status = "connected"
            s.server_name = probe["server_name"]
            s.transport = probe["transport"]
            s.sdk = probe["sdk"]
            s.tools = probe["tools"]
            s.last_latency_ms = probe["latency_ms"]
            s.last_sync_ts = int(time.time())
            await self._broadcast(s, {"event": "status", "data": s.public_status()})
        except Exception as exc:
            s.status = "error"
            s.last_error = str(exc)
            await self._broadcast(s, {"event": "status", "data": s.public_status()})
            raise

        s.task = asyncio.create_task(
            self._poll_loop(s, headers or {}),
            name=f"mcp-poll-{user_id[:12]}",
        )
        return s.public_status()

    async def disconnect_user(self, user_id: str, *, keep_status: bool = False) -> dict[str, Any]:
        s = self.get_session(user_id)
        if s.task and not s.task.done():
            s.task.cancel()
            try:
                await s.task
            except asyncio.CancelledError:
                pass
        s.task = None
        if not keep_status:
            s.status = "disconnected"
            s.last_error = None
            s.latest_payload = None
            await self._broadcast(s, {"event": "status", "data": s.public_status()})
        return s.public_status()

    async def stop_all(self) -> None:
        for uid in list(self._sessions.keys()):
            await self.disconnect_user(uid)

    async def ensure_running_from_store(self, user_id: str) -> None:
        s = self.get_session(user_id)
        if s.task and not s.task.done():
            return
        row, _ = await load_user_mcp_config(user_id)
        if not row or not row.get("enabled") or not row.get("server_url"):
            return
        headers = resolve_auth_headers(row)
        try:
            await self.connect_user(
                user_id=user_id,
                server_url=row["server_url"],
                transport=row.get("transport", "auto"),
                headers=headers,
                poll_interval_sec=int(row.get("poll_interval_sec", 5)),
                symbol=s.symbol,
            )
        except Exception as exc:
            logger.warning("Auto-reconnect MCP failed for %s: %s", user_id, exc)

    async def fetch_once(self, s: McpSessionState, headers: dict[str, str]) -> dict[str, Any] | None:
        """Fetch live NSE data for active symbol and normalize to AMOGH schema."""
        from app.quant.quant_engine import QuantEngine
        from app.config import get_settings

        sym = s.symbol or "NIFTY"
        inst = get_instrument(sym)
        fallback_spot = inst.base_spot if inst else 24_500.0
        spot = fallback_spot
        contracts: list[OptionContract] = []
        candles: list[Candle] = list(s.candle_history.get(sym, []))

        quote_tool = _pick_tool(s.tools, "quote") or _pick_tool(s.tools, "futures")
        chain_tool = _pick_tool(s.tools, "option_chain") or _pick_tool(s.tools, "oi")
        candle_tool = _pick_tool(s.tools, "candles")

        t0 = time.perf_counter()
        if chain_tool:
            raw_chain = await _call_tool_once(
                server_url=s.server_url,
                transport=s.transport,
                headers=headers,
                tool_name=chain_tool["name"],
                arguments=_build_tool_args(chain_tool, sym),
            )
            spot, contracts = _parse_contracts_and_spot(raw_chain, spot)

        if quote_tool and (not chain_tool or spot == fallback_spot):
            raw_quote = await _call_tool_once(
                server_url=s.server_url,
                transport=s.transport,
                headers=headers,
                tool_name=quote_tool["name"],
                arguments=_build_tool_args(quote_tool, sym),
            )
            q_spot = _extract_spot_from_quote(raw_quote)
            if q_spot and q_spot > 0:
                spot = q_spot

        if candle_tool:
            try:
                raw_candles = await _call_tool_once(
                    server_url=s.server_url,
                    transport=s.transport,
                    headers=headers,
                    tool_name=candle_tool["name"],
                    arguments=_build_tool_args(candle_tool, sym),
                )
                parsed = _parse_candles(raw_candles)
                if parsed:
                    candles = parsed
            except Exception:
                pass

        # Maintain rolling 1-min candle bar from live spot quotes if server lacks candle tool
        now_ts = int(time.time())
        if spot > 0:
            bucket = (now_ts // 60) * 60
            if candles and candles[-1].time == bucket:
                last = candles[-1]
                candles[-1] = Candle(
                    time=bucket,
                    open=last.open,
                    high=max(last.high, spot),
                    low=min(last.low, spot),
                    close=spot,
                    volume=last.volume + 1.0,
                )
            else:
                candles.append(Candle(time=bucket, open=spot, high=spot, low=spot, close=spot, volume=1.0))
            candles = candles[-120:]
            s.candle_history[sym] = candles

        enriched: list[OptionContract] = []
        metrics = None
        prediction = None
        if contracts:
            q_engine = QuantEngine(get_settings())
            enriched, metrics = q_engine.analyze_chain(contracts, spot, candles)
            sig = q_engine.generate_signal(sym, spot, candles, enriched, metrics)
            prediction = q_engine.snapshot_prediction(spot, sig)

        s.last_latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        s.last_sync_ts = now_ts
        s.consecutive_errors = 0

        payload = {
            "source": "mcp_live",
            "server_name": s.server_name,
            "ts": now_ts,
            "underlying": sym,
            "spot": round(spot, 2),
            "candles": [c.model_dump() for c in candles],
            "chain": [c.model_dump() for c in enriched[:40]],
            "metrics": metrics.model_dump() if metrics else None,
            "prediction": prediction,
            "latency_ms": s.last_latency_ms,
            "instrument": {
                "symbol": inst.symbol,
                "name": inst.name,
                "segment": inst.segment,
                "lot_size": inst.lot_size,
            }
            if inst
            else {"symbol": sym, "name": sym},
        }
        s.latest_payload = payload
        return payload

    async def _poll_loop(self, s: McpSessionState, headers: dict[str, str]) -> None:
        """Controlled rate-limited polling loop with backoff and graceful fallback."""
        base_interval = max(3, min(60, s.poll_interval_sec))
        while True:
            try:
                payload = await self.fetch_once(s, headers)
                if s.status != "connected":
                    s.status = "connected"
                    s.last_error = None
                    await self._broadcast(s, {"event": "status", "data": s.public_status()})
                if payload:
                    await self._broadcast(s, {"event": "snapshot", "data": payload})
                await asyncio.sleep(base_interval)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                s.consecutive_errors += 1
                s.last_error = str(exc)
                s.status = "error"
                await self._broadcast(s, {"event": "status", "data": s.public_status()})
                await self._broadcast(
                    s,
                    {
                        "event": "fallback",
                        "data": {
                            "reason": str(exc),
                            "ts": int(time.time()),
                            "consecutive_errors": s.consecutive_errors,
                        },
                    },
                )
                # Exponential backoff capped at 30s to avoid rate-limiting the MCP server
                backoff = min(30.0, base_interval * (1.5 ** min(s.consecutive_errors, 4)))
                await asyncio.sleep(backoff)


mcp_manager = McpManager()
