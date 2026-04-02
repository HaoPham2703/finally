"""Async SQLite database layer with lazy initialization and seed data."""

from __future__ import annotations

import logging
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncIterator

import aiosqlite

logger = logging.getLogger(__name__)

# Path to the SQLite database file.
# In Docker: /app/db/finally.db (volume-mounted)
# Locally: ./db/finally.db relative to the backend/ directory
_db_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("DATABASE_PATH", os.path.join(_db_dir, "db", "finally.db"))

# Single-user mode: always use this user_id
DEFAULT_USER_ID = "default"

# Default cash balance for new users
DEFAULT_CASH_BALANCE = 10_000.0

# Default watchlist tickers
DEFAULT_TICKERS = [
    "AAPL",
    "GOOGL",
    "MSFT",
    "AMZN",
    "TSLA",
    "NVDA",
    "META",
    "JPM",
    "V",
    "NFLX",
]


# ---------------------------------------------------------------------------
# Lazy initialization
# ---------------------------------------------------------------------------

_SCHEMAS = """
CREATE TABLE IF NOT EXISTS users_profile (
    id          TEXT PRIMARY KEY DEFAULT 'default',
    cash_balance REAL NOT NULL DEFAULT 10000.0,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS watchlist (
    id       TEXT PRIMARY KEY,
    user_id  TEXT NOT NULL DEFAULT 'default',
    ticker   TEXT NOT NULL,
    added_at TEXT NOT NULL,
    UNIQUE(user_id, ticker)
);

CREATE TABLE IF NOT EXISTS positions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL DEFAULT 'default',
    ticker     TEXT NOT NULL,
    quantity   REAL NOT NULL,
    avg_cost   REAL NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, ticker)
);

CREATE TABLE IF NOT EXISTS trades (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL DEFAULT 'default',
    ticker      TEXT NOT NULL,
    side        TEXT NOT NULL,
    quantity    REAL NOT NULL,
    price       REAL NOT NULL,
    executed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL DEFAULT 'default',
    total_value  REAL NOT NULL,
    recorded_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL DEFAULT 'default',
    role       TEXT NOT NULL,
    content    TEXT NOT NULL,
    actions    TEXT,
    created_at TEXT NOT NULL
);
"""


async def init_db() -> None:
    """Create database + tables + seed data if they don't exist.

    Safe to call multiple times (idempotent).
    """
    db_dir = os.path.dirname(DB_PATH)
    os.makedirs(db_dir, exist_ok=True)

    async with aiosqlite.connect(DB_PATH) as db:
        # Create all tables
        for statement in _SCHEMAS.strip().split(";"):
            stmt = statement.strip()
            if stmt:
                await db.execute(stmt)

        # Seed users_profile
        now = datetime.now(timezone.utc).isoformat()
        await db.execute(
            """
            INSERT OR IGNORE INTO users_profile (id, cash_balance, created_at)
            VALUES (?, ?, ?)
            """,
            (DEFAULT_USER_ID, DEFAULT_CASH_BALANCE, now),
        )

        # Seed default watchlist tickers
        for ticker in DEFAULT_TICKERS:
            await db.execute(
                """
                INSERT OR IGNORE INTO watchlist (id, user_id, ticker, added_at)
                VALUES (?, ?, ?, ?)
                """,
                (uuid.uuid4().hex, DEFAULT_USER_ID, ticker, now),
            )

        await db.commit()

    logger.info("Database initialized at %s", DB_PATH)


# ---------------------------------------------------------------------------
# Connection context manager
# ---------------------------------------------------------------------------

@asynccontextmanager
async def get_db() -> AsyncIterator[aiosqlite.Connection]:
    """Yield an open async SQLite connection.

    Caller is responsible for committing / closing.
    """
    db = await aiosqlite.connect(DB_PATH)
    db.row_factory = aiosqlite.Row
    try:
        yield db
    finally:
        await db.close()


# ---------------------------------------------------------------------------
# User profile
# ---------------------------------------------------------------------------

async def get_cash_balance(user_id: str = DEFAULT_USER_ID) -> float:
    """Return the user's cash balance."""
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT cash_balance FROM users_profile WHERE id = ?", (user_id,)
        )
        row = await cursor.fetchone()
        if row is None:
            return DEFAULT_CASH_BALANCE
        return row["cash_balance"]


async def set_cash_balance(balance: float, user_id: str = DEFAULT_USER_ID) -> None:
    """Update the user's cash balance."""
    async with get_db() as db:
        await db.execute(
            "UPDATE users_profile SET cash_balance = ? WHERE id = ?",
            (balance, user_id),
        )
        await db.commit()


async def update_cash_balance(delta: float, user_id: str = DEFAULT_USER_ID) -> float:
    """Atomically add delta to cash balance. Returns the new balance."""
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT cash_balance FROM users_profile WHERE id = ?",
            (user_id,),
        )
        row = await cursor.fetchone()
        current = row["cash_balance"] if row else DEFAULT_CASH_BALANCE
        new_balance = current + delta
        await db.execute(
            "UPDATE users_profile SET cash_balance = ? WHERE id = ?",
            (new_balance, user_id),
        )
        await db.commit()
    return new_balance


# ---------------------------------------------------------------------------
# Watchlist
# ---------------------------------------------------------------------------

async def get_watchlist(user_id: str = DEFAULT_USER_ID) -> list[str]:
    """Return all tickers in the user's watchlist, ordered by added_at."""
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT ticker FROM watchlist WHERE user_id = ? ORDER BY added_at",
            (user_id,),
        )
        rows = await cursor.fetchall()
        return [row["ticker"] for row in rows]


async def add_to_watchlist(
    ticker: str, user_id: str = DEFAULT_USER_ID
) -> bool:
    """Add a ticker. Returns True if inserted, False if already present."""
    try:
        async with get_db() as db:
            await db.execute(
                """
                INSERT INTO watchlist (id, user_id, ticker, added_at)
                VALUES (?, ?, ?, ?)
                """,
                (uuid.uuid4().hex, user_id, ticker.upper(), datetime.now(timezone.utc).isoformat()),
            )
            await db.commit()
        return True
    except aiosqlite.IntegrityError:
        return False  # Already in watchlist


async def remove_from_watchlist(
    ticker: str, user_id: str = DEFAULT_USER_ID
) -> bool:
    """Remove a ticker. Returns True if removed, False if not found."""
    async with get_db() as db:
        cursor = await db.execute(
            "DELETE FROM watchlist WHERE user_id = ? AND ticker = ?",
            (user_id, ticker.upper()),
        )
        await db.commit()
        return cursor.rowcount > 0


# ---------------------------------------------------------------------------
# Positions
# ---------------------------------------------------------------------------

async def get_positions(user_id: str = DEFAULT_USER_ID) -> list[dict]:
    """Return all open positions for the user."""
    async with get_db() as db:
        cursor = await db.execute(
            """
            SELECT id, ticker, quantity, avg_cost, updated_at
            FROM positions
            WHERE user_id = ?
            """,
            (user_id,),
        )
        rows = await cursor.fetchall()
        return [dict(row) for row in rows]


async def get_position(
    ticker: str, user_id: str = DEFAULT_USER_ID
) -> dict | None:
    """Return one position or None."""
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT * FROM positions WHERE user_id = ? AND ticker = ?",
            (user_id, ticker.upper()),
        )
        row = await cursor.fetchone()
        return dict(row) if row else None


async def upsert_position(
    ticker: str,
    quantity: float,
    avg_cost: float,
    user_id: str = DEFAULT_USER_ID,
) -> None:
    """Insert or replace a position row."""
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, ticker) DO UPDATE SET
                quantity = excluded.quantity,
                avg_cost  = excluded.avg_cost,
                updated_at = excluded.updated_at
            """,
            (uuid.uuid4().hex, user_id, ticker.upper(), quantity, avg_cost, datetime.now(timezone.utc).isoformat()),
        )
        await db.commit()


async def delete_position(
    ticker: str, user_id: str = DEFAULT_USER_ID
) -> bool:
    """Delete a position (when quantity reaches 0)."""
    async with get_db() as db:
        cursor = await db.execute(
            "DELETE FROM positions WHERE user_id = ? AND ticker = ?",
            (user_id, ticker.upper()),
        )
        await db.commit()
        return cursor.rowcount > 0


# ---------------------------------------------------------------------------
# Trades
# ---------------------------------------------------------------------------

async def record_trade(
    ticker: str,
    side: str,
    quantity: float,
    price: float,
    user_id: str = DEFAULT_USER_ID,
) -> str:
    """Insert a trade record. Returns the trade ID."""
    trade_id = uuid.uuid4().hex
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                trade_id,
                user_id,
                ticker.upper(),
                side.lower(),
                quantity,
                price,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        await db.commit()
    return trade_id


async def get_trades(
    limit: int = 50, user_id: str = DEFAULT_USER_ID
) -> list[dict]:
    """Return recent trades, most recent first."""
    async with get_db() as db:
        cursor = await db.execute(
            """
            SELECT * FROM trades
            WHERE user_id = ?
            ORDER BY executed_at DESC
            LIMIT ?
            """,
            (user_id, limit),
        )
        rows = await cursor.fetchall()
        return [dict(row) for row in rows]


# ---------------------------------------------------------------------------
# Portfolio snapshots
# ---------------------------------------------------------------------------

async def record_snapshot(
    total_value: float, user_id: str = DEFAULT_USER_ID
) -> str:
    """Record a portfolio value snapshot. Returns the snapshot ID."""
    snapshot_id = uuid.uuid4().hex
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                snapshot_id,
                user_id,
                total_value,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        await db.commit()
    return snapshot_id


async def get_snapshots(
    limit: int = 100, user_id: str = DEFAULT_USER_ID
) -> list[dict]:
    """Return portfolio snapshots, oldest first (for charting)."""
    limit = min(limit, 1000)
    async with get_db() as db:
        cursor = await db.execute(
            """
            SELECT total_value, recorded_at
            FROM portfolio_snapshots
            WHERE user_id = ?
            ORDER BY recorded_at ASC
            LIMIT ?
            """,
            (user_id, limit),
        )
        rows = await cursor.fetchall()
        return [dict(row) for row in rows]


# ---------------------------------------------------------------------------
# Chat messages
# ---------------------------------------------------------------------------

async def save_chat_message(
    role: str,
    content: str,
    actions: str | None = None,
    user_id: str = DEFAULT_USER_ID,
) -> str:
    """Save a chat message (role = 'user' or 'assistant'). Returns the message ID."""
    msg_id = uuid.uuid4().hex
    async with get_db() as db:
        await db.execute(
            """
            INSERT INTO chat_messages (id, user_id, role, content, actions, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                msg_id,
                user_id,
                role,
                content,
                actions,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        await db.commit()
    return msg_id


async def get_chat_history(
    limit: int = 20, user_id: str = DEFAULT_USER_ID
) -> list[dict]:
    """Return recent chat messages, oldest first (for context)."""
    async with get_db() as db:
        cursor = await db.execute(
            """
            SELECT role, content, actions, created_at
            FROM chat_messages
            WHERE user_id = ?
            ORDER BY created_at ASC
            LIMIT ?
            """,
            (user_id, limit),
        )
        rows = await cursor.fetchall()
        return [dict(row) for row in rows]
