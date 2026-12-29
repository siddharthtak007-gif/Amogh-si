"""Deterministic Confluence Engine (0-100 Score) using Upstox API or labeled snapshot fallback."""

from __future__ import annotations

import datetime as dt
import hashlib
import math
import os
import time
from typing import Any
from urllib.parse import quote

import httpx
import numpy as np

try:
    import pandas as pd  # type: ignore

    HAS_PANDAS = True
except Exception:
    pd = None  # type: ignore
    HAS_PANDAS = False

from app.advance.universe import FO_UNIVERSE

UPSTOX_BASE = "https://api.upstox.com/v2"
UPSTOX_V3_BASE = "https://api.upstox.com/v3"

# Standard Upstox index instrument keys (override or extend via UPSTOX_INSTRUMENT_MAP JSON env var if desired)
DEFAULT_INSTRUMENT_KEYS: dict[str, str] = {
    "NIFTY": "NSE_INDEX|Nifty 50",
    "BANKNIFTY": "NSE_INDEX|Nifty Bank",
    "FINNIFTY": "NSE_INDEX|Nifty Fin Service",
    "INDIAVIX": "NSE_INDEX|India VIX",
}

SCAN_CANDIDATES: list[dict[str, Any]] = [
    {"symbol": "NIFTY", "name": "Nifty 50", "sector": "Index", "base_price": 24520.0, "lot_size": 75, "strike_step": 50},
    {"symbol": "BANKNIFTY", "name": "Bank Nifty", "sector": "Index", "base_price": 52180.0, "lot_size": 30, "strike_step": 100},
    {"symbol": "RELIANCE", "name": "Reliance Industries", "sector": "Energy", "base_price": 2980.0, "lot_size": 250, "strike_step": 20},
    {"symbol": "ICICIBANK", "name": "ICICI Bank", "sector": "Banking", "base_price": 1280.0, "lot_size": 700, "strike_step": 10},
    {"symbol": "HDFCBANK", "name": "HDFC Bank", "sector": "Banking", "base_price": 1720.0, "lot_size": 550, "strike_step": 10},
    {"symbol": "TCS", "name": "Tata Consultancy Services", "sector": "IT", "base_price": 4150.0, "lot_size": 175, "strike_step": 20},
    {"symbol": "INFY", "name": "Infosys", "sector": "IT", "base_price": 1890.0, "lot_size": 400, "strike_step": 10},
    {"symbol": "SBIN", "name": "State Bank of India", "sector": "Banking", "base_price": 820.0, "lot_size": 750, "strike_step": 5},
    {"symbol": "LT", "name": "Larsen & Toubro", "sector": "Infra", "base_price": 3620.0, "lot_size": 150, "strike_step": 20},
    {"symbol": "TATAMOTORS", "name": "Tata Motors", "sector": "Auto", "base_price": 980.0, "lot_size": 550, "strike_step": 10},
    {"symbol": "SUNPHARMA", "name": "Sun Pharma", "sector": "Pharma", "base_price": 1780.0, "lot_size": 350, "strike_step": 10},
    {"symbol": "BAJFINANCE", "name": "Bajaj Finance", "sector": "Financials", "base_price": 7250.0, "lot_size": 125, "strike_step": 50},
]

_UNIVERSE_MAP = {s.symbol: s for s in FO_UNIVERSE}
_IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
# Per-IST-day cache: (instrument_key, "YYYY-MM-DD") -> nearest live expiry "YYYY-MM-DD"
_EXPIRY_CACHE: dict[tuple[str, str], str] = {}


def _upstox_token() -> str:
    return os.getenv("UPSTOX_ACCESS_TOKEN", "").strip()


def _upstox_headers() -> dict[str, str]:
    return {
        "Accept": "application/json",
        "Authorization": f"Bearer {_upstox_token()}",
    }


def _seed_rng(key: str) -> np.random.Generator:
    digest = hashlib.sha256(key.encode("utf-8")).digest()
    seed = int.from_bytes(digest[:8], "little") % (2**32 - 1)
    return np.random.default_rng(seed)


def _today_ist() -> dt.date:
    return dt.datetime.now(_IST).date()


async def fetch_nearest_upstox_expiry(instrument_key: str) -> str | None:
    """
    Auto-detect the nearest active option expiry date via Upstox /v2/option/contract.
    Cached per (instrument_key, IST date) so scans avoid hitting the contract endpoint repeatedly.
    """
    token = _upstox_token()
    if not token or not instrument_key:
        return None

    today_date = _today_ist()
    today_str = today_date.isoformat()
    cache_key = (instrument_key, today_str)
    if cache_key in _EXPIRY_CACHE:
        return _EXPIRY_CACHE[cache_key]

    # Prune prior-day entries
    stale_keys = [k for k in _EXPIRY_CACHE if k[1] != today_str]
    for sk in stale_keys:
        _EXPIRY_CACHE.pop(sk, None)

    url = f"{UPSTOX_BASE}/option/contract"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                url,
                headers=_upstox_headers(),
                params={"instrument_key": instrument_key},
            )
            if resp.status_code != 200:
                return None
            contracts = resp.json().get("data", []) or []
            valid_expiries = sorted(
                {
                    str(c.get("expiry") or "").strip()[:10]
                    for c in contracts
                    if str(c.get("expiry") or "").strip()[:10] >= today_str
                }
            )
            if not valid_expiries:
                return None
            nearest = valid_expiries[0]
            _EXPIRY_CACHE[cache_key] = nearest
            return nearest
    except Exception:
        return None


def _compute_vwap_and_signals(
    candles: list[dict[str, float]],
    direction: str,
) -> dict[str, Any]:
    """Compute VWAP, breakout flag, and 20-period volume spike using pandas (or numpy fallback)."""
    if len(candles) < 22:
        return {"vwap": 0.0, "close": 0.0, "price_action_pts": 0, "volume_spike_pts": 0, "vol_ratio": 1.0, "breakout": False}

    if HAS_PANDAS:
        df = pd.DataFrame(candles)
        typical = (df["high"] + df["low"] + df["close"]) / 3.0
        total_vol = float(df["volume"].sum())
        if total_vol > 0:
            vol_sum = df["volume"].cumsum().replace(0, np.nan)
            df["vwap"] = (typical * df["volume"]).cumsum() / vol_sum
        else:
            # Index spot series (e.g. NIFTY/BANKNIFTY) often report volume=0; fall back to TWAP
            df["vwap"] = typical.expanding().mean()
        last_close = float(df["close"].iloc[-1])
        last_vwap = float(df["vwap"].iloc[-1]) if np.isfinite(df["vwap"].iloc[-1]) else last_close
        prev_high = float(df["high"].iloc[-6:-1].max())
        prev_low = float(df["low"].iloc[-6:-1].min())
        avg_vol_20 = float(df["volume"].iloc[-21:-1].mean())
        curr_vol = float(df["volume"].iloc[-1])
    else:
        highs = np.array([c["high"] for c in candles], dtype=float)
        lows = np.array([c["low"] for c in candles], dtype=float)
        closes = np.array([c["close"] for c in candles], dtype=float)
        vols = np.array([c["volume"] for c in candles], dtype=float)
        typical = (highs + lows + closes) / 3.0
        last_close = float(closes[-1])
        if float(np.sum(vols)) > 0:
            cum_v = np.maximum(np.cumsum(vols), 1.0)
            vwap_val = float((np.cumsum(typical * vols) / cum_v)[-1])
            last_vwap = vwap_val if np.isfinite(vwap_val) else last_close
        else:
            last_vwap = float(np.mean(typical))
        prev_high = float(np.max(highs[-6:-1]))
        prev_low = float(np.min(lows[-6:-1]))
        avg_vol_20 = float(np.mean(vols[-21:-1]))
        curr_vol = float(vols[-1])

    above_vwap = last_close > last_vwap
    below_vwap = last_close < last_vwap
    bull_breakout = last_close >= prev_high * 0.9992
    bear_breakout = last_close <= prev_low * 1.0008
    breakout = bull_breakout if direction == "BULLISH" else bear_breakout

    price_action_pts = 0
    if direction == "BULLISH":
        if above_vwap:
            price_action_pts += 15
        if bull_breakout:
            price_action_pts += 10
    else:
        if below_vwap:
            price_action_pts += 15
        if bear_breakout:
            price_action_pts += 10

    vol_ratio = curr_vol / max(avg_vol_20, 1.0)
    volume_spike_pts = 15 if vol_ratio > 1.5 else (8 if vol_ratio > 1.2 else 0)

    return {
        "vwap": round(last_vwap, 2),
        "close": round(last_close, 2),
        "price_action_pts": price_action_pts,
        "volume_spike_pts": volume_spike_pts,
        "vol_ratio": round(vol_ratio, 2),
        "breakout": breakout,
    }


def _score_confluence(
    *,
    direction: str,
    price_action_pts: int,
    oi_change_pct: float,
    price_change_pct: float,
    volume_spike_pts: int,
    delta: float,
    india_vix: float,
) -> dict[str, Any]:
    # OI Buildup (+30): Price Up + OI Up (Long Buildup) OR Price Down + OI Up (Short Buildup)
    oi_label = "Neutral"
    oi_pts = 0
    if direction == "BULLISH" and price_change_pct > 0 and oi_change_pct > 0:
        oi_label = "Long Buildup"
        oi_pts = 30 if oi_change_pct >= 2.0 else 20
    elif direction == "BEARISH" and price_change_pct < 0 and oi_change_pct > 0:
        oi_label = "Short Buildup"
        oi_pts = 30 if oi_change_pct >= 2.0 else 20
    elif direction == "BULLISH" and price_change_pct > 0 and oi_change_pct < 0:
        oi_label = "Short Covering"
        oi_pts = 15
    elif direction == "BEARISH" and price_change_pct < 0 and oi_change_pct < 0:
        oi_label = "Long Unwinding"
        oi_pts = 15

    # Greeks & VIX Filter (+30): |Delta| in [0.45, 0.65] AND India VIX not extreme spike (< 24)
    abs_delta = abs(delta)
    delta_ok = 0.45 <= abs_delta <= 0.65
    vix_ok = india_vix < 24.0
    greeks_pts = (20 if delta_ok else 6) + (10 if vix_ok else 0)

    total = int(min(100, price_action_pts + oi_pts + volume_spike_pts + greeks_pts))
    return {
        "score": total,
        "oi_label": oi_label,
        "breakdown": {
            "price_action": price_action_pts,
            "oi_buildup": oi_pts,
            "volume_spike": volume_spike_pts,
            "greeks_vix": greeks_pts,
        },
        "delta_ok": delta_ok,
        "vix_ok": vix_ok,
    }


def _generate_synthetic_candles(symbol: str, base_price: float, bars: int = 80, bias: float = 0.0) -> list[dict[str, float]]:
    bucket = int(time.time() // 300)
    rng = _seed_rng(f"cp:{symbol}:{bucket}")
    now = (int(time.time()) // 300) * 300
    price = base_price * (1.0 - bias * 0.012)
    candles: list[dict[str, float]] = []

    for i in range(bars):
        drift = bias * 0.00045
        step = rng.normal(drift, 0.0022)
        if i == bars - 1 and abs(bias) > 0.2:
            step = bias * 0.0055
        open_p = price
        close_p = max(1.0, open_p * (1.0 + step))
        high_p = max(open_p, close_p) * (1.0 + abs(rng.normal(0, 0.0012)))
        low_p = min(open_p, close_p) * (1.0 - abs(rng.normal(0, 0.0012)))
        vol = float(rng.integers(28000, 62000))
        if i == bars - 1 and abs(bias) > 0.4:
            vol *= float(rng.uniform(1.65, 2.5))
        candles.append(
            {
                "time": float(now - (bars - 1 - i) * 300),
                "open": round(open_p, 2),
                "high": round(high_p, 2),
                "low": round(low_p, 2),
                "close": round(close_p, 2),
                "volume": round(vol, 0),
            }
        )
        price = close_p
    return candles


def _generate_log_returns_60d(symbol: str, base_vol_5m: float = 0.0026) -> np.ndarray:
    """Fallback 60 trading days × 75 five-min bars = 4,500 log-returns (when Upstox key is absent)."""
    rng = _seed_rng(f"lr60:{symbol}")
    n = 60 * 75
    returns = rng.normal(0.00001, base_vol_5m, size=n)
    # Slight fat-tail realism
    shock_idx = rng.choice(n, size=int(n * 0.015), replace=False)
    returns[shock_idx] *= rng.uniform(1.8, 3.0, size=shock_idx.size)
    return returns


def _v3_unit_interval(interval: str) -> tuple[str, str]:
    key = interval.strip().lower()
    if key in ("5minute", "5m", "minutes/5"):
        return "minutes", "5"
    if key in ("1minute", "1m", "minutes/1"):
        return "minutes", "1"
    if key in ("15minute", "15m", "minutes/15"):
        return "minutes", "15"
    if key in ("30minute", "30m", "minutes/30"):
        return "minutes", "30"
    return "minutes", "5"


async def fetch_upstox_historical_candles(
    instrument_key: str,
    interval: str = "5minute",
    days: int = 10,
) -> list[dict[str, float]]:
    token = _upstox_token()
    if not token:
        return []
    unit, count = _v3_unit_interval(interval)
    to_date = _today_ist().strftime("%Y-%m-%d")
    from_date = (_today_ist() - dt.timedelta(days=days)).strftime("%Y-%m-%d")
    url = f"{UPSTOX_V3_BASE}/historical-candle/{quote(instrument_key, safe='')}/{unit}/{count}/{to_date}/{from_date}"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, headers=_upstox_headers())
            if resp.status_code != 200:
                return []
            raw = resp.json().get("data", {}).get("candles", [])
            # Upstox returns newest-first [iso_ts, o, h, l, c, v, oi]
            out: list[dict[str, float]] = []
            for row in reversed(raw):
                ts = dt.datetime.fromisoformat(str(row[0]).replace("Z", "+00:00")).timestamp()
                out.append(
                    {
                        "time": float(ts),
                        "open": float(row[1]),
                        "high": float(row[2]),
                        "low": float(row[3]),
                        "close": float(row[4]),
                        "volume": float(row[5]),
                    }
                )
            return out
    except Exception:
        return []


async def fetch_upstox_intraday_candles(
    instrument_key: str,
    interval: str = "5minute",
) -> list[dict[str, float]]:
    token = _upstox_token()
    if not token:
        return []
    unit, count = _v3_unit_interval(interval)
    url = f"{UPSTOX_V3_BASE}/historical-candle/intraday/{quote(instrument_key, safe='')}/{unit}/{count}"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, headers=_upstox_headers())
            if resp.status_code != 200:
                return []
            raw = resp.json().get("data", {}).get("candles", [])
            out: list[dict[str, float]] = []
            for row in reversed(raw):
                ts = dt.datetime.fromisoformat(str(row[0]).replace("Z", "+00:00")).timestamp()
                out.append(
                    {
                        "time": float(ts),
                        "open": float(row[1]),
                        "high": float(row[2]),
                        "low": float(row[3]),
                        "close": float(row[4]),
                        "volume": float(row[5]),
                    }
                )
            return out
    except Exception:
        return []


async def fetch_upstox_option_chain(
    instrument_key: str,
    expiry_date: str | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    token = _upstox_token()
    if not token:
        return [], None
    expiry = expiry_date or await fetch_nearest_upstox_expiry(instrument_key)
    if not expiry:
        return [], None
    url = f"{UPSTOX_BASE}/option/chain"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                url,
                headers=_upstox_headers(),
                params={"instrument_key": instrument_key, "expiry_date": expiry},
            )
            if resp.status_code != 200:
                return [], expiry
            return resp.json().get("data", []) or [], expiry
    except Exception:
        return [], expiry


async def fetch_upstox_ltp_map(instrument_keys: list[str]) -> dict[str, float]:
    """Fetch live LTPs for one or more Upstox instrument keys."""
    token = _upstox_token()
    keys = [k for k in instrument_keys if k]
    if not token or not keys:
        return {}
    url = f"{UPSTOX_BASE}/market-quote/ltp"
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(url, headers=_upstox_headers(), params={"instrument_key": ",".join(keys)})
            if resp.status_code != 200:
                return {}
            data = resp.json().get("data", {}) or {}
            out: dict[str, float] = {}
            for k, v in data.items():
                if isinstance(v, dict) and v.get("last_price") is not None:
                    token_key = str(v.get("instrument_token") or k)
                    out[token_key] = float(v["last_price"])
                    out[k] = float(v["last_price"])
            return out
    except Exception:
        return {}


async def fetch_60d_log_returns(symbol: str, instrument_key: str | None = None) -> tuple[np.ndarray, str]:
    """Return 60-day 5-min log-returns from Upstox if connected, else calibrated fallback."""
    key = instrument_key or DEFAULT_INSTRUMENT_KEYS.get(symbol.upper(), "")
    if _upstox_token() and key:
        candles = await fetch_upstox_historical_candles(key, interval="5minute", days=85)
        if len(candles) >= 120:
            closes = np.array([c["close"] for c in candles], dtype=float)
            closes = closes[closes > 0]
            log_rets = np.diff(np.log(closes))
            if log_rets.size >= 60:
                return log_rets, "upstox_live"
    return _generate_log_returns_60d(symbol.upper()), "fallback_snapshot"


def _build_oi_bars(spot: float, step: float, direction: str, rng: np.random.Generator) -> list[dict[str, Any]]:
    atm = round(spot / step) * step
    bars: list[dict[str, Any]] = []
    for k in range(-3, 4):
        strike = float(atm + k * step)
        ce_chg = float(rng.uniform(-4.0, 14.0 if direction == "BEARISH" else 8.0))
        pe_chg = float(rng.uniform(-4.0, 14.0 if direction == "BULLISH" else 8.0))
        bars.append(
            {
                "strike": strike,
                "ce_oi_chg_pct": round(ce_chg, 2),
                "pe_oi_chg_pct": round(pe_chg, 2),
                "is_atm": k == 0,
            }
        )
    return bars


def _build_live_oi_bars(chain: list[dict[str, Any]], spot: float) -> list[dict[str, Any]]:
    sorted_chain = sorted(chain, key=lambda r: float(r.get("strike_price") or 0.0))
    if not sorted_chain:
        return []
    atm_idx = min(range(len(sorted_chain)), key=lambda i: abs(float(sorted_chain[i].get("strike_price") or 0.0) - spot))
    start = max(0, atm_idx - 3)
    end = min(len(sorted_chain), start + 7)
    bars: list[dict[str, Any]] = []
    for idx in range(start, end):
        row = sorted_chain[idx]
        ce_md = (row.get("call_options") or {}).get("market_data") or {}
        pe_md = (row.get("put_options") or {}).get("market_data") or {}
        ce_oi = float(ce_md.get("oi") or 0.0)
        ce_prev = float(ce_md.get("prev_oi") or ce_oi)
        pe_oi = float(pe_md.get("oi") or 0.0)
        pe_prev = float(pe_md.get("prev_oi") or pe_oi)
        ce_chg = ((ce_oi - ce_prev) / max(ce_prev, 1.0)) * 100.0 if ce_prev > 0 else 0.0
        pe_chg = ((pe_oi - pe_prev) / max(pe_prev, 1.0)) * 100.0 if pe_prev > 0 else 0.0
        bars.append(
            {
                "strike": float(row.get("strike_price") or 0.0),
                "ce_oi_chg_pct": round(ce_chg, 2),
                "pe_oi_chg_pct": round(pe_chg, 2),
                "is_atm": idx == atm_idx,
            }
        )
    return bars


async def scan_copilot_setups(min_score: int = 75) -> dict[str, Any]:
    """Run deterministic 0-100 Confluence Scan across indices & top F&O names."""
    token = _upstox_token()
    live_mode = False
    india_vix = 13.8
    nifty_pcr = 1.14
    fii_net_cr = 1280.5
    dii_net_cr = 640.2
    expiries_used: dict[str, str] = {}
    diagnostics: dict[str, dict[str, Any]] = {}

    setups: list[dict[str, Any]] = []
    bucket = int(time.time() // 300)

    if token:
        ltps = await fetch_upstox_ltp_map([DEFAULT_INSTRUMENT_KEYS["INDIAVIX"], DEFAULT_INSTRUMENT_KEYS["NIFTY"]])
        if DEFAULT_INSTRUMENT_KEYS["INDIAVIX"] in ltps:
            india_vix = round(ltps[DEFAULT_INSTRUMENT_KEYS["INDIAVIX"]], 2)

        for sym in ("NIFTY", "BANKNIFTY"):
            key = DEFAULT_INSTRUMENT_KEYS[sym]
            hist_candles = await fetch_upstox_historical_candles(key, interval="5minute", days=10)
            intra_candles = await fetch_upstox_intraday_candles(key, interval="5minute")
            by_ts = {c["time"]: c for c in hist_candles}
            for c in intra_candles:
                by_ts[c["time"]] = c
            candles = [by_ts[t] for t in sorted(by_ts.keys())]
            chain, active_expiry = await fetch_upstox_option_chain(key)
            if active_expiry:
                expiries_used[sym] = active_expiry
            diagnostics[sym] = {
                "hist_bars": len(hist_candles),
                "intra_bars": len(intra_candles),
                "total_bars": len(candles),
                "chain_rows": len(chain),
                "expiry": active_expiry,
            }
            if len(candles) >= 22 and chain:
                live_mode = True
                spot = candles[-1]["close"]
                prev_close = candles[0]["open"]
                pct_chg = ((spot - prev_close) / max(prev_close, 1.0)) * 100.0
                direction = "BULLISH" if pct_chg >= 0 else "BEARISH"
                opt_side = "CE" if direction == "BULLISH" else "PE"

                total_ce_oi = sum(float((r.get("call_options") or {}).get("market_data", {}).get("oi", 0)) for r in chain)
                total_pe_oi = sum(float((r.get("put_options") or {}).get("market_data", {}).get("oi", 0)) for r in chain)
                pcr = total_pe_oi / max(total_ce_oi, 1.0)
                if sym == "NIFTY":
                    nifty_pcr = round(pcr, 2)

                # Pick closest option with |Delta| in [0.45, 0.65]
                best_row = None
                best_dist = 999.0
                for row in chain:
                    leg = row.get("call_options" if opt_side == "CE" else "put_options") or {}
                    greeks = leg.get("option_greeks") or {}
                    delta = float(greeks.get("delta") or 0.0)
                    dist = abs(abs(delta) - 0.54)
                    if dist < best_dist:
                        best_dist = dist
                        best_row = (row, leg, greeks)

                if best_row is None:
                    continue
                row, leg, greeks = best_row
                md = leg.get("market_data") or {}
                ltp_opt = float(md.get("ltp") or 0.0)
                oi_curr = float(md.get("oi") or 0.0)
                oi_prev = float(md.get("prev_oi") or oi_curr)
                oi_chg_pct = ((oi_curr - oi_prev) / max(oi_prev, 1.0)) * 100.0
                delta = float(greeks.get("delta") or (0.54 if opt_side == "CE" else -0.54))
                theta = abs(float(greeks.get("theta") or max(ltp_opt * 0.04, 1.5)))
                strike = float(row.get("strike_price") or spot)
                opt_key = str(leg.get("instrument_key") or "")

                sig = _compute_vwap_and_signals(candles, direction)
                scored = _score_confluence(
                    direction=direction,
                    price_action_pts=sig["price_action_pts"],
                    oi_change_pct=oi_chg_pct,
                    price_change_pct=pct_chg,
                    volume_spike_pts=sig["volume_spike_pts"],
                    delta=delta,
                    india_vix=india_vix,
                )
                meta = next((c for c in SCAN_CANDIDATES if c["symbol"] == sym), SCAN_CANDIDATES[0])
                sl_pts = round(max(ltp_opt * 0.22, 6.0), 2)
                tgt_pts = round(sl_pts * 2.2, 2)

                if scored["score"] >= min_score and ltp_opt > 0:
                    setups.append(
                        {
                            "symbol": sym,
                            "name": meta["name"],
                            "sector": meta["sector"],
                            "direction": direction,
                            "option_type": opt_side,
                            "strike": strike,
                            "option_symbol": f"{sym} {int(strike)} {opt_side}",
                            "instrument_key": opt_key,
                            "underlying_key": key,
                            "spot": round(spot, 2),
                            "vwap": sig["vwap"],
                            "entry_price": round(ltp_opt, 2),
                            "stop_loss": round(max(1.0, ltp_opt - sl_pts), 2),
                            "target_price": round(ltp_opt + tgt_pts, 2),
                            "sl_points": sl_pts,
                            "target_points": tgt_pts,
                            "rr_ratio": round(tgt_pts / max(sl_pts, 0.01), 2),
                            "lot_size": meta["lot_size"],
                            "delta": round(abs(delta), 3),
                            "theta": round(theta, 2),
                            "pcr": round(pcr, 2),
                            "oi_change_pct": round(oi_chg_pct, 2),
                            "oi_trend": scored["oi_label"],
                            "vol_ratio": sig["vol_ratio"],
                            "price_change_pct": round(pct_chg, 2),
                            "score": scored["score"],
                            "score_breakdown": scored["breakdown"],
                            "candles": candles[-48:],
                            "oi_bars": _build_live_oi_bars(chain, spot),
                            "expiry_date": active_expiry,
                        }
                    )

    # Deterministic realistic preview when UPSTOX_ACCESS_TOKEN is not configured or off-market
    if not live_mode:
        bias_presets = [0.95, 0.85, 0.78, -0.82, 0.72, -0.76, 0.42, -0.35, 0.88, -0.68, 0.30, 0.65]
        for idx, cand in enumerate(SCAN_CANDIDATES):
            sym = cand["symbol"]
            rng = _seed_rng(f"setup:{sym}:{bucket}")
            bias = bias_presets[idx % len(bias_presets)]
            base_price = float(_UNIVERSE_MAP[sym].base_price) if sym in _UNIVERSE_MAP else float(cand["base_price"])
            candles = _generate_synthetic_candles(sym, base_price, bars=72, bias=bias)
            spot = candles[-1]["close"]
            prev = candles[0]["open"]
            pct_chg = ((spot - prev) / max(prev, 1.0)) * 100.0
            direction = "BULLISH" if bias >= 0 else "BEARISH"
            opt_side = "CE" if direction == "BULLISH" else "PE"

            sig = _compute_vwap_and_signals(candles, direction)
            delta = float(round(rng.uniform(0.47, 0.62), 3))
            oi_chg_pct = float(round(rng.uniform(2.6, 11.4), 2)) if abs(bias) > 0.55 else float(round(rng.uniform(-3.0, 1.4), 2))
            scored = _score_confluence(
                direction=direction,
                price_action_pts=sig["price_action_pts"],
                oi_change_pct=oi_chg_pct,
                price_change_pct=pct_chg,
                volume_spike_pts=sig["volume_spike_pts"],
                delta=delta,
                india_vix=india_vix,
            )

            if scored["score"] < min_score:
                continue

            step = cand["strike_step"]
            strike = float(round(spot / step) * step)
            # Realistic ATM option premium ~0.7%-1.8% of spot
            prem_pct = 0.0082 if cand["sector"] == "Index" else 0.021
            entry_price = round(max(12.0, spot * prem_pct * float(rng.uniform(0.92, 1.12))), 2)
            sl_pts = round(max(entry_price * 0.22, 4.0), 2)
            tgt_pts = round(sl_pts * float(rng.uniform(2.05, 2.55)), 2)
            theta = round(max(entry_price * 0.038, 1.2), 2)

            setups.append(
                {
                    "symbol": sym,
                    "name": cand["name"],
                    "sector": cand["sector"],
                    "direction": direction,
                    "option_type": opt_side,
                    "strike": strike,
                    "option_symbol": f"{sym} {int(strike)} {opt_side}",
                    "instrument_key": f"SIM|{sym}|{int(strike)}{opt_side}",
                    "underlying_key": DEFAULT_INSTRUMENT_KEYS.get(sym, f"NSE_EQ|{sym}"),
                    "spot": round(spot, 2),
                    "vwap": sig["vwap"],
                    "entry_price": entry_price,
                    "stop_loss": round(max(1.0, entry_price - sl_pts), 2),
                    "target_price": round(entry_price + tgt_pts, 2),
                    "sl_points": sl_pts,
                    "target_points": tgt_pts,
                    "rr_ratio": round(tgt_pts / max(sl_pts, 0.01), 2),
                    "lot_size": cand["lot_size"],
                    "delta": delta,
                    "theta": theta,
                    "pcr": round(nifty_pcr + float(rng.uniform(-0.18, 0.22)), 2),
                    "oi_change_pct": oi_chg_pct,
                    "oi_trend": scored["oi_label"],
                    "vol_ratio": sig["vol_ratio"],
                    "price_change_pct": round(pct_chg, 2),
                    "score": scored["score"],
                    "score_breakdown": scored["breakdown"],
                    "candles": candles[-48:],
                    "oi_bars": _build_oi_bars(spot, step, direction, rng),
                }
            )

    setups.sort(key=lambda s: (s["score"], s["vol_ratio"]), reverse=True)
    return {
        "ts": int(time.time()),
        "source": "upstox_live" if live_mode else "fallback_snapshot",
        "expiries": expiries_used,
        "diagnostics": diagnostics,
        "min_score": min_score,
        "count": len(setups),
        "regime": {
            "india_vix": india_vix,
            "nifty_pcr": nifty_pcr,
            "fii_net_cr": fii_net_cr,
            "dii_net_cr": dii_net_cr,
            "bias": "BULLISH" if nifty_pcr >= 1.0 else "BEARISH",
            "vix_status": "NORMAL" if india_vix < 20 else ("ELEVATED" if india_vix < 24 else "SPIKE"),
        },
        "setups": setups,
    }
