"""Position Sizing & Daily Kill-Switch Engine backed by Supabase paper_trades (with dev fallback)."""

from __future__ import annotations

import datetime as dt
import math
import os
import uuid
from typing import Any
import httpx
from fastapi import HTTPException

from app.copilot.scanner import fetch_upstox_ltp_map

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))

# Clean in-memory fallback store used ONLY when Supabase service key isn't configured yet
_MEM_TRADES: list[dict[str, Any]] = []


def _supabase_url() -> str:
    return (os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")


def _supabase_key() -> str:
    return (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_ANON_KEY") or "").strip()


def _supabase_configured() -> bool:
    return bool(_supabase_url() and _supabase_key())


def _sb_headers(*, prefer: str | None = None) -> dict[str, str]:
    key = _supabase_key()
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    # Legacy JWT service_role/anon keys accept Bearer; new sb_secret_/sb_publishable_ keys are opaque and use apikey only.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    if prefer:
        headers["Prefer"] = prefer
    return headers


def today_ist_str() -> str:
    return dt.datetime.now(IST).date().isoformat()


def calculate_lot_sizing(
    *,
    total_capital: float,
    max_risk_pct: float,
    sl_points: float,
    lot_size: int,
) -> dict[str, Any]:
    """
    Exact formula:
      Max Risk (₹) = Total Capital * (Max Risk % / 100)
      Lots = floor(Max Risk (₹) / (SL Points * Lot Size))
    """
    capital = max(0.0, float(total_capital))
    risk_pct = max(0.1, min(10.0, float(max_risk_pct)))
    sl = max(0.05, float(sl_points))
    lot = max(1, int(lot_size))

    max_risk_inr = capital * (risk_pct / 100.0)
    risk_per_lot = sl * lot
    lots = math.floor(max_risk_inr / risk_per_lot) if risk_per_lot > 0 else 0

    return {
        "total_capital": round(capital, 2),
        "max_risk_pct": round(risk_pct, 2),
        "max_risk_inr": round(max_risk_inr, 2),
        "risk_per_lot_inr": round(risk_per_lot, 2),
        "lots": max(0, int(lots)),
        "qty": max(0, int(lots) * lot),
    }


async def fetch_trades_for_today() -> tuple[list[dict[str, Any]], str]:
    today = today_ist_str()
    if _supabase_configured():
        url = f"{_supabase_url()}/rest/v1/paper_trades"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    url,
                    headers=_sb_headers(),
                    params={
                        "trade_date": f"eq.{today}",
                        "select": "*",
                        "order": "created_at.desc",
                    },
                )
                if resp.status_code == 200:
                    return list(resp.json()), "supabase"
        except Exception:
            pass
    return [t for t in _MEM_TRADES if t.get("trade_date") == today], "memory_dev"


async def fetch_open_trades() -> tuple[list[dict[str, Any]], str]:
    if _supabase_configured():
        url = f"{_supabase_url()}/rest/v1/paper_trades"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    url,
                    headers=_sb_headers(),
                    params={
                        "status": "eq.OPEN",
                        "select": "*",
                        "order": "created_at.desc",
                    },
                )
                if resp.status_code == 200:
                    return list(resp.json()), "supabase"
        except Exception:
            pass
    return [t for t in _MEM_TRADES if t.get("status") == "OPEN"], "memory_dev"


async def check_daily_kill_switch(daily_max_loss: float | None = None) -> dict[str, Any]:
    limit = float(
        daily_max_loss
        if daily_max_loss is not None
        else os.getenv("COPILOT_DAILY_MAX_LOSS", "5000")
    )
    limit = abs(limit)
    trades, persistence = await fetch_trades_for_today()
    realized_pnl = sum(float(t.get("net_pnl") or 0.0) for t in trades)
    locked = realized_pnl <= -limit

    return {
        "status": "LOCKED" if locked else "ACTIVE",
        "locked": locked,
        "today_pnl_inr": round(realized_pnl, 2),
        "daily_max_loss_inr": round(limit, 2),
        "remaining_risk_inr": round(max(0.0, limit + realized_pnl), 2),
        "persistence": persistence,
        "trade_date": today_ist_str(),
    }


async def insert_paper_trade(
    *,
    symbol: str,
    option_symbol: str,
    option_type: str,
    strike: float,
    lot_size: int,
    entry_price: float,
    stop_loss: float,
    target_price: float,
    total_capital: float = 100_000.0,
    max_risk_pct: float = 2.0,
    daily_max_loss: float = 5_000.0,
    score: int | None = None,
    tm_target_prob: float | None = None,
    tm_expected_value: float | None = None,
    thesis: str | None = None,
    instrument_key: str | None = None,
) -> dict[str, Any]:
    # 1. Hard Daily Kill-Switch gate → HTTP 403
    kill = await check_daily_kill_switch(daily_max_loss)
    if kill["locked"]:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Daily Kill-Switch Active: today's net P&L is ₹{kill['today_pnl_inr']:.2f} "
                f"(limit -₹{kill['daily_max_loss_inr']:.2f}). New trades blocked for {kill['trade_date']}."
            ),
        )

    sl_points = round(max(0.05, entry_price - stop_loss), 2)
    sizing = calculate_lot_sizing(
        total_capital=total_capital,
        max_risk_pct=max_risk_pct,
        sl_points=sl_points,
        lot_size=lot_size,
    )
    if sizing["lots"] < 1:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Position size is 0 lots: max risk ₹{sizing['max_risk_inr']:.0f} is less than "
                f"1 lot risk ₹{sizing['risk_per_lot_inr']:.0f}."
            ),
        )

    row: dict[str, Any] = {
        "trade_date": today_ist_str(),
        "symbol": symbol.upper(),
        "option_symbol": option_symbol,
        "option_type": option_type.upper(),
        "strike": round(float(strike), 2),
        "side": "BUY",
        "lot_size": int(lot_size),
        "lots": int(sizing["lots"]),
        "qty": int(sizing["qty"]),
        "entry_price": round(float(entry_price), 2),
        "stop_loss": round(float(stop_loss), 2),
        "target_price": round(float(target_price), 2),
        "current_ltp": round(float(entry_price), 2),
        "net_pnl": 0.0,
        "status": "OPEN",
        "score": score,
        "tm_target_prob": tm_target_prob,
        "tm_expected_value": tm_expected_value,
        "thesis": thesis,
        "instrument_key": instrument_key or "",
    }

    if _supabase_configured():
        url = f"{_supabase_url()}/rest/v1/paper_trades"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    url,
                    headers=_sb_headers(prefer="return=representation"),
                    json=row,
                )
                if resp.status_code in (200, 201):
                    inserted = resp.json()
                    saved = inserted[0] if isinstance(inserted, list) and inserted else row
                    return {
                        "ok": True,
                        "persistence": "supabase",
                        "trade": saved,
                        "sizing": sizing,
                        "kill_switch": kill,
                    }
                raise HTTPException(
                    status_code=502,
                    detail=f"Supabase insert failed ({resp.status_code}): {resp.text[:240]}",
                )
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Supabase error: {exc}") from exc

    # Dev fallback when Supabase service key is not configured yet
    row["id"] = str(uuid.uuid4())
    row["created_at"] = dt.datetime.now(IST).isoformat()
    _MEM_TRADES.insert(0, row)
    return {
        "ok": True,
        "persistence": "memory_dev",
        "trade": row,
        "sizing": sizing,
        "kill_switch": kill,
    }


async def close_paper_trade(
    trade: dict[str, Any],
    *,
    exit_price: float,
    status: str,
) -> dict[str, Any]:
    qty = int(trade.get("qty") or int(trade.get("lots", 1)) * int(trade.get("lot_size", 1)))
    entry = float(trade.get("entry_price") or exit_price)
    gross = (exit_price - entry) * qty
    slippage = (entry + exit_price) * qty * 0.0015
    net_pnl = round(gross - slippage - 40.0, 2)
    closed_at = dt.datetime.now(IST).isoformat()

    patch = {
        "exit_price": round(float(exit_price), 2),
        "current_ltp": round(float(exit_price), 2),
        "net_pnl": net_pnl,
        "status": status,
        "closed_at": closed_at,
    }

    trade_id = str(trade.get("id") or "")
    if _supabase_configured() and trade_id:
        url = f"{_supabase_url()}/rest/v1/paper_trades"
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.patch(
                url,
                headers=_sb_headers(prefer="return=representation"),
                params={"id": f"eq.{trade_id}"},
                json=patch,
            )
            if resp.status_code in (200, 204):
                updated = resp.json() if resp.status_code == 200 else []
                return updated[0] if isinstance(updated, list) and updated else {**trade, **patch}

    for item in _MEM_TRADES:
        if str(item.get("id")) == trade_id:
            item.update(patch)
            return item
    return {**trade, **patch}


async def get_portfolio_summary(daily_max_loss: float | None = None) -> dict[str, Any]:
    trades, persistence = await fetch_trades_for_today()
    open_trades = [t for t in trades if t.get("status") == "OPEN"]
    closed_trades = [t for t in trades if t.get("status") != "OPEN"]

    # Enrich live LTP from Upstox for open positions when available
    live_keys = [
        str(t.get("instrument_key"))
        for t in open_trades
        if t.get("instrument_key") and not str(t.get("instrument_key")).startswith("SIM|")
    ]
    ltp_map = await fetch_upstox_ltp_map(live_keys) if live_keys else {}

    realized_pnl = sum(float(t.get("net_pnl") or 0.0) for t in closed_trades)
    unrealized_pnl = 0.0
    enriched_open: list[dict[str, Any]] = []

    for t in open_trades:
        ikey = str(t.get("instrument_key") or "")
        entry = float(t.get("entry_price") or 0.0)
        ltp = float(ltp_map.get(ikey) or t.get("current_ltp") or entry)
        qty = int(t.get("qty") or int(t.get("lots", 1)) * int(t.get("lot_size", 1)))
        mtm = round((ltp - entry) * qty, 2)
        unrealized_pnl += mtm
        enriched_open.append({**t, "current_ltp": round(ltp, 2), "mtm_pnl": mtm})

    kill = await check_daily_kill_switch(daily_max_loss)
    return {
        "persistence": persistence,
        "trade_date": today_ist_str(),
        "realized_pnl_inr": round(realized_pnl, 2),
        "unrealized_pnl_inr": round(unrealized_pnl, 2),
        "total_mtm_pnl_inr": round(realized_pnl + unrealized_pnl, 2),
        "open_count": len(enriched_open),
        "closed_count": len(closed_trades),
        "kill_switch": kill,
        "open_trades": enriched_open,
        "closed_trades": closed_trades,
    }
