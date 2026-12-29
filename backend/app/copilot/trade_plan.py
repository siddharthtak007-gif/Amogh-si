"""Stock & F&O Trade Plan Generator — strictly routes through existing AMOGH modules.

Note on `skills-lock.json` / `.agents/skills/`:
All installed agent skills in this repository are Vercel UI/deployment skills
(`vercel-labs/agent-skills`). None provide market data, indicators, or risk sizing.
Therefore this generator delegates directly to the repo's live backend modules:
  - `app.mcp.client` (live NSE MCP feed when connected)
  - `app.copilot.scanner` (live Upstox LTP, 5m candles, nearest expiry, option chain)
  - `app.quant.quant_engine` (`_atr`, `_ema`, `_rsi`, `vwap_from_candles`, `compute_risk_plan`)
  - `app.copilot.risk_engine` (`calculate_lot_sizing`)
  - Gemini (`GEMINI_MODEL`) strict JSON rationale layer
"""

from __future__ import annotations

import json
import os
from typing import Any, Literal

import httpx
import numpy as np

from app.advance.universe import get_fo_stock
from app.config import get_settings
from app.copilot.risk_engine import calculate_lot_sizing
from app.copilot.scanner import (
    DEFAULT_INSTRUMENT_KEYS,
    UPSTOX_BASE,
    _generate_synthetic_candles,
    _upstox_headers,
    _upstox_token,
    fetch_nearest_upstox_expiry,
    fetch_upstox_historical_candles,
    fetch_upstox_intraday_candles,
    fetch_upstox_ltp_map,
)
from app.instruments import get_instrument
from app.mcp.client import mcp_manager
from app.models.schemas import Candle, Side
from app.quant.quant_engine import (
    _atr,
    _ema,
    _rsi,
    compute_risk_plan,
    vwap_from_candles,
)

# Curated liquid NSE equity keys (extend/override via UPSTOX_INSTRUMENT_MAP JSON env var)
COMMON_EQUITY_KEYS: dict[str, str] = {
    "RELIANCE": "NSE_EQ|INE002A01018",
    "TCS": "NSE_EQ|INE467B01029",
    "INFY": "NSE_EQ|INE009A01021",
    "HDFCBANK": "NSE_EQ|INE040A01034",
    "ICICIBANK": "NSE_EQ|INE090A01021",
    "SBIN": "NSE_EQ|INE062A01020",
    "BHARTIARTL": "NSE_EQ|INE397D01024",
    "ITC": "NSE_EQ|INE154A01025",
    "LT": "NSE_EQ|INE018A01030",
    "AXISBANK": "NSE_EQ|INE238A01034",
    "KOTAKBANK": "NSE_EQ|INE237A01028",
    "BAJFINANCE": "NSE_EQ|INE296A01024",
    "MARUTI": "NSE_EQ|INE585B01010",
    "TATAMOTORS": "NSE_EQ|INE155A01022",
    "WIPRO": "NSE_EQ|INE075A01022",
    "HCLTECH": "NSE_EQ|INE860A01027",
    "ASIANPAINT": "NSE_EQ|INE021A01026",
    "SUNPHARMA": "NSE_EQ|INE044A01036",
    "TITAN": "NSE_EQ|INE280A01028",
    "ULTRACEMCO": "NSE_EQ|INE481G01011",
}


def _load_env_instrument_map() -> dict[str, str]:
    raw = os.getenv("UPSTOX_INSTRUMENT_MAP", "").strip()
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return {
                str(k).upper().strip(): str(v).strip()
                for k, v in parsed.items()
                if str(v).strip()
            }
    except Exception:
        pass
    return {}


def _resolve_instrument_key(symbol: str) -> str:
    sym = symbol.upper().strip()
    env_map = _load_env_instrument_map()
    if sym in env_map:
        return env_map[sym]
    if sym in DEFAULT_INSTRUMENT_KEYS:
        return DEFAULT_INSTRUMENT_KEYS[sym]
    if sym in COMMON_EQUITY_KEYS:
        return COMMON_EQUITY_KEYS[sym]
    return ""


async def _fetch_official_lot_size(instrument_key: str, fallback_lot: int) -> int:
    """Reuse Upstox nearest expiry lookup to read official F&O lot_size."""
    token = _upstox_token()
    if not token or not instrument_key:
        return max(1, fallback_lot)
    expiry = await fetch_nearest_upstox_expiry(instrument_key)
    if not expiry:
        return max(1, fallback_lot)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"{UPSTOX_BASE}/option/contract",
                headers=_upstox_headers(),
                params={"instrument_key": instrument_key, "expiry_date": expiry},
            )
            if resp.status_code == 200:
                for row in resp.json().get("data", []) or []:
                    ls = row.get("lot_size")
                    if ls is not None and int(ls) > 0:
                        return int(ls)
    except Exception:
        pass
    return max(1, fallback_lot)


def _to_candle_models(raw_candles: list[dict[str, Any]]) -> list[Candle]:
    out: list[Candle] = []
    for c in raw_candles:
        try:
            out.append(
                Candle(
                    time=int(float(c["time"])),
                    open=float(c["open"]),
                    high=float(c["high"]),
                    low=float(c["low"]),
                    close=float(c["close"]),
                    volume=float(c.get("volume", 0.0)),
                )
            )
        except Exception:
            continue
    return out


def _try_active_mcp_feed(symbol: str) -> tuple[float | None, list[Candle]]:
    """Reuse any active live NSE MCP session in mcp_manager for the requested symbol."""
    sym = symbol.upper().strip()
    for session in list(getattr(mcp_manager, "_sessions", {}).values()):
        if (
            session.status == "connected"
            and session.latest_payload
            and str(session.latest_payload.get("underlying", "")).upper() == sym
        ):
            payload = session.latest_payload
            spot = float(payload.get("spot") or 0.0) or None
            raw_c = payload.get("candles") or []
            candles = _to_candle_models(raw_c) if isinstance(raw_c, list) else []
            if spot and spot > 0:
                return spot, candles
    return None, []


def _fallback_action_and_rationale(data: dict[str, Any]) -> dict[str, str]:
    bias = str(data.get("trend_bias", "NEUTRAL")).upper()
    action = "BUY" if bias == "BULLISH" else ("SELL" if bias == "BEARISH" else "WAIT")
    sym = data["symbol"]
    line1 = (
        f"{sym} ({data['data_source']}) shows {bias.lower()} structure at LTP ₹{data['ltp']} "
        f"(ATR ₹{data['atr']}, RSI {data['rsi']}, S ₹{data['support']} / R ₹{data['resistance']})."
    )
    line2 = (
        f"Plan: {action} near ₹{data['entry_price']}, SL ₹{data['stop_loss']}, "
        f"Target ₹{data['target_price']} (R:R {data['risk_reward']}, Qty {data['recommended_qty']})."
    )
    return {"action": action, "rationale": f"{line1}\n{line2}"}


def _extract_gemini_json(text: str, fallback_data: dict[str, Any]) -> dict[str, str]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`").strip()
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            action = str(parsed.get("action", "")).upper().strip()
            if action not in ("BUY", "SELL", "WAIT"):
                bias = str(fallback_data.get("trend_bias", "NEUTRAL"))
                action = "BUY" if bias == "BULLISH" else ("SELL" if bias == "BEARISH" else "WAIT")
            rationale = str(parsed.get("rationale", "")).strip()
            if rationale:
                return {"action": action, "rationale": rationale}
        except Exception:
            pass
    return _fallback_action_and_rationale(fallback_data)


async def _generate_gemini_plan_rationale(
    plan_json: dict[str, Any],
) -> tuple[dict[str, str], str, str]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    if not api_key:
        return _fallback_action_and_rationale(plan_json), "deterministic_fallback", "none"

    prompt = (
        "Respond strictly in crisp, professional English. "
        "You are an institutional NSE risk analyst. Based ONLY on the live JSON metrics below, "
        'return STRICT JSON with exact keys {"action": "BUY" | "SELL" | "WAIT", "rationale": "<short 2-line trade rationale>"}. '
        "Do NOT invent any numbers outside the JSON. Keep rationale concise (max 2 short sentences separated by newline).\n\n"
        f"JSON:\n{json.dumps(plan_json, indent=2)}"
    )

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                params={"key": api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "temperature": 0.1,
                        "maxOutputTokens": 180,
                        "responseMimeType": "application/json",
                    },
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates") or []
                parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
                text = "".join(str(p.get("text", "")) for p in parts).strip()
                if text:
                    return _extract_gemini_json(text, plan_json), "gemini_live", model
    except Exception:
        pass

    return _fallback_action_and_rationale(plan_json), "deterministic_fallback", model


async def generate_stock_trade_plan(
    *,
    symbol: str,
    capital: float = 100_000.0,
    risk_percent: float = 1.0,
    segment: Literal["EQUITY", "FNO"] = "FNO",
) -> dict[str, Any]:
    """Compute trade plan strictly reusing existing AMOGH data, quant, sizing, and Gemini modules."""
    sym = symbol.upper().strip()
    skills_used: list[str] = []
    settings = get_settings()

    inst = get_instrument(sym)
    fo_stock = get_fo_stock(sym)
    base_price = (
        inst.base_spot
        if inst
        else (fo_stock.base_price if fo_stock else 1000.0)
    )
    fallback_lot = (
        inst.lot_size
        if inst
        else (fo_stock.lot_size if fo_stock else 1)
    )
    lot_size = 1 if segment == "EQUITY" else max(1, fallback_lot)

    data_source = "fallback_snapshot"
    ltp = base_price
    candles: list[Candle] = []

    # 1. Live Data Priority #1: Active connected NSE MCP client session
    mcp_spot, mcp_candles = _try_active_mcp_feed(sym)
    if mcp_spot is not None and mcp_spot > 0:
        ltp = mcp_spot
        candles = mcp_candles[-120:]
        data_source = "mcp_live"
        skills_used.append("app.mcp.client")

    # 2. Live Data Priority #2: Existing Upstox scanner module (LTP, 5m candles, official lot size)
    instrument_key = _resolve_instrument_key(sym)
    if _upstox_token() and instrument_key:
        upstox_hit = False
        if data_source != "mcp_live":
            ltp_map = await fetch_upstox_ltp_map([instrument_key])
            if instrument_key in ltp_map and ltp_map[instrument_key] > 0:
                ltp = ltp_map[instrument_key]
                upstox_hit = True

        if len(candles) < 20:
            intraday = await fetch_upstox_intraday_candles(instrument_key, "5minute")
            if len(intraday) >= 20:
                candles = _to_candle_models(intraday[-120:])
                upstox_hit = True
            else:
                hist = await fetch_upstox_historical_candles(instrument_key, "5minute", days=10)
                if hist:
                    candles = _to_candle_models(hist[-120:])
                    upstox_hit = True

        if data_source != "mcp_live" and upstox_hit:
            data_source = "upstox_live"
            if ltp == base_price and candles:
                ltp = float(candles[-1].close)
            skills_used.append("app.copilot.scanner")
        elif upstox_hit:
            skills_used.append("app.copilot.scanner")

        if segment == "FNO":
            lot_size = await _fetch_official_lot_size(instrument_key, fallback_lot)

    # 3. Last-resort fallback ONLY when neither MCP nor Upstox returned data
    if not candles:
        candles = _to_candle_models(_generate_synthetic_candles(sym, ltp, bars=80, bias=0.15))
        if data_source == "fallback_snapshot":
            skills_used.append("scanner_fallback_snapshot")

    # 4. Technical indicators & risk levels strictly reused from app.quant.quant_engine
    closes = np.array([c.close for c in candles], dtype=float)
    highs = np.array([c.high for c in candles], dtype=float)
    lows = np.array([c.low for c in candles], dtype=float)

    atr = float(_atr(candles, period=14))
    atr = max(atr, ltp * 0.0025, 0.25)
    vwap = float(vwap_from_candles(candles)) or ltp
    ema9 = float(_ema(closes[-30:], 9)[-1]) if closes.size >= 9 else ltp
    ema21 = float(_ema(closes[-40:], 21)[-1]) if closes.size >= 21 else ltp
    rsi = float(_rsi(closes, period=14))

    support = round(float(np.percentile(lows[-30:], 15)), 2) if lows.size else round(ltp - 1.5 * atr, 2)
    resistance = round(float(np.percentile(highs[-30:], 85)), 2) if highs.size else round(ltp + 2.5 * atr, 2)

    if ema9 > ema21 and ltp >= vwap * 0.999:
        trend_bias = "BULLISH"
        plan_side = Side.BUY
    elif ema9 < ema21 and ltp <= vwap * 1.001:
        trend_bias = "BEARISH"
        plan_side = Side.SELL
    else:
        trend_bias = "NEUTRAL"
        plan_side = Side.BUY  # compute reference long plan; Gemini decides WAIT if edge is weak

    risk_plan = compute_risk_plan(
        side=plan_side,
        spot=ltp,
        atr=atr,
        settings=settings,
        predicted_ret=0.0,
    )
    skills_used.append("app.quant.quant_engine")

    entry_price = round(float(risk_plan.entry), 2)
    stop_loss = round(max(0.05, float(risk_plan.stop_loss)), 2)
    target_price = round(max(0.05, float(risk_plan.target)), 2)

    sl_dist = max(0.05, abs(entry_price - stop_loss))
    tgt_dist = max(0.05, abs(target_price - entry_price))
    rr_num = round(tgt_dist / sl_dist, 2)
    risk_reward = f"1:{rr_num:.2f}"

    # 5. Position & lot sizing strictly reused from app.copilot.risk_engine
    sizing = calculate_lot_sizing(
        total_capital=float(capital),
        max_risk_pct=float(risk_percent),
        sl_points=sl_dist,
        lot_size=1 if segment == "EQUITY" else lot_size,
    )
    skills_used.append("app.copilot.risk_engine")

    if segment == "FNO":
        recommended_lots = int(sizing["lots"])
        recommended_qty = int(sizing["qty"])
    else:
        recommended_lots = 0
        recommended_qty = int(sizing["qty"])

    risk_budget_inr = round(float(sizing["max_risk_inr"]), 2)
    max_risk_inr = round(recommended_qty * sl_dist, 2)

    # 6. Gemini strict JSON rationale grounded solely on computed numbers
    plan_context = {
        "symbol": sym,
        "segment": segment,
        "data_source": data_source,
        "ltp": round(ltp, 2),
        "entry_price": entry_price,
        "stop_loss": stop_loss,
        "target_price": target_price,
        "atr": round(atr, 2),
        "rsi": round(rsi, 1),
        "vwap": round(vwap, 2),
        "support": support,
        "resistance": resistance,
        "trend_bias": trend_bias,
        "lot_size": lot_size,
        "recommended_qty": recommended_qty,
        "recommended_lots": recommended_lots,
        "risk_budget_inr": risk_budget_inr,
        "max_risk_inr": max_risk_inr,
        "risk_reward": risk_reward,
    }
    ai_out, rationale_source, model_used = await _generate_gemini_plan_rationale(plan_context)
    skills_used.append("gemini_json_analyst" if rationale_source == "gemini_live" else "deterministic_rationale")

    return {
        "symbol": sym,
        "segment": segment,
        "data_source": data_source,
        "source": data_source,
        "skills_used": skills_used,
        "ltp": round(ltp, 2),
        "action": ai_out["action"],
        "entry_price": entry_price,
        "stop_loss": stop_loss,
        "target_price": target_price,
        "lot_size": lot_size,
        "recommended_qty": recommended_qty,
        "recommended_lots": recommended_lots,
        "max_risk_inr": max_risk_inr,
        "risk_budget_inr": risk_budget_inr,
        "risk_reward": risk_reward,
        "rationale": ai_out["rationale"],
        "rationale_source": rationale_source,
        "model": model_used,
        "atr": round(atr, 2),
        "rsi": round(rsi, 1),
        "support": support,
        "resistance": resistance,
        "vwap": round(vwap, 2),
    }
