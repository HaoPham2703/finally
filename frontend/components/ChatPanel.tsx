"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";
import "./ChatPanel.css";

interface ChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onRefresh?: () => void;
}

export default function ChatPanel({ isOpen, onClose, onRefresh }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await api.sendChat(text);
      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: res.message,
        actions: {
          trades: res.trades,
          watchlist_changes: res.watchlist_changes,
        },
      };
      setMessages((prev) => [...prev, assistantMsg]);
      onRefresh?.();
    } catch (e) {
      const errMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content: `Error: ${e instanceof Error ? e.message : "Could not reach the assistant."}`,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`chat-panel ${isOpen ? "chat-open" : ""}`}>
      <div className="chat-header">
        <span className="chat-title">FinAlly AI</span>
        <button className="chat-close" onClick={onClose}>✕</button>
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-welcome">
            Ask me about your portfolio, get analysis, or execute trades — all
            through natural language.
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`chat-bubble-row ${msg.role}`}>
            <div className="chat-bubble">
              {msg.role === "assistant" && (
                <span className="chat-role-label">FinAlly</span>
              )}
              <p className="chat-text">{msg.content}</p>

              {msg.role === "assistant" && msg.actions && (
                <div className="chat-actions">
                  {msg.actions.trades && msg.actions.trades.length > 0 && (
                    <div className="chat-action-group">
                      <span className="chat-action-label">Trades executed:</span>
                      {msg.actions.trades.map((t, i) => (
                        <div
                          key={i}
                          className={`chat-trade-badge ${t.success !== false ? "trade-ok" : "trade-fail"}`}
                        >
                          {t.side.toUpperCase()} {t.quantity} {t.ticker}
                          {t.success === false && " ✕"}
                        </div>
                      ))}
                    </div>
                  )}
                  {msg.actions.watchlist_changes &&
                    msg.actions.watchlist_changes.length > 0 && (
                      <div className="chat-action-group">
                        <span className="chat-action-label">Watchlist:</span>
                        {msg.actions.watchlist_changes.map((w, i) => (
                          <div key={i} className="chat-trade-badge watchlist-badge">
                            {w.action === "add" ? "+" : "−"} {w.ticker}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="chat-bubble-row assistant">
            <div className="chat-bubble">
              <span className="chat-role-label">FinAlly</span>
              <p className="chat-thinking">Thinking…</p>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div className="chat-input-area">
        <textarea
          className="chat-textarea"
          placeholder="Ask FinAlly anything…"
          value={input}
          rows={2}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button
          className="chat-send"
          onClick={() => void send()}
          disabled={loading || !input.trim()}
        >
          Send
        </button>
      </div>
    </div>
  );
}
