"""Background Auto-Exit Worker (09:15-15:30 IST, every 5-10s)."""

from __future__ import annotations

import asyncio
import datetime as dt
import logging
import os
from app.copilot.risk_engine import close_paper_trade, fetch_open_trades
from app.copilot.scanner import fetch_upstox_ltp_map

logger = logging.getLogger("copilot.worker")
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


def is_market_hours_ist(now: dt.datetime | None = None) -> bool:
    current = now.astimezone(IST) if now else dt.datetime.now(IST)
    if current.weekday() >= 5:
        return False
    hhmm = current.hour * 100 + current.minute
    return 915 <= hhmm <= 1530


async def run_auto_exit_cycle() -> int:
    """Single check pass — also callable directly by tests or cron endpoints."""
    open_trades, _ = await fetch_open_trades()
    if not open_trades:
        return 0

    keys = [
        str(t.get("instrument_key") or "")
        for t in open_trades
        if t.get("instrument_key") and not str(t.get("instrument_key")).startswith("SIM|")
    ]
    if not keys:
        return 0

    ltp_map = await fetch_upstox_ltp_map(keys)
    closed = 0
    for trade in open_trades:
        ikey = str(trade.get("instrument_key") or "")
        ltp = ltp_map.get(ikey)
        if ltp is None:
            continue
        target = float(trade.get("target_price") or 0.0)
        sl = float(trade.get("stop_loss") or 0.0)

        if target > 0 and ltp >= target:
            await close_paper_trade(trade, exit_price=ltp, status="CLOSED_TP")
            logger.info("Auto-exit CLOSED_TP | %s @ %.2f", trade.get("option_symbol"), ltp)
            closed += 1
        elif sl > 0 and ltp <= sl:
            await close_paper_trade(trade, exit_price=ltp, status="CLOSED_SL")
            logger.info("Auto-exit CLOSED_SL | %s @ %.2f", trade.get("option_symbol"), ltp)
            closed += 1
    return closed


async def auto_exit_worker_loop() -> None:
    interval = max(5, min(10, int(os.getenv("COPILOT_WORKER_INTERVAL_SEC", "7"))))
    force_run = os.getenv("COPILOT_WORKER_ALWAYS_ON", "false").lower() == "true"
    logger.info("Quant Co-Pilot auto-exit worker started (interval=%ss)", interval)
    try:
        while True:
            try:
                if force_run or is_market_hours_ist():
                    await run_auto_exit_cycle()
            except Exception as exc:
                logger.warning("Auto-exit cycle error: %s", exc)
            await asyncio.sleep(interval)
    except asyncio.CancelledError:
        logger.info("Quant Co-Pilot auto-exit worker stopped")
        raise
