"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { PriceUpdate } from "@/lib/types";
import "./Watchlist.css";

interface WatchlistProps {
  prices: Record<string, PriceUpdate>;
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  onRefresh?: () => void;
}

interface SparklinePoint {
  price: number;
}

function Sparkline({ points }: { points: SparklinePoint[] }) {
  if (points.length < 2) return <div className="sparkline-placeholder" />;

  const w = 80;
  const h = 28;
  const min = Math.min(...points.map((p) => p.price));
  const max = Math.max(...points.map((p) => p.price));
  const range = max - min || 1;

  const xs = points.map((_, i) => (i / (points.length - 1)) * w);
  const ys = points.map((p) => h - ((p.price - min) / range) * h);

  const d = xs
    .map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${ys[i].toFixed(1)}`)
    .join(" ");

  const isUp = points[points.length - 1].price >= points[0].price;
  const color = isUp ? "#22c55e" : "#ef4444";

  return (
    <svg
      className="sparkline-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={d} stroke={color} strokeWidth="1.5" fill="none" />
    </svg>
  );
}

function TickerCard({
  price,
  selected,
  onSelect,
  sparklineRef,
}: {
  price: PriceUpdate;
  selected: boolean;
  onSelect: () => void;
  sparklineRef: React.MutableRefObject<Map<string, SparklinePoint[]>>;
}) {
  const [flashClass, setFlashClass] = useState("");
  const prevPriceRef = useRef(price.price);

  useEffect(() => {
    if (price.price !== prevPriceRef.current) {
      const dir = price.price > prevPriceRef.current ? "flash-up" : "flash-down";
      prevPriceRef.current = price.price;
      setFlashClass(dir);
      const id = setTimeout(() => setFlashClass(""), 500);
      return () => clearTimeout(id);
    }
  }, [price.price]);

  // Accumulate sparkline data
  useEffect(() => {
    const arr = sparklineRef.current.get(price.ticker) ?? [];
    arr.push({ price: price.price });
    // Keep last 60 points
    if (arr.length > 60) arr.shift();
    sparklineRef.current.set(price.ticker, arr);
  }, [price, sparklineRef]);

  const points = sparklineRef.current.get(price.ticker) ?? [];
  const direction = price.direction;
  const changePct = price.change_percent;
  const sign = changePct >= 0 ? "+" : "";

  return (
    <div
      className={`ticker-card ${selected ? "ticker-selected" : ""} ${flashClass}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") onSelect(); }}
    >
      <div className="ticker-top">
        <span className="ticker-symbol">{price.ticker}</span>
        <span className={`ticker-pct ${direction}`}>
          {sign}{changePct.toFixed(2)}%
        </span>
      </div>
      <div className="ticker-bottom">
        <span className={`ticker-price ${direction}`}>
          ${price.price.toFixed(2)}
        </span>
        <Sparkline points={points} />
      </div>
    </div>
  );
}

export default function Watchlist({
  prices,
  selectedTicker,
  onSelectTicker,
  onRefresh,
}: WatchlistProps) {
  const [tickers, setTickers] = useState<string[]>([]);
  const [addInput, setAddInput] = useState("");
  const [loading, setLoading] = useState(true);
  const sparklineRef = useRef<Map<string, SparklinePoint[]>>(new Map());

  useEffect(() => {
    void api
      .getWatchlist()
      .then((res) => {
        setTickers(res.tickers);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function addTicker() {
    const t = addInput.trim().toUpperCase();
    if (!t) return;
    try {
      const res = await api.addTicker(t);
      setTickers(res.tickers);
      setAddInput("");
      onRefresh?.();
    } catch {
      // silent
    }
  }

  async function removeTicker(ticker: string) {
    try {
      const res = await api.removeTicker(ticker);
      setTickers(res.tickers);
      onRefresh?.();
    } catch {
      // silent
    }
  }

  if (loading) {
    return (
      <div className="watchlist-panel">
        <div className="watchlist-title">Watchlist</div>
        <div className="watchlist-loading">Loading…</div>
      </div>
    );
  }

  return (
    <div className="watchlist-panel">
      <div className="watchlist-title">Watchlist</div>

      <div className="watchlist-add">
        <input
          className="watchlist-add-input"
          placeholder="Add ticker…"
          value={addInput}
          onChange={(e) => setAddInput(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") void addTicker(); }}
          maxLength={10}
        />
        <button className="watchlist-add-btn" onClick={() => void addTicker()}>+</button>
      </div>

      <div className="ticker-grid">
        {tickers.map((ticker) => {
          const price = prices[ticker];
          return (
            <div key={ticker} className="ticker-card-wrap">
              {price ? (
                <TickerCard
                  price={price}
                  selected={selectedTicker === ticker}
                  onSelect={() => onSelectTicker(ticker)}
                  sparklineRef={sparklineRef}
                />
              ) : (
                <div
                  className="ticker-card ticker-card-empty"
                  onClick={() => onSelectTicker(ticker)}
                >
                  <div className="ticker-top">
                    <span className="ticker-symbol">{ticker}</span>
                  </div>
                  <div className="ticker-bottom">
                    <span className="ticker-price flat">—</span>
                  </div>
                </div>
              )}
              <button
                className="ticker-remove"
                onClick={(e) => {
                  e.stopPropagation();
                  void removeTicker(ticker);
                }}
                title={`Remove ${ticker}`}
              >
                ×
              </button>
            </div>
          );
        })}

        {tickers.length === 0 && (
          <div className="watchlist-empty">No tickers in watchlist</div>
        )}
      </div>
    </div>
  );
}
