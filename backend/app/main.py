"""FastAPI application entrypoint for the FinAlly backend."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI

# Load .env from project root (one level up from backend/)
_dotenv = Path(__file__).resolve().parent.parent.parent / ".env"
load_dotenv(_dotenv)
from fastapi.middleware.cors import CORSMiddleware

from . import db
from .chat import router as chat_router
from .market.cache import PriceCache
from .market.factory import create_market_data_source
from .market.seed_prices import SEED_PRICES
from .market.stream import create_stream_router
from .portfolio import router as portfolio_router
from .watchlist import router as watchlist_router

logger = logging.getLogger(__name__)

DEFAULT_TICKERS = list(SEED_PRICES.keys())

# Module-level singleton — shared across the whole app
price_cache = PriceCache()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize SQLite (lazy: creates tables + seeds if needed)
    await db.init_db()

    # Load initial cash and positions into app state
    cash = await db.get_cash_balance()
    positions_rows = await db.get_positions()
    positions: dict[str, dict[str, float]] = {}
    for row in positions_rows:
        positions[row["ticker"]] = {
            "quantity": row["quantity"],
            "avg_cost": row["avg_cost"],
        }

    app.state.cash_balance = cash
    app.state.positions = positions  # {ticker: {"quantity": ..., "avg_cost": ...}}

    # Start market data source with watched tickers from DB
    data_source = create_market_data_source(price_cache)
    app.state.market_data_source = data_source
    watched = await db.get_watchlist()
    await data_source.start(watched if watched else DEFAULT_TICKERS)

    # Start background portfolio snapshot task
    snapshot_task = asyncio.create_task(_snapshot_loop(app))

    try:
        yield
    finally:
        snapshot_task.cancel()
        try:
            await snapshot_task
        except asyncio.CancelledError:
            pass
        await data_source.stop()


async def _snapshot_loop(app: FastAPI) -> None:
    """Record a portfolio value snapshot every 30 seconds."""
    while True:
        try:
            cash = app.state.cash_balance
            positions = app.state.positions
            total = cash + sum(
                pos["quantity"] * (price_cache.get_price(t) or 0)
                for t, pos in positions.items()
            )
            await db.record_snapshot(round(total, 2))
        except Exception:
            logger.exception("Snapshot task failed")
        await asyncio.sleep(30)


app = FastAPI(
    title="FinAlly Backend",
    description="Market data and trading backend APIs for FinAlly",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(create_stream_router(price_cache))
app.include_router(portfolio_router)
app.include_router(watchlist_router)
app.include_router(chat_router)


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/prices/latest", tags=["market"])
async def get_latest_prices() -> dict[str, dict[str, dict[str, Any]]]:
    prices = price_cache.get_all()
    return {"prices": {ticker: update.to_dict() for ticker, update in prices.items()}}
