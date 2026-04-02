"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PortfolioSnapshot } from "@/lib/types";
import "./PnLChart.css";

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: { value?: number; recorded_at?: string; time?: string } }>;
  label?: string;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;

  const point = payload[0];
  const value = point.payload?.value ?? point.value;
  const time = point.payload?.recorded_at
    ? new Date(point.payload.recorded_at).toLocaleTimeString()
    : (point.payload?.time ?? "");

  return (
    <div className="pnl-tooltip">
      <span className="pnl-tooltip-value">
        {typeof value === "number"
          ? `${value.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
          : "--"}
      </span>
      <span className="pnl-tooltip-time">{time}</span>
    </div>
  );
}

export default function PnLChart() {
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const data = await api.getPortfolioHistory(100);
      setSnapshots(data.snapshots);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 30_000);
    return () => clearInterval(id);
  }, []);

  const chartData = snapshots.map((s) => ({
    time: new Date(s.recorded_at).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    value: s.total_value,
  }));

  if (loading) {
    return (
      <div className="pnl-card">
        <div className="pnl-title">Portfolio P&L</div>
        <div className="pnl-loading">Loading…</div>
      </div>
    );
  }

  return (
    <div className="pnl-card">
      <div className="pnl-title">Portfolio P&L</div>
      {chartData.length < 2 ? (
        <div className="pnl-empty">
          Chart will populate as portfolio value changes over time.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={chartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="time"
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#1e293b" }}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
              domain={["dataMin - 100", "dataMax + 100"]}
            />
            <Tooltip content={<CustomTooltip />} />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#209dd7"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: "#209dd7" }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
