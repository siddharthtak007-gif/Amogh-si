"""FastAPI router for Quant Co-Pilot endpoints (/api/copilot/*)."""

from __future__ import annotations

import os
from typing import Any

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.copilot.ai_analyst import generate_three_bullet_thesis
from app.copilot.risk_engine import (
    calculate_lot_sizing,
    get_portfolio_summary,
    insert_paper_trade,
)
from app.copilot.scanner import fetch_60d_log_returns, scan_copilot_setups
from app.copilot.timemachine import run_time_machine
from app.copilot.trade_plan import generate_stock_trade_plan

router = APIRouter(prefix="/api/copilot", tags=["quant-copilot"])


class AnalyzeRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    option_symbol: str | None = None
    direction: str = Field(default="BULLISH")
    option_type: str = Field(default="CE", pattern="^(CE|PE)$")
    spot: float = Field(..., gt=0)
    entry_price: float = Field(..., gt=0)
    stop_loss: float = Field(..., gt=0)
    target_price: float = Field(..., gt=0)
    lot_size: int = Field(default=75, gt=0)
    delta: float = Field(default=0.54, ge=0.05, le=0.99)
    theta: float = Field(default=6.0, ge=0.0)
    score: int = Field(default=80, ge=0, le=100)
    oi_trend: str = Field(default="Long Buildup")
    oi_change_pct: float = Field(default=0.0)
    pcr: float = Field(default=1.1)
    india_vix: float = Field(default=13.8)
    horizon_candles: int = Field(default=18, ge=12, le=24)
    total_capital: float = Field(default=100_000.0, gt=0)
    max_risk_pct: float = Field(default=2.0, gt=0, le=10.0)
    underlying_key: str | None = None


class PaperTradeRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    option_symbol: str = Field(..., min_length=1, max_length=64)
    option_type: str = Field(..., pattern="^(CE|PE)$")
    strike: float = Field(..., gt=0)
    lot_size: int = Field(..., gt=0)
    entry_price: float = Field(..., gt=0)
    stop_loss: float = Field(..., gt=0)
    target_price: float = Field(..., gt=0)
    total_capital: float = Field(default=100_000.0, gt=0)
    max_risk_pct: float = Field(default=2.0, gt=0, le=10.0)
    daily_max_loss: float | None = Field(default=None, gt=0)
    score: int | None = None
    tm_target_prob: float | None = None
    tm_expected_value: float | None = None
    thesis: str | None = None
    instrument_key: str | None = None


class TradePlanRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    capital: float = Field(default=100_000.0, gt=0)
    risk_percent: float = Field(default=1.0, gt=0, le=10.0)
    segment: str = Field(default="FNO", pattern="^(EQUITY|FNO)$")


@router.get("/scan")
async def copilot_scan(
    min_score: int = Query(75, ge=0, le=100),
) -> dict[str, Any]:
    data = await scan_copilot_setups(min_score=min_score)
    data["integrations"] = {
        "upstox": bool(os.getenv("UPSTOX_ACCESS_TOKEN", "").strip()),
        "supabase": bool(
            (os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").strip()
            and (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_ANON_KEY") or "").strip()
        ),
        "gemini": bool(os.getenv("GEMINI_API_KEY", "").strip()),
    }
    return data


@router.post("/analyze")
async def copilot_analyze(body: AnalyzeRequest) -> dict[str, Any]:
    sl_points = round(max(0.05, body.entry_price - body.stop_loss), 2)
    tgt_points = round(max(0.05, body.target_price - body.entry_price), 2)
    rr_ratio = round(tgt_points / sl_points, 2)

    sizing = calculate_lot_sizing(
        total_capital=body.total_capital,
        max_risk_pct=body.max_risk_pct,
        sl_points=sl_points,
        lot_size=body.lot_size,
    )
    lots_for_sim = max(1, sizing["lots"])

    log_returns, ret_source = await fetch_60d_log_returns(body.symbol, body.underlying_key)
    tm = run_time_machine(
        symbol=body.symbol,
        spot=body.spot,
        entry_price=body.entry_price,
        stop_loss=body.stop_loss,
        target_price=body.target_price,
        lot_size=body.lot_size,
        lots=lots_for_sim,
        delta=body.delta,
        theta_per_day=body.theta,
        option_type=body.option_type,
        horizon_candles=body.horizon_candles,
        n_paths=10_000,
        log_returns=log_returns,
    )

    thesis = await generate_three_bullet_thesis(
        {
            "symbol": body.symbol,
            "option_symbol": body.option_symbol or body.symbol,
            "direction": body.direction,
            "score": body.score,
            "oi_trend": body.oi_trend,
            "oi_change_pct": body.oi_change_pct,
            "pcr": body.pcr,
            "india_vix": body.india_vix,
            "entry_price": body.entry_price,
            "stop_loss": body.stop_loss,
            "target_price": body.target_price,
            "rr_ratio": rr_ratio,
            "time_machine": {
                "target_hit_prob": tm["target_hit_prob"],
                "sl_hit_prob": tm["sl_hit_prob"],
                "expected_value_inr": tm["expected_value_inr"],
            },
        }
    )

    return {
        "symbol": body.symbol,
        "option_symbol": body.option_symbol or body.symbol,
        "returns_source": ret_source,
        "rr_ratio": rr_ratio,
        "sizing": sizing,
        "time_machine": tm,
        "ai_thesis": thesis,
    }


@router.post("/paper-trade")
async def copilot_paper_trade(body: PaperTradeRequest) -> dict[str, Any]:
    daily_limit = (
        body.daily_max_loss
        if body.daily_max_loss is not None
        else float(os.getenv("COPILOT_DAILY_MAX_LOSS", "5000"))
    )
    return await insert_paper_trade(
        symbol=body.symbol,
        option_symbol=body.option_symbol,
        option_type=body.option_type,
        strike=body.strike,
        lot_size=body.lot_size,
        entry_price=body.entry_price,
        stop_loss=body.stop_loss,
        target_price=body.target_price,
        total_capital=body.total_capital,
        max_risk_pct=body.max_risk_pct,
        daily_max_loss=daily_limit,
        score=body.score,
        tm_target_prob=body.tm_target_prob,
        tm_expected_value=body.tm_expected_value,
        thesis=body.thesis,
        instrument_key=body.instrument_key,
    )


@router.get("/portfolio")
async def copilot_portfolio(
    daily_max_loss: float | None = Query(None, gt=0),
) -> dict[str, Any]:
    return await get_portfolio_summary(daily_max_loss=daily_max_loss)


@router.post("/trade-plan")
async def copilot_trade_plan(body: TradePlanRequest) -> dict[str, Any]:
    seg = "EQUITY" if body.segment.upper() == "EQUITY" else "FNO"
    return await generate_stock_trade_plan(
        symbol=body.symbol,
        capital=body.capital,
        risk_percent=body.risk_percent,
        segment=seg,  # type: ignore[arg-type]
    )
