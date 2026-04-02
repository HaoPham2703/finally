"use client";

import {
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { createChart, IChartApi, ISeriesApi, LineData, Time } from "lightweight-charts";
import type { PriceUpdate } from "@/lib/types";
import "./Chart.css";

interface ChartProps {
  ticker: string;
  priceUpdates: Map<string, PriceUpdate[]>;
  latestPrices: Record<string, PriceUpdate>;
  onTickerChange?: (ticker: string) => void;
}

export default function Chart({
  ticker,
  priceUpdates,
  latestPrices,
}: ChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const [localTicker, setLocalTicker] = useState(ticker);

  const latest = latestPrices[localTicker];

  const buildChart = useCallback(() => {
    if (!containerRef.current) return;

    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
      seriesRef.current = null;
    }

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: 280,
      layout: {
        background: { color: "#0f172a" },
        textColor: "#94a3b8",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      crosshair: {
        mode: 1,
        vertLine: { color: "#334155", labelBackgroundColor: "#0f172a" },
        horzLine: { color: "#334155", labelBackgroundColor: "#0f172a" },
      },
      timeScale: {
        borderColor: "#1e293b",
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: "#1e293b",
      },
    });

    const lineSeries = chart.addLineSeries({
      color: "#209dd7",
      lineWidth: 2,
      priceLineVisible: true,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,
    });

    chartRef.current = chart;
    seriesRef.current = lineSeries;

    // Resize observer
    const ro = new ResizeObserver((entries) => {
      if (entries[0] && chartRef.current) {
        chartRef.current.applyOptions({
          width: entries[0].contentRect.width,
        });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cleanup = buildChart();
    return () => {
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localTicker]);

  // Update series data when price updates change for the current ticker
  useEffect(() => {
    if (!seriesRef.current) return;
    const history = priceUpdates.get(localTicker);
    if (!history || history.length === 0) return;

    const lineData: LineData[] = history.map((u) => ({
      time: u.timestamp as Time,
      value: u.price,
    }));
    seriesRef.current.setData(lineData);
    chartRef.current?.timeScale().fitContent();
  }, [localTicker, priceUpdates]);

  // Append latest price update
  useEffect(() => {
    if (!seriesRef.current || !latest) return;
    seriesRef.current.update({
      time: latest.timestamp as Time,
      value: latest.price,
    });
  }, [latest]);

  // Sync ticker prop changes
  useEffect(() => {
    setLocalTicker(ticker);
  }, [ticker]);

  const direction = latest?.direction ?? "flat";
  const change = latest?.change ?? 0;
  const changePct = latest?.change_percent ?? 0;

  return (
    <div className="chart-card">
      <div className="chart-header">
        <div className="chart-ticker-info">
          <span className="chart-ticker">{localTicker}</span>
          <span className={`chart-price ${direction}`}>
            {latest ? `$${latest.price.toFixed(2)}` : "—"}
          </span>
          {latest && (
            <span className={`chart-change ${direction}`}>
              {change >= 0 ? "+" : ""}
              {change.toFixed(2)} ({changePct >= 0 ? "+" : ""}
              {changePct.toFixed(2)}%)
            </span>
          )}
        </div>
      </div>
      <div className="chart-container" ref={containerRef} />
      {!latest && (
        <div className="chart-empty">Waiting for price data…</div>
      )}
    </div>
  );
}
