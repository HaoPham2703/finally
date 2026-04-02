"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import "./TradeBar.css";

interface TradeBarProps {
  selectedTicker: string;
  onTradeSuccess?: () => void;
}

type TradeFeedback = { type: "success" | "error"; message: string } | null;

export default function TradeBar({ selectedTicker, onTradeSuccess }: TradeBarProps) {
  const [ticker, setTicker] = useState(selectedTicker);
  const [quantity, setQuantity] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<TradeFeedback>(null);

  // Keep ticker in sync with selected ticker from chart/watchlist
  // but only if the user hasn't manually typed something
  useState(() => {
    setTicker(selectedTicker);
  });

  async function handleTrade(side: "buy" | "sell") {
    const t = ticker.trim().toUpperCase();
    const qty = parseFloat(quantity);

    if (!t) {
      setFeedback({ type: "error", message: "Please enter a ticker symbol." });
      return;
    }
    if (isNaN(qty) || qty <= 0) {
      setFeedback({ type: "error", message: "Quantity must be a positive number." });
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      const res = await api.trade({ ticker: t, quantity: qty, side });
      if (res.success) {
        setFeedback({ type: "success", message: `${side.toUpperCase()} ${qty} ${t} — ${res.message}` });
        setQuantity("");
        onTradeSuccess?.();
      } else {
        setFeedback({ type: "error", message: res.message });
      }
    } catch (e) {
      setFeedback({
        type: "error",
        message: e instanceof Error ? e.message : "Trade failed",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="trade-bar-card">
      <div className="trade-bar-fields">
        <input
          className="trade-ticker"
          placeholder="TICKER"
          value={ticker}
          maxLength={10}
          onChange={(e) => setTicker(e.target.value.toUpperCase())}
        />
        <input
          className="trade-qty"
          type="number"
          placeholder="Qty"
          min="0"
          step="any"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleTrade("buy");
          }}
        />
        <button
          className="btn-buy"
          onClick={() => void handleTrade("buy")}
          disabled={loading}
        >
          BUY
        </button>
        <button
          className="btn-sell"
          onClick={() => void handleTrade("sell")}
          disabled={loading}
        >
          SELL
        </button>
      </div>
      {feedback && (
        <div className={`trade-feedback ${feedback.type}`}>
          {feedback.message}
        </div>
      )}
    </div>
  );
}
