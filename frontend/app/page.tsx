"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { PriceUpdate, PortfolioResponse } from "@/lib/types";
import Header from "@/components/Header";
import Watchlist from "@/components/Watchlist";
import Chart from "@/components/Chart";
import Heatmap from "@/components/Heatmap";
import PnLChart from "@/components/PnLChart";
import PositionsTable from "@/components/PositionsTable";
import TradeBar from "@/components/TradeBar";
import ChatPanel from "@/components/ChatPanel";
import "./globals.css";

type PriceMap = Record<string, PriceUpdate>;

export default function HomePage() {
  const [prices, setPrices] = useState<PriceMap>({});
  const [connected, setConnected] = useState(false);
  const [selectedTicker, setSelectedTicker] = useState("AAPL");
  const [chatOpen, setChatOpen] = useState(false);
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);

  // Counter to trigger portfolio re-fetch after trade/chat
  const [portfolioTrigger, setPortfolioTrigger] = useState(0);
  // Counter to trigger positions table refresh
  const [tradeTrigger, setTradeTrigger] = useState(0);

  // Historical price data accumulated from SSE
  const priceHistoryRef = useRef<Map<string, PriceUpdate[]>>(new Map());

  // Bootstrap: load watchlist + initial prices
  useEffect(() => {
    void api
      .getWatchlist()
      .then((res) => {
        if (res.tickers.length > 0 && !res.tickers.includes(selectedTicker)) {
          setSelectedTicker(res.tickers[0]);
        } else if (res.tickers.length > 0) {
          setSelectedTicker((prev) =>
            res.tickers.includes(prev) ? prev : res.tickers[0]
          );
        }
      })
      .catch(() => {});

    void api
      .getLatestPrices()
      .then((res) => {
        setPrices(res.prices);
        // Seed price history
        Object.values(res.prices).forEach((p: PriceUpdate) => {
          priceHistoryRef.current.set(p.ticker, [p]);
        });
      })
      .catch(() => {});

    void api
      .getPortfolio()
      .then(setPortfolio)
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // SSE connection
  useEffect(() => {
    let es: EventSource;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    function connect() {
      es = new EventSource(api.streamUrl);
      es.onopen = () => setConnected(true);
      es.onmessage = (event) => {
        const incoming = JSON.parse(event.data) as PriceMap;
        setPrices(incoming);
        // Accumulate into price history
        Object.values(incoming).forEach((p: PriceUpdate) => {
          const arr = priceHistoryRef.current.get(p.ticker) ?? [];
          arr.push(p);
          // Keep last 300 points
          if (arr.length > 300) arr.shift();
          priceHistoryRef.current.set(p.ticker, arr);
        });
      };
      es.onerror = () => {
        setConnected(false);
        es.close();
        reconnectTimer = setTimeout(connect, 3000);
      };
    }

    connect();
    return () => {
      clearTimeout(reconnectTimer);
      es?.close();
    };
  }, []);

  const handleSelectTicker = useCallback((ticker: string) => {
    setSelectedTicker(ticker);
  }, []);

  const handleChatRefresh = useCallback(() => {
    setPortfolioTrigger((n) => n + 1);
    void api.getPortfolio().then(setPortfolio).catch(() => {});
  }, []);

  const handleTradeSuccess = useCallback(() => {
    setTradeTrigger((n) => n + 1);
    setPortfolioTrigger((n) => n + 1);
    void api.getPortfolio().then(setPortfolio).catch(() => {});
  }, []);

  const totalValue = portfolio?.total_value ?? 0;

  return (
    <div className="app-shell">
      <Header
        connected={connected}
        chatOpen={chatOpen}
        onChatToggle={() => setChatOpen((o) => !o)}
        portfolioTrigger={portfolioTrigger}
      />

      <div className={`main-layout ${chatOpen ? "chat-open" : ""}`}>
        {/* Left: Watchlist */}
        <aside className="left-panel">
          <Watchlist
            prices={prices}
            selectedTicker={selectedTicker}
            onSelectTicker={handleSelectTicker}
            onRefresh={handleChatRefresh}
          />
        </aside>

        {/* Right: Stacked panels */}
        <main className="right-panel">
          {/* Chart area */}
          <section className="panel-row chart-row">
            <Chart
              ticker={selectedTicker}
              priceUpdates={priceHistoryRef.current}
              latestPrices={prices}
            />
          </section>

          {/* Trade bar */}
          <section className="panel-row">
            <TradeBar
              selectedTicker={selectedTicker}
              onTradeSuccess={handleTradeSuccess}
            />
          </section>

          {/* Heatmap */}
          <section className="panel-row heatmap-row">
            <Heatmap
              positions={portfolio?.positions ?? []}
              totalValue={totalValue}
              onSelectTicker={handleSelectTicker}
            />
          </section>

          {/* Bottom: Positions + P&L chart */}
          <section className="panel-row bottom-row">
            <div className="bottom-left">
              <PositionsTable
                onSelectTicker={handleSelectTicker}
                refreshTrigger={tradeTrigger}
              />
            </div>
            <div className="bottom-right">
              <PnLChart />
            </div>
          </section>
        </main>
      </div>

      {/* Chat sidebar */}
      <ChatPanel
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        onRefresh={handleChatRefresh}
      />
    </div>
  );
}
