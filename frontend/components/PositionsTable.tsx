"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Position } from "@/lib/types";
import "./PositionsTable.css";

interface PositionsTableProps {
  onSelectTicker?: (ticker: string) => void;
  refreshTrigger?: number;
}

function fmt(v: number, decimals = 2) {
  const sign = v >= 0 ? "+" : "";
  return `${sign}$${Math.abs(v).toFixed(decimals)}`;
}

export default function PositionsTable({
  onSelectTicker,
  refreshTrigger = 0,
}: PositionsTableProps) {
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const data = await api.getPortfolio();
      setPositions(data.positions);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [refreshTrigger]);

  if (loading) {
    return (
      <div className="positions-card">
        <div className="positions-title">Positions</div>
        <div className="positions-loading">Loading…</div>
      </div>
    );
  }

  if (!positions.length) {
    return (
      <div className="positions-card">
        <div className="positions-title">Positions</div>
        <div className="positions-empty">No positions yet — buy some shares!</div>
      </div>
    );
  }

  return (
    <div className="positions-card">
      <div className="positions-title">Positions</div>
      <div className="positions-table-wrap">
        <table className="positions-table">
          <thead>
            <tr>
              <th>Ticker</th>
              <th className="num">Qty</th>
              <th className="num">Avg Cost</th>
              <th className="num">Current</th>
              <th className="num">P&L</th>
              <th className="num">%</th>
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => {
              const pnlCls = p.unrealized_pnl > 0 ? "up" : p.unrealized_pnl < 0 ? "down" : "flat";
              return (
                <tr
                  key={p.ticker}
                  className="positions-row"
                  onClick={() => onSelectTicker?.(p.ticker)}
                >
                  <td className="ticker-cell">{p.ticker}</td>
                  <td className="num">{p.quantity.toFixed(4)}</td>
                  <td className="num">${p.avg_cost.toFixed(2)}</td>
                  <td className="num">${p.current_price.toFixed(2)}</td>
                  <td className={`num ${pnlCls}`}>{fmt(p.unrealized_pnl)}</td>
                  <td className={`num ${pnlCls}`}>
                    {p.unrealized_pnl_pct >= 0 ? "+" : ""}
                    {p.unrealized_pnl_pct.toFixed(2)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
