"use client";

import { useMemo } from "react";
import type { Position } from "@/lib/types";
import "./Heatmap.css";

interface HeatmapProps {
  positions: Position[];
  totalValue: number;
  onSelectTicker?: (ticker: string) => void;
}

interface HeatmapRect {
  ticker: string;
  value: number;
  weight: number;
  pnl: number;
  pnlPct: number;
}

function colorForPnl(pnl: number): string {
  if (pnl > 10) return "#166534";
  if (pnl > 3) return "#14532d";
  if (pnl > 0) return "#22c55e";
  if (pnl < -10) return "#7f1d1d";
  if (pnl < -3) return "#991b1b";
  if (pnl < 0) return "#ef4444";
  return "#334155";
}

function textColorForPnl(pnl: number): string {
  return pnl >= 0 ? "#86efac" : "#fca5a5";
}

function treemap(
  items: HeatmapRect[],
  width: number,
  height: number
): Array<{ x: number; y: number; w: number; h: number; item: HeatmapRect }> {
  if (!items.length) return [];
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (total === 0) return [];

  const sorted = [...items].sort((a, b) => b.weight - a.weight);
  const slices: Array<{ x: number; y: number; w: number; h: number; item: HeatmapRect }> = [];

  let x = 0,
    y = 0,
    remainingW = width,
    remainingH = height,
    remainingTotal = total;

  let horizontal = remainingW >= remainingH;

  while (sorted.length > 0) {
    const item = sorted.shift()!;
    const fraction = item.weight / remainingTotal;

    let sliceW: number, sliceH: number;
    if (horizontal) {
      sliceW = Math.max(1, remainingW * fraction);
      sliceH = remainingH;
    } else {
      sliceW = remainingW;
      sliceH = Math.max(1, remainingH * fraction);
    }

    slices.push({ x, y, w: sliceW, h: sliceH, item });

    if (horizontal) {
      x += sliceW;
      remainingW -= sliceW;
    } else {
      y += sliceH;
      remainingH -= sliceH;
    }
    remainingTotal -= item.weight;
    horizontal = remainingW >= remainingH;
  }

  return slices;
}

export default function Heatmap({
  positions,
  totalValue,
  onSelectTicker,
}: HeatmapProps) {
  const rects = useMemo(() => {
    const items: HeatmapRect[] = positions.map((p) => ({
      ticker: p.ticker,
      value: p.quantity * p.current_price,
      weight: (p.quantity * p.current_price) / totalValue,
      pnl: p.unrealized_pnl,
      pnlPct: p.unrealized_pnl_pct,
    }));
    // Use fixed dimensions; treemap() handles proportional layout
    return treemap(items, 600, 200);
  }, [positions, totalValue]);

  if (!positions.length) {
    return (
      <div className="heatmap-card">
        <div className="heatmap-title">Portfolio Heatmap</div>
        <div className="heatmap-empty">No positions yet</div>
      </div>
    );
  }

  return (
    <div className="heatmap-card">
      <div className="heatmap-title">Portfolio Heatmap</div>
      <div className="heatmap-grid">
        {rects.map(({ x, y, w, h, item }) => (
          <div
            key={item.ticker}
            className="heatmap-cell"
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: w,
              height: h,
              background: colorForPnl(item.pnlPct),
              cursor: "pointer",
            }}
            onClick={() => onSelectTicker?.(item.ticker)}
            title={`${item.ticker}\nValue: $${item.value.toFixed(2)}\nP&L: $${item.pnl.toFixed(2)} (${item.pnlPct >= 0 ? "+" : ""}${item.pnlPct.toFixed(2)}%)\nWeight: ${(item.weight * 100).toFixed(1)}%`}
          >
            <span className="heatmap-ticker">{item.ticker}</span>
            <span className="heatmap-pct" style={{ color: textColorForPnl(item.pnlPct) }}>
              {item.pnlPct >= 0 ? "+" : ""}
              {item.pnlPct.toFixed(1)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
