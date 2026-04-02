"""Chat endpoint with LLM integration via LiteLLM / OpenRouter / Cerebras."""

from __future__ import annotations

import json
import logging
import os
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from . import db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"])

LLM_MOCK = os.environ.get("LLM_MOCK", "false").lower() in ("1", "true", "yes")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()

# dacdev.com compatible with OpenAI API format
# Base URL: https://dacdev.com/api/v1
LITELLM_CONFIG = {
    "model": os.environ.get("LLM_MODEL", "gpt-4o"),
    "api_key": OPENAI_API_KEY,
}


# ---------------------------------------------------------------------------
# Pydantic models for structured output
# ---------------------------------------------------------------------------

class TradeAction(BaseModel):
    ticker: str
    side: str  # "buy" or "sell"
    quantity: float


class WatchlistChange(BaseModel):
    ticker: str
    action: str  # "add" or "remove"


class LLMResponse(BaseModel):
    message: str
    trades: list[TradeAction] = []
    watchlist_changes: list[WatchlistChange] = []


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_price(ticker: str) -> float | None:
    """Current price for a ticker from the price cache."""
    from app import price_cache as _pc

    return _pc.get_price(ticker)


async def _build_portfolio_context(_request: Request) -> str:
    """Build a text summary of the user's portfolio for the LLM system prompt."""
    positions_rows = await db.get_positions()
    cash = await db.get_cash_balance()

    lines = [f"Cash balance: ${cash:,.2f}"]

    positions_text: list[str] = []
    total_value = cash
    for row in positions_rows:
        ticker = row["ticker"]
        qty = row["quantity"]
        avg = row["avg_cost"]
        price = _get_price(ticker) or avg
        mv = qty * price
        pnl = mv - qty * avg
        pnl_pct = (pnl / (qty * avg) * 100) if qty * avg else 0
        positions_text.append(
            f"  {ticker}: {qty} shares @ avg ${avg:.2f}, "
            f"current ${price:.2f}, market value ${mv:.2f}, "
            f"P&L ${pnl:+.2f} ({pnl_pct:+.2f}%)"
        )
        total_value += mv

    if positions_text:
        lines.append("Positions:")
        lines.extend(positions_text)
    else:
        lines.append("Positions: none")

    lines.append(f"Total portfolio value: ${total_value:,.2f}")

    # Add watchlist context
    watchlist_rows = await db.get_watchlist()
    if watchlist_rows:
        lines.append(f"\nWatched tickers: {', '.join(watchlist_rows)}")
        price_lines = []
        for t in watchlist_rows:
            p = _get_price(t)
            if p is not None:
                price_lines.append(f"  {t}: ${p:.2f}")
        if price_lines:
            lines.append("Live prices:")
            lines.extend(price_lines)

    return "\n".join(lines)


async def _call_llm(
    user_message: str,
    portfolio_context: str,
    chat_history: list[dict],
) -> dict[str, Any]:
    """Call the LLM via LiteLLM and return the parsed structured response."""

    system_prompt = f"""You are FinAlly, an AI trading assistant embedded in a trading workstation.

You have access to the user's live portfolio data:
{portfolio_context}

Guidelines:
- Analyze portfolio composition, risk concentration, and P&L when asked
- Suggest trades with clear reasoning when appropriate
- Execute trades when the user asks or agrees — always confirm what you did
- Manage the watchlist proactively if asked
- Be concise and data-driven
- Respond ONLY with valid JSON matching this schema:
{{
  "message": "Your conversational response to the user (string, required)",
  "trades": [{{"ticker": "AAPL", "side": "buy", "quantity": 10}}],
  "watchlist_changes": [{{"ticker": "PYPL", "action": "add"}}]
}}
- trades and watchlist_changes are optional; include them only if the user explicitly requests actions
- Always respond with valid JSON — no markdown code fences, no preamble, no explanation
"""

    messages = [{"role": "system", "content": system_prompt}]

    # Add chat history (last N turns)
    for entry in chat_history[-20:]:
        role = entry["role"]
        content = entry["content"]
        messages.append({"role": role, "content": content})

    messages.append({"role": "user", "content": user_message})

    try:
        # Lazy import so litellm is only loaded when needed
        from litellm import completion

        response = completion(
            model=LITELLM_CONFIG["model"],
            messages=messages,
            api_base="https://dacdev.com/api/v1",
            response_format=LLMResponse,
        )
        raw = response.choices[0].message.content
        logger.debug("LLM raw response: %s", raw)
        data = json.loads(raw)
        return LLMResponse.model_validate(data).model_dump()
    except Exception as exc:
        logger.exception("LLM call failed: %s", exc)
        raise HTTPException(status_code=502, detail=f"LLM call failed: {exc}") from exc


async def _execute_trade(
    ticker: str, side: str, quantity: float, request: Request
) -> dict[str, Any]:
    """Execute a single trade using the same logic as the portfolio endpoint.

    Returns {"ok": bool, "detail": str}
    """
    # Replicate trade validation from portfolio.py
    price = _get_price(ticker)
    if price is None:
        return {"ok": False, "detail": f"No price data for '{ticker}'"}

    notional = round(price * quantity, 2)

    # Refresh state
    rows = await db.get_positions()
    positions: dict[str, dict[str, float]] = {}
    for row in rows:
        positions[row["ticker"]] = {"quantity": row["quantity"], "avg_cost": row["avg_cost"]}
    cash_balance = await db.get_cash_balance()

    if side == "buy":
        if cash_balance < notional:
            return {
                "ok": False,
                "detail": f"Insufficient cash. Need ${notional:.2f}, have ${cash_balance:.2f}",
            }
        existing = positions.get(ticker)
        if existing:
            new_qty = existing["quantity"] + quantity
            new_avg = (existing["quantity"] * existing["avg_cost"] + quantity * price) / new_qty
        else:
            new_qty = quantity
            new_avg = price
        await db.upsert_position(ticker, new_qty, new_avg)
        new_cash = await db.update_cash_balance(-notional)
        request.app.state.cash_balance = new_cash
        request.app.state.positions = positions | {ticker: {"quantity": new_qty, "avg_cost": new_avg}}
    else:  # sell
        existing = positions.get(ticker)
        if not existing or existing["quantity"] < quantity:
            held = existing["quantity"] if existing else 0
            return {
                "ok": False,
                "detail": f"Insufficient shares. Trying to sell {quantity}, have {held}",
            }
        new_qty = existing["quantity"] - quantity
        if new_qty <= 0:
            await db.delete_position(ticker)
            positions.pop(ticker, None)
        else:
            await db.upsert_position(ticker, new_qty, existing["avg_cost"])
            positions[ticker] = {"quantity": new_qty, "avg_cost": existing["avg_cost"]}
        new_cash = await db.update_cash_balance(notional)
        request.app.state.cash_balance = new_cash
        request.app.state.positions = positions

    await db.record_trade(ticker, side, quantity, price)

    # Record snapshot
    from app import price_cache as _pc

    live_total = new_cash + sum(
        pos["quantity"] * (_pc.get_price(t) or 0)
        for t, pos in request.app.state.positions.items()
    )
    await db.record_snapshot(live_total)

    return {
        "ok": True,
        "detail": f"{side.upper()} executed: {quantity} {ticker} @ ${price:.2f}",
    }


async def _apply_watchlist_change(
    ticker: str, action: str, request: Request
) -> dict[str, Any]:
    """Apply a watchlist change."""
    user_id = "default"
    source = request.app.state.market_data_source

    if action == "add":
        inserted = await db.add_to_watchlist(ticker, user_id)
        if inserted:
            await source.add_ticker(ticker)
        return {"ok": True, "detail": f"Added {ticker} to watchlist"}
    elif action == "remove":
        removed = await db.remove_from_watchlist(ticker, user_id)
        if removed:
            await source.remove_ticker(ticker)
        return {"ok": True, "detail": f"Removed {ticker} from watchlist"}
    else:
        return {"ok": False, "detail": f"Unknown watchlist action: '{action}'"}


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------

class ChatRequest(BaseModel):
    message: str


@router.post("", response_model=dict[str, Any])
async def chat(request: Request, body: ChatRequest) -> dict[str, Any]:
    """Send a message to the AI assistant.

    Returns the assistant's message plus a summary of any executed actions.
    """
    user_message = body.message.strip()
    if not user_message:
        raise HTTPException(status_code=400, detail="message cannot be empty")

    user_id = "default"

    # Save user message first
    await db.save_chat_message("user", user_message, user_id=user_id)

    # Build portfolio context
    portfolio_context = await _build_portfolio_context(request)

    # Load chat history for LLM context
    history = await db.get_chat_history(limit=20)

    # Mock mode for testing / no API key
    if LLM_MOCK:
        assistant_payload = {
            "message": (
                "This is a mock response (LLM_MOCK=true). "
                "Real AI responses require OPENAI_API_KEY."
            ),
            "trades": [],
            "watchlist_changes": [],
        }
    else:
        if not OPENAI_API_KEY:
            raise HTTPException(
                status_code=503,
                detail="OPENAI_API_KEY not set. Set it in .env or set LLM_MOCK=true.",
            )
        assistant_payload = await _call_llm(user_message, portfolio_context, history)

    # Auto-execute trades
    executed_trades: list[dict[str, Any]] = []
    for trade in assistant_payload.get("trades", []):
        result = await _execute_trade(
            ticker=trade.ticker.upper(),
            side=trade.side.lower(),
            quantity=float(trade.quantity),
            request=request,
        )
        executed_trades.append(
            {
                "ticker": trade.ticker.upper(),
                "side": trade.side,
                "quantity": trade.quantity,
                **result,
            }
        )

    # Auto-apply watchlist changes
    applied_changes: list[dict[str, Any]] = []
    for change in assistant_payload.get("watchlist_changes", []):
        result = await _apply_watchlist_change(
            ticker=change.ticker.upper(),
            action=change.action.lower(),
            request=request,
        )
        applied_changes.append(
            {
                "ticker": change.ticker.upper(),
                "action": change.action,
                **result,
            }
        )

    # Build actions JSON for storage
    actions_json = json.dumps(
        {"trades": executed_trades, "watchlist_changes": applied_changes},
        ensure_ascii=False,
    )

    # Save assistant message
    await db.save_chat_message(
        "assistant",
        assistant_payload["message"],
        actions=actions_json,
        user_id=user_id,
    )

    return {
        "message": assistant_payload["message"],
        "trades": executed_trades,
        "watchlist_changes": applied_changes,
    }
