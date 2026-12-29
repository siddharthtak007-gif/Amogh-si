"use client";

import { useMemo, useState } from "react";
import type { FlowStock } from "@/types/advance";

interface Props {
  topBullish: FlowStock[];
  topBearish: FlowStock[];
  selectedSymbol: string | null;
  onSelectStock: (stock: FlowStock) => void;
}

export default function StockSplitPanels({
  topBullish,
  topBearish,
  selectedSymbol,
  onSelectStock,
}: Props) {
  const [query, setQuery] = useState("");
  const [topThreeOnly, setTopThreeOnly] = useState(false);

  const filterList = useMemo(() => {
    const q = query.trim().toUpperCase();
    return (list: FlowStock[]) =>
      list.filter((s) => {
        if (topThreeOnly && !s.is_top_setup) return false;
        if (!q) return true;
        return (
          s.symbol.includes(q) ||
          s.name.toUpperCase().includes(q) ||
          s.sector.toUpperCase().includes(q)
        );
      });
  }, [query, topThreeOnly]);

  const bullRows = filterList(topBullish);
  const bearRows = filterList(topBearish);

  return (
    <section className="space-y-3">
      {/* Compact filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#080d18]/90 px-4 py-2.5">
        <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
          <span className="font-semibold text-white">Top 20 Split View</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">
            Click any stock card for intraday Order-Block pullback zones
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter symbol or sector…"
            className="w-48 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-slate-100 outline-none placeholder:text-slate-500 focus:border-cyan-500/60"
          />
          <button
            type="button"
            onClick={() => setTopThreeOnly((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
              topThreeOnly
                ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                : "border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            {topThreeOnly ? "Showing Top 3" : "Top 3 Focus"}
          </button>
        </div>
      </div>

      {/* Side-by-Side Split Panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <FlowPanel
          title="Top 20 Bullish"
          subtitle="Institutional Buying & Demand Setups"
          side="BULLISH"
          stocks={bullRows}
          selectedSymbol={selectedSymbol}
          onSelectStock={onSelectStock}
        />
        <FlowPanel
          title="Top 20 Bearish"
          subtitle="Institutional Selling & Supply Setups"
          side="BEARISH"
          stocks={bearRows}
          selectedSymbol={selectedSymbol}
          onSelectStock={onSelectStock}
        />
      </div>
    </section>
  );
}

function FlowPanel({
  title,
  subtitle,
  side,
  stocks,
  selectedSymbol,
  onSelectStock,
}: {
  title: string;
  subtitle: string;
  side: "BULLISH" | "BEARISH";
  stocks: FlowStock[];
  selectedSymbol: string | null;
  onSelectStock: (stock: FlowStock) => void;
}) {
  const isBull = side === "BULLISH";
  const top3 = stocks.filter((s) => s.is_top_setup);
  const rest = stocks.filter((s) => !s.is_top_setup);

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border bg-[#080d18]/92 ${
        isBull
          ? "border-emerald-500/25 shadow-[0_0_40px_rgba(16,185,129,0.06)]"
          : "border-rose-500/25 shadow-[0_0_40px_rgba(244,63,94,0.06)]"
      }`}
    >
      <div
        className={`flex items-center justify-between border-b px-4 py-3 ${
          isBull
            ? "border-emerald-500/20 bg-gradient-to-r from-emerald-500/12 to-transparent"
            : "border-rose-500/20 bg-gradient-to-r from-rose-500/12 to-transparent"
        }`}
      >
        <div>
          <h3
            className={`font-display text-base font-semibold ${
              isBull ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {isBull ? "▲" : "▼"} {title}
          </h3>
          <p className="font-mono text-[11px] text-slate-400">{subtitle}</p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
            isBull
              ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
              : "border-rose-400/35 bg-rose-500/15 text-rose-200"
          }`}
        >
          {stocks.length} Setups
        </span>
      </div>

      <div className="space-y-3 p-3">
        {/* Highlighted Top 3 Setups */}
        {top3.length > 0 && (
          <div className="space-y-2">
            <p className="px-1 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
              Top 3 High-Conviction Setups
            </p>
            <div className="grid gap-2">
              {top3.map((stock) => (
                <StockCard
                  key={stock.symbol}
                  stock={stock}
                  highlighted
                  active={selectedSymbol === stock.symbol}
                  onClick={() => onSelectStock(stock)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Ranks 4 - 20 */}
        {rest.length > 0 && (
          <div className="space-y-2">
            {top3.length > 0 && (
              <p className="px-1 pt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
                Momentum Watchlist (#4 – #20)
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              {rest.map((stock) => (
                <StockCard
                  key={stock.symbol}
                  stock={stock}
                  highlighted={false}
                  active={selectedSymbol === stock.symbol}
                  onClick={() => onSelectStock(stock)}
                />
              ))}
            </div>
          </div>
        )}

        {stocks.length === 0 && (
          <div className="rounded-xl border border-slate-800/70 bg-slate-950/60 py-10 text-center font-mono text-xs text-slate-500">
            No matching F&amp;O stocks for current filter.
          </div>
        )}
      </div>
    </div>
  );
}

function StockCard({
  stock,
  highlighted,
  active,
  onClick,
}: {
  stock: FlowStock;
  highlighted: boolean;
  active: boolean;
  onClick: () => void;
}) {
  const isBull = stock.bias === "BULLISH";
  const pctPrefix = stock.pct_change >= 0 ? "+" : "";

  const baseClasses = highlighted
    ? isBull
      ? "border-emerald-400/50 bg-gradient-to-r from-emerald-500/15 via-emerald-500/6 to-slate-950/90 shadow-[0_0_24px_rgba(16,185,129,0.14)] hover:border-emerald-300"
      : "border-rose-400/50 bg-gradient-to-r from-rose-500/15 via-rose-500/6 to-slate-950/90 shadow-[0_0_24px_rgba(244,63,94,0.14)] hover:border-rose-300"
    : isBull
      ? "border-slate-800/90 bg-slate-950/70 hover:border-emerald-500/45 hover:bg-emerald-500/[0.06]"
      : "border-slate-800/90 bg-slate-950/70 hover:border-rose-500/45 hover:bg-rose-500/[0.06]";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full rounded-xl border p-3 text-left transition-all duration-150 ${baseClasses} ${
        active ? "ring-2 ring-cyan-400/70" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex h-5 items-center rounded px-1.5 font-mono text-[10px] font-bold ${
                highlighted
                  ? isBull
                    ? "bg-emerald-400 text-slate-950"
                    : "bg-rose-400 text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              #{stock.rank}
            </span>
            <span className="font-display text-sm font-semibold text-white group-hover:text-cyan-200">
              {stock.symbol}
            </span>
            {highlighted && (
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                  isBull
                    ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-200"
                    : "border-rose-400/40 bg-rose-400/15 text-rose-200"
                }`}
              >
                Top Setup
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
            {stock.sector} · {stock.setup_label}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <span
            className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
              isBull
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/15 text-rose-300"
            }`}
          >
            {pctPrefix}
            {stock.pct_change.toFixed(2)}%
          </span>
          <p className="mt-1 font-mono text-[10px] tabular-nums text-slate-400">
            ₹{stock.ltp.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
        <span>
          Flow{" "}
          <b className={isBull ? "text-emerald-300" : "text-rose-300"}>
            ₹{stock.flow_cr.toFixed(0)}Cr
          </b>
        </span>
        <span>
          Vol <b className="text-slate-200">{stock.volume_ratio.toFixed(1)}×</b>
        </span>
        <span
          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
            stock.ob_status === "AT OB"
              ? isBull
                ? "bg-emerald-500/20 text-emerald-200"
                : "bg-rose-500/20 text-rose-200"
              : "bg-slate-800/80 text-slate-400"
          }`}
        >
          {stock.ob_status}
        </span>
      </div>

      {highlighted && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900">
            <div
              className={`h-full rounded-full ${
                isBull ? "bg-emerald-400" : "bg-rose-400"
              }`}
              style={{ width: `${stock.conviction}%` }}
            />
          </div>
          <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-300">
            {stock.conviction}% Conv
          </span>
        </div>
      )}
    </button>
  );
}
