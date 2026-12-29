"""FastAPI routes for Advance Mode — registered cleanly in app/main.py."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.advance.engine import (
    analyze_nse_mcp_query,
    get_breadth_flow_snapshot,
    get_intraday_order_blocks,
)
from app.advance.universe import serialize_universe

router = APIRouter(prefix="/api/advance", tags=["advance-mode"])


class AnalystChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    symbol: str | None = Field(default=None, max_length=32)


@router.get("/universe")
async def advance_universe() -> dict[str, Any]:
    items = serialize_universe()
    return {"count": len(items), "results": items}


@router.get("/breadth-flow")
async def advance_breadth_flow() -> dict[str, Any]:
    return get_breadth_flow_snapshot()


@router.get("/stock/{symbol}/order-blocks")
async def advance_order_blocks(
    symbol: str,
    interval: str = Query("5m", pattern="^(5m|15m)$"),
    bars: int = Query(96, ge=48, le=160),
) -> dict[str, Any]:
    try:
        return get_intraday_order_blocks(symbol=symbol, interval=interval, bars=bars)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/analyst/chat")
async def advance_analyst_chat(body: AnalystChatRequest) -> dict[str, Any]:
    return await analyze_nse_mcp_query(message=body.message, symbol=body.symbol)
