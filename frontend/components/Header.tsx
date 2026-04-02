"use client";

import { useEffect, useState } from "react";
import type { PortfolioResponse } from "@/lib/types";
import "./Header.css";

interface HeaderProps {
  connected: boolean;
  chatOpen: boolean;
  onChatToggle: () => void;
  portfolioTrigger?: number;
}

export default function Header({
  connected,
  chatOpen,
  onChatToggle,
  portfolioTrigger = 0,
}: HeaderProps) {
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);

  useEffect(() => {
    import("@/lib/api").then(({ api }) => {
      void api.getPortfolio().then(setPortfolio).catch(() => {});
    });
  }, [portfolioTrigger]);

  const total = portfolio?.total_value ?? 0;
  const cash = portfolio?.cash_balance ?? 0;

  return (
    <header className="header-bar">
      <div className="header-logo">
        <span className="logo-fin">Fin</span>
        <span className="logo-ally">Ally</span>
      </div>

      <div className="header-stats">
        <div className="header-stat">
          <span className="stat-label">Portfolio</span>
          <span className="stat-value">${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
        </div>
        <div className="header-stat">
          <span className="stat-label">Cash</span>
          <span className="stat-value cash">${cash.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
        </div>
      </div>

      <div className="header-actions">
        <div className={`conn-dot ${connected ? "conn-green" : "conn-red"}`} title={connected ? "Live data connected" : "Disconnected"} />
        <button
          className={`chat-toggle-btn ${chatOpen ? "chat-active" : ""}`}
          onClick={onChatToggle}
          aria-label="Toggle AI chat"
        >
          AI Chat
        </button>
      </div>
    </header>
  );
}
