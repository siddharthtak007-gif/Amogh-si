"use client";

import { useEffect, useRef, useState } from "react";
import { askNseMcpAnalyst } from "@/lib/advance/api";
import type { AnalystMessage, FlowStock } from "@/types/advance";

interface Props {
  open: boolean;
  onToggle: () => void;
  focusSymbol: string | null;
  availableStocks: FlowStock[];
  onClearFocusSymbol?: () => void;
}

const DEFAULT_PROMPTS = [
  "Summarize 5Y market breadth & institutional flow",
  "Analyze 5Y volume spike leaders today",
  "Where are the highest-conviction pullback setups?",
];

export default function AiAnalystDrawer({
  open,
  onToggle,
  focusSymbol,
  availableStocks,
}: Props) {
  const [selectedSymbol, setSelectedSymbol] = useState<string>(focusSymbol ?? "");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AnalystMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      ts: Math.floor(Date.now() / 1000),
      source: "local_5y_engine",
      content:
        "Welcome to the **NSE MCP 5-Year AI Analyst**. Pick any F&O symbol (or stay market-wide) to analyze 5-year historical CAGR, volume percentiles, delivery conviction, and seasonal win-rates without cluttering your main screen.",
      follow_ups: DEFAULT_PROMPTS,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusSymbol) {
      setSelectedSymbol(focusSymbol);
    }
  }, [focusSymbol]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, loading]);

  const sendQuery = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: AnalystMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
      symbol: selectedSymbol || null,
      ts: Math.floor(Date.now() / 1000),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const resp = await askNseMcpAnalyst(trimmed, selectedSymbol || null);
      const assistantMsg: AnalystMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: resp.answer,
        symbol: resp.symbol,
        source: resp.source,
        metrics: resp.metrics,
        follow_ups: resp.follow_ups,
        ts: resp.ts,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Compact Side Button (keeps main screen uncluttered) */}
      {!open && (
        <button
          type="button"
          onClick={onToggle}
          className="fixed right-0 top-1/2 z-40 flex -translate-y-1/2 items-center gap-2 rounded-l-2xl border border-r-0 border-[#3B82F6]/45 bg-[#080f22]/95 px-2.5 py-4 text-xs font-semibold text-[#93C5FD] shadow-[0_0_28px_rgba(37,99,235,0.28)] backdrop-blur-xl transition-colors hover:bg-[#0e1b38]"
          aria-label="Open NSE MCP AI Analyst Drawer"
          title="Open AI Analyst (5Y NSE MCP)"
        >
          <span className="h-2 w-2 rounded-full bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
          <span className="[writing-mode:vertical-rl] rotate-180 tracking-wider">
            AI Analyst · 5Y
          </span>
        </button>
      )}

      {/* Collapsible Slide-Over Drawer */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-[#3B82F6]/25 bg-[#050811]/96 shadow-[-20px_0_70px_rgba(3,5,10,0.85)] backdrop-blur-md transition-transform duration-300 ${
          open ? "translate-x-0" : "translate-x-full pointer-events-none"
        }`}
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between border-b border-white/[0.10] bg-[#0a1226]/90 px-4 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
              <h2 className="text-[15px] font-semibold leading-none text-white">
                NSE MCP AI Analyst
              </h2>
              <span className="rounded-full border border-[#3B82F6]/40 bg-[#1D63FF]/20 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                5Y Data
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
              Historical returns, volume spikes &amp; delivery analysis
            </p>
          </div>
          <button
            type="button"
            onClick={onToggle}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-300 transition hover:border-slate-500 hover:text-white"
            aria-label="Close AI Analyst Drawer"
          >
            Hide →
          </button>
        </div>

        {/* Context Selector */}
        <div className="flex items-center gap-2 border-b border-slate-800/80 bg-slate-950/70 px-4 py-2 font-mono text-xs">
          <label htmlFor="advance-mcp-symbol" className="text-[10px] uppercase tracking-wider text-slate-400">
            Context
          </label>
          <select
            id="advance-mcp-symbol"
            value={selectedSymbol}
            onChange={(e) => setSelectedSymbol(e.target.value)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500/60"
          >
            <option value="">Market-Wide (212 F&amp;O)</option>
            {availableStocks.map((s) => (
              <option key={s.symbol} value={s.symbol}>
                {s.symbol} ({s.pct_change >= 0 ? "+" : ""}
                {s.pct_change.toFixed(2)}%)
              </option>
            ))}
          </select>
          {selectedSymbol && (
            <button
              type="button"
              onClick={() => void sendQuery(`Run 5-year volume and historical analysis for ${selectedSymbol}`)}
              disabled={loading}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              Scan 5Y
            </button>
          )}
        </div>

        {/* Chat Messages */}
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl border p-3 font-mono text-xs leading-relaxed ${
                msg.role === "user"
                  ? "ml-8 border-cyan-500/35 bg-cyan-500/10 text-cyan-100"
                  : "mr-2 border-slate-800 bg-slate-950/90 text-slate-200"
              }`}
            >
              {msg.role === "assistant" && msg.source && (
                <div className="mb-1.5 flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-500">
                  <span>
                    {msg.source === "nse_mcp"
                      ? "Source: Live NSE MCP"
                      : msg.source === "local_5y_engine"
                        ? "Source: 5Y Local Analytics"
                        : "Source: Offline Fallback"}
                  </span>
                  {msg.symbol && <span className="text-cyan-400">{msg.symbol}</span>}
                </div>
              )}

              <FormattedMarkdown text={msg.content} />

              {msg.metrics && msg.metrics.length > 0 && (
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {msg.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1.5"
                    >
                      <p className="text-[9px] uppercase text-slate-500">{m.label}</p>
                      <p
                        className={`text-xs font-bold tabular-nums ${
                          m.tone === "bull"
                            ? "text-emerald-300"
                            : m.tone === "bear"
                              ? "text-rose-300"
                              : m.tone === "accent"
                                ? "text-cyan-300"
                                : m.tone === "warn"
                                  ? "text-amber-300"
                                  : "text-slate-100"
                        }`}
                      >
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {msg.follow_ups && msg.follow_ups.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {msg.follow_ups.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => void sendQuery(prompt)}
                      className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="mr-8 rounded-xl border border-slate-800 bg-slate-950/90 p-3 font-mono text-xs text-cyan-300">
              Querying NSE MCP 5-year historical dataset…
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuery(input);
          }}
          className="border-t border-slate-800 bg-[#0a1120] p-3"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                selectedSymbol
                  ? `Ask about ${selectedSymbol} 5Y volume or trend…`
                  : "Ask about 5Y history, volume spikes…"
              }
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-cyan-500/60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="cta-blue px-4 py-2 text-xs disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}

/** Lightweight safe renderer for **bold** and bullet lines (no dangerouslySetInnerHTML). */
function FormattedMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const isBullet = line.trim().startsWith("- ");
        const clean = isBullet ? line.trim().slice(2) : line;
        const segments = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={i} className={isBullet ? "pl-3 relative" : ""}>
            {isBullet && (
              <span className="absolute left-0 top-0 text-cyan-400">•</span>
            )}
            {segments.map((seg, j) => {
              if (seg.startsWith("**") && seg.endsWith("**")) {
                return (
                  <strong key={j} className="font-semibold text-white">
                    {seg.slice(2, -2)}
                  </strong>
                );
              }
              if (seg.startsWith("`") && seg.endsWith("`")) {
                return (
                  <code
                    key={j}
                    className="rounded bg-slate-800 px-1 py-0.5 text-[10px] text-cyan-300"
                  >
                    {seg.slice(1, -1)}
                  </code>
                );
              }
              return <span key={j}>{seg}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}
