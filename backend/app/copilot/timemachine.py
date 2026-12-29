"""Vectorized NumPy F&O Monte Carlo Engine (10,000 paths, 12-24 candles ahead)."""

from __future__ import annotations

import hashlib
from typing import Any

import numpy as np


def run_time_machine(
    *,
    symbol: str,
    spot: float,
    entry_price: float,
    stop_loss: float,
    target_price: float,
    lot_size: int,
    lots: int = 1,
    delta: float = 0.54,
    theta_per_day: float = 6.0,
    option_type: str = "CE",
    horizon_candles: int = 18,
    n_paths: int = 10_000,
    log_returns: np.ndarray | None = None,
    slippage_pct: float = 0.0015,  # 0.15% slippage
    brokerage_flat_inr: float = 40.0,  # ₹40 flat round-trip brokerage
) -> dict[str, Any]:
    """
    Simulate N=10,000 vectorized underlying paths over next 12-24 five-minute candles,
    map through option Delta & Theta decay, subtract 0.15% slippage + ₹40 brokerage,
    and compute target/SL hit probabilities + Expected Value (₹).
    """
    horizon = max(12, min(24, int(horizon_candles)))
    paths = max(1000, min(25_000, int(n_paths)))
    qty = max(1, int(lot_size)) * max(1, int(lots))
    abs_delta = float(max(0.2, min(0.95, abs(delta))))
    sign = 1.0 if option_type.upper() == "CE" else -1.0

    # Deterministic per symbol/setup seed so repeated clicks are reproducible & fast
    digest = hashlib.sha256(f"{symbol}:{entry_price:.2f}:{stop_loss:.2f}:{target_price:.2f}:{horizon}".encode()).digest()
    rng = np.random.default_rng(int.from_bytes(digest[:8], "little") % (2**32 - 1))

    if log_returns is not None and log_returns.size >= 60:
        sampled_rets = rng.choice(log_returns, size=(paths, horizon), replace=True)
    else:
        sampled_rets = rng.normal(0.00008 * sign, 0.0026, size=(paths, horizon))

    # Underlying price paths: (N, H)
    cum_log = np.cumsum(sampled_rets, axis=1)
    spot_paths = spot * np.exp(cum_log)

    # Theta decay accrued per 5-min bar (75 five-min bars per NSE session)
    theta_per_bar = max(0.0, float(theta_per_day)) / 75.0
    bar_idx = np.arange(1, horizon + 1, dtype=float)
    theta_drag = bar_idx * theta_per_bar  # shape (H,)

    # Option price paths using Delta + light Gamma-proxy convexity + Theta drag
    d_spot = (spot_paths - spot) * sign
    opt_paths = entry_price + abs_delta * d_spot + 0.000018 * (d_spot**2) - theta_drag
    opt_paths = np.maximum(0.05, opt_paths)

    # Friction per path: 0.15% slippage on entry+exit notional + ₹40 flat brokerage
    entry_cost = entry_price * qty * slippage_pct
    exit_slip = opt_paths * qty * slippage_pct

    hit_tp_mask = opt_paths >= target_price
    hit_sl_mask = opt_paths <= stop_loss

    # First barrier crossing index (default horizon if never hit)
    first_tp = np.where(hit_tp_mask.any(axis=1), np.argmax(hit_tp_mask, axis=1), horizon)
    first_sl = np.where(hit_sl_mask.any(axis=1), np.argmax(hit_sl_mask, axis=1), horizon)

    tp_first = first_tp < first_sl
    sl_first = first_sl < first_tp
    neither = ~(tp_first | sl_first)

    # Compute realized net P&L per simulated path
    tp_pnl = (target_price - entry_price) * qty - (entry_cost + target_price * qty * slippage_pct) - brokerage_flat_inr
    sl_pnl = (stop_loss - entry_price) * qty - (entry_cost + stop_loss * qty * slippage_pct) - brokerage_flat_inr
    eod_exit = opt_paths[:, -1]
    eod_pnl = (eod_exit - entry_price) * qty - (entry_cost + exit_slip[:, -1]) - brokerage_flat_inr

    path_pnl = np.where(tp_first, tp_pnl, np.where(sl_first, sl_pnl, eod_pnl))

    tp_prob = float(np.mean(tp_first) * 100.0)
    sl_prob = float(np.mean(sl_first) * 100.0)
    # Normalize resolved probabilities when requested side-by-side alongside timeout share
    timeout_prob = float(np.mean(neither) * 100.0)
    expected_value = float(np.mean(path_pnl))

    return {
        "target_hit_prob": round(tp_prob, 1),
        "sl_hit_prob": round(sl_prob, 1),
        "timeout_prob": round(timeout_prob, 1),
        "expected_value_inr": int(round(expected_value)),
        "median_pnl_inr": int(round(float(np.median(path_pnl)))),
        "p10_pnl_inr": int(round(float(np.percentile(path_pnl, 10)))),
        "p90_pnl_inr": int(round(float(np.percentile(path_pnl, 90)))),
        "paths": paths,
        "horizon_candles": horizon,
        "theta_cost_inr": int(round(theta_per_bar * horizon * qty)),
        "slippage_brokerage_inr": int(round(entry_cost + entry_price * qty * slippage_pct + brokerage_flat_inr)),
        "lots_simulated": int(lots),
        "qty_simulated": qty,
    }
