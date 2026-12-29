"use client";

import type { BreadthSummary } from "@/types/advance";

interface Props {
  breadth: BreadthSummary | null;
  source: "live_engine" | "fallback";
  lastUpdated: number;
  paused: boolean;
  loading: boolean;
  onTogglePause: () => void;
  onRefresh: () => void;
  onExit: () => void;
}

export default function MarketBreadthBar({
  breadth,
  source,
  lastUpdated,
  paused,
  loading,
  onTogglePause,
  onRefresh,
  onExit,
}: Props) {
  const total = breadth?.total_scanned ?? 212;
  const bull = breadth?.bullish_count ?? 0;
  const bear = breadth?.bearish_count ?? 0;
  const neutral = breadth?.neutral_count ?? 0;
  const bullPct = total > 0 ? (bull / total) * 100 : 50;
  const bearPct = total > 0 ? (bear / total) * 100 : 50;
  const neutralPct = Math.max(0, 100 - bullPct - bearPct);
  const netFlow = breadth?.net_flow_cr ?? 0;
  const isLive = source === "live_engine";

  const timeLabel = lastUpdated
    ? new Date(lastUpdated * 1000).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b14]/95 px-4 py-3 backdrop-blur-xl md:px-6">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-4">
        {/* Brand + Universe Badge */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-gradient-to-br from-cyan-500/20 via-emerald-500/15 to-transparent text-cyan-300">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 17l5-5 4 4 7-8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16 8h4v4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 translate="no" className="font-display text-lg font-semibold tracking-tight text-white">
                AM<span className="text-cyan-400">OGH</span>{" "}
                <span className="text-sm font-medium text-slate-400">Advance</span>
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  isLive
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                    : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isLive
                      ? paused
                        ? "bg-amber-400"
                        : "animate-pulse bg-emerald-400"
                      : "bg-amber-400"
                  }`}
                />
                {isLive ? (paused ? "Paused" : "Live Scan") : "Demo Fallback"}
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-400">
              Institutional Flow · Order Blocks · {timeLabel}
            </p>
          </div>
        </div>

        {/* Center Live Breadth Split Bar */}
        <div className="flex min-w-[290px] flex-1 flex-col gap-1.5 md:max-w-[660px]">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2.5 py-0.5 font-semibold text-white">
              {total} F&amp;O
              <span className="ml-1.5 text-[10px] font-normal uppercase tracking-wider text-slate-400">
                Scanned
              </span>
            </span>

            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
                {bull} Bullish
                <span className="text-[10px] font-normal text-emerald-300/80">
                  ({bullPct.toFixed(0)}%)
                </span>
              </span>

              <span className="text-slate-600">|</span>

              <span className="flex items-center gap-1.5 font-semibold text-rose-400">
                <span className="h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.75)]" />
                {bear} Bearish
                <span className="text-[10px] font-normal text-rose-300/80">
                  ({bearPct.toFixed(0)}%)
                </span>
              </span>

              <span className="hidden text-[10px] text-slate-500 sm:inline">
                {neutral} Flat
              </span>
            </div>
          </div>

          <div className="relative flex h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-slate-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-400 transition-all duration-500"
              style={{ width: `${bullPct}%` }}
            />
            <div
              className="h-full bg-slate-700/70 transition-all duration-500"
              style={{ width: `${neutralPct}%` }}
            />
            <div
              className="h-full bg-gradient-to-r from-rose-400 via-rose-500 to-rose-600 transition-all duration-500"
              style={{ width: `${bearPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span>
              Inflow{" "}
              <b className="text-emerald-300">
                ₹{(breadth?.bull_flow_cr ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr
              </b>
            </span>
            <span>
              A/D Ratio{" "}
              <b className="text-slate-100">{(breadth?.ad_ratio ?? 0).toFixed(2)}</b>
              <span className="mx-2 text-slate-700">·</span>
              Net{" "}
              <b className={netFlow >= 0 ? "text-emerald-400" : "text-rose-400"}>
                {netFlow >= 0 ? "+" : ""}₹
                {netFlow.toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr
              </b>
            </span>
            <span>
              Outflow{" "}
              <b className="text-rose-300">
                ₹{(breadth?.bear_flow_cr ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr
              </b>
            </span>
          </div>
        </div>

        {/* Right Controls + Top-Right Advance Mode Toggle */}
        <div className="flex items-center gap-2 font-mono text-xs">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-50"
            title="Refresh breadth & flow"
          >
            {loading ? "Syncing…" : "↻ Sync"}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            {paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={onExit}
            aria-pressed="true"
            className="inline-flex items-center gap-2 rounded-full border border-cyan-400/50 bg-cyan-500/15 px-3.5 py-1.5 font-semibold text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.18)] transition hover:bg-cyan-500/25"
          >
            <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
            Advance Mode: ON
          </button>
        </div>
      </div>
    </header>
  );
}
