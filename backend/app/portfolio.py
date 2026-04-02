"""Portfolio and trade execution endpoints."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from . import db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/portfolio", tags=["portfolio"])


async def _refresh_state(request: Request) -> None:
    """Reload cash balance + positions from DB into app.state."""
    rows = await db.get_positions()
    positions: dict[str, dict[str, float]] = {}
    for row in rows:
        positions[row["ticker"]] = {
            "quantity": row["quantity"],
            "avg_cost": row["avg_cost"],
        }
    request.app.state.positions = positions
    request.app.state.cash_balance = await db.get_cash_balance()


def _current_price(ticker: str) -> float:
    """Fetch current price from the price cache (imported lazily to avoid circular import)."""
    from app import price_cache as _pc

    price = _pc.get_price(ticker)
    if price is None:
        raise HTTPException(status_code=400, detail=f"No price data for ticker '{ticker}'")
    return price


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get("", response_model=dict[str, Any])
async def get_portfolio(request: Request) -> dict[str, Any]:
    """Return current portfolio state: cash, positions with live P&L, totals."""
    await _refresh_state(request)

    cash_balance: float = request.app.state.cash_balance
    positions: dict[str, dict[str, float]] = request.app.state.positions

    enriched: list[dict[str, Any]] = []
    total_unrealized_pnl = 0.0

    for ticker, pos in positions.items():
        current_price = _current_price(ticker)
        cost_basis = pos["quantity"] * pos["avg_cost"]
        market_value = pos["quantity"] * current_price
        unrealized_pnl = market_value - cost_basis
        unrealized_pnl_pct = (unrealized_pnl / cost_basis * 100) if cost_basis else 0.0

        enriched.append(
            {
                "ticker": ticker,
                "quantity": pos["quantity"],
                "avg_cost": round(pos["avg_cost"], 4),
                "current_price": current_price,
                "unrealized_pnl": round(unrealized_pnl, 2),
                "unrealized_pnl_pct": round(unrealized_pnl_pct, 2),
            }
        )
        total_unrealized_pnl += unrealized_pnl

    total_value = cash_balance + sum(p["quantity"] * p["current_price"] for p in enriched)

    return {
        "cash_balance": round(cash_balance, 2),
        "positions": enriched,
        "total_value": round(total_value, 2),
        "total_unrealized_pnl": round(total_unrealized_pnl, 2),
    }


@router.post("/trade", response_model=dict[str, Any])
async def execute_trade(request: Request, body: dict[str, Any]) -> dict[str, Any]:
    """Execute a market order: buy or sell shares.

    Request body: {"ticker": "AAPL", "quantity": 10, "side": "buy"}
    """
    ticker = body.get("ticker", "").strip().upper()
    quantity = body.get("quantity")
    side = body.get("side", "").lower()

    if not ticker:
        raise HTTPException(status_code=400, detail="ticker is required")
    if not isinstance(quantity, (int, float)) or quantity <= 0:
        raise HTTPException(status_code=400, detail="quantity must be a positive number")
    if side not in ("buy", "sell"):
        raise HTTPException(status_code=400, detail="side must be 'buy' or 'sell'")

    # Get current price from cache
    price = _current_price(ticker)
    notional = round(price * quantity, 2)

    # Refresh state from DB
    await _refresh_state(request)
    cash_balance: float = request.app.state.cash_balance
    positions: dict[str, dict[str, float]] = request.app.state.positions

    if side == "buy":
        if cash_balance < notional:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient cash. Need ${notional:.2f}, have ${cash_balance:.2f}",
            )

        # Update or create position (weighted-average cost)
        existing = positions.get(ticker)
        if existing:
            new_qty = existing["quantity"] + quantity
            new_avg_cost = (
                (existing["quantity"] * existing["avg_cost"] + quantity * price) / new_qty
            )
        else:
            new_qty = quantity
            new_avg_cost = price

        await db.upsert_position(ticker, new_qty, new_avg_cost)
        new_cash = await db.update_cash_balance(-notional)

        request.app.state.cash_balance = new_cash
        request.app.state.positions = positions | {
            ticker: {"quantity": new_qty, "avg_cost": new_avg_cost}
        }

        trade_id = await db.record_trade(ticker, side, quantity, price)
        logger.info("BUY  %s %s @ $%.2f  [trade_id=%s]", quantity, ticker, price, trade_id)

    else:  # sell
        existing = positions.get(ticker)
        if not existing or existing["quantity"] < quantity:
            held = existing["quantity"] if existing else 0
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient shares. Trying to sell {quantity}, have {held}",
            )

        new_qty = existing["quantity"] - quantity
        if new_qty <= 0:
            await db.delete_position(ticker)
        else:
            await db.upsert_position(ticker, new_qty, existing["avg_cost"])

        new_cash = await db.update_cash_balance(notional)
        trade_id = await db.record_trade(ticker, side, quantity, price)

        # Update in-memory state
        if new_qty <= 0:
            positions.pop(ticker, None)
        else:
            positions[ticker] = {"quantity": new_qty, "avg_cost": existing["avg_cost"]}
        request.app.state.cash_balance = new_cash
        request.app.state.positions = positions

        logger.info("SELL %s %s @ $%.2f  [trade_id=%s]", quantity, ticker, price, trade_id)

    # Record portfolio snapshot immediately after trade
    from app import price_cache as _pc

    positions_snapshot = request.app.state.positions
    live_total = new_cash + sum(
        pos["quantity"] * (_pc.get_price(t) or 0) for t, pos in positions_snapshot.items()
    )
    await db.record_snapshot(live_total)

    return {
        "success": True,
        "trade_id": trade_id,
        "message": f"{side.upper()} executed: {quantity} shares of {ticker} at ${price:.2f}",
        "cash_balance": round(new_cash, 2),
        "total_value": round(live_total, 2),
    }


@router.get("/history", response_model=dict[str, list[dict[str, Any]]])
async def get_history(limit: int = 100) -> dict[str, list[dict[str, Any]]]:
    """Return portfolio value snapshots for the P&L chart."""
    limit = max(1, min(limit, 1000))
    rows = await db.get_snapshots(limit=limit)
    return {
        "snapshots": [
            {
                "total_value": row["total_value"],
                "recorded_at": row["recorded_at"],
            }
            for row in rows
        ]
    }
