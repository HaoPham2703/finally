"""Watchlist management endpoints — persisted to SQLite."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from . import db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/watchlist", tags=["watchlist"])


def _current_price(ticker: str) -> float | None:
    """Fetch current price from the price cache."""
    from app import price_cache as _pc

    return _pc.get_price(ticker)


@router.get("", response_model=dict[str, Any])
async def get_watchlist(request: Request) -> dict[str, Any]:
    """Return the user's watchlist with live prices from the cache."""
    user_id = "default"
    tickers = await db.get_watchlist(user_id)

    prices: dict[str, dict[str, Any]] = {}
    for ticker in tickers:
        pu = _current_price(ticker)
        if pu is not None:
            from app import price_cache as _pc

            update = _pc.get(ticker)
            if update:
                prices[ticker] = update.to_dict()

    return {"tickers": tickers, "prices": prices}


@router.post("", response_model=dict[str, Any])
async def add_watchlist_ticker(request: Request, body: dict[str, str]) -> dict[str, Any]:
    """Add a ticker to the watchlist.

    Body: {"ticker": "AAPL"}
    Also starts streaming prices for this ticker via the market data source.
    """
    ticker = body.get("ticker", "").strip().upper()
    if not ticker:
        raise HTTPException(status_code=400, detail="ticker cannot be empty")

    user_id = "default"

    # Persist to DB
    inserted = await db.add_to_watchlist(ticker, user_id)
    if not inserted:
        raise HTTPException(status_code=409, detail=f"'{ticker}' is already in your watchlist")

    # Tell market data source to start streaming this ticker
    source = request.app.state.market_data_source
    await source.add_ticker(ticker)

    tickers = await db.get_watchlist(user_id)
    logger.info("Watchlist: added %s", ticker)
    return {"message": f"Added {ticker} to watchlist", "tickers": tickers}


@router.delete("/{ticker}", response_model=dict[str, Any])
async def remove_watchlist_ticker(request: Request, ticker: str) -> dict[str, Any]:
    """Remove a ticker from the watchlist.

    Also stops streaming prices for this ticker.
    """
    normalized = ticker.strip().upper()
    if not normalized:
        raise HTTPException(status_code=400, detail="ticker cannot be empty")

    user_id = "default"
    removed = await db.remove_from_watchlist(normalized, user_id)
    if not removed:
        raise HTTPException(status_code=404, detail=f"'{normalized}' not found in watchlist")

    # Stop market data stream for this ticker
    source = request.app.state.market_data_source
    await source.remove_ticker(normalized)

    tickers = await db.get_watchlist(user_id)
    logger.info("Watchlist: removed %s", normalized)
    return {"message": f"Removed {normalized} from watchlist", "tickers": tickers}
