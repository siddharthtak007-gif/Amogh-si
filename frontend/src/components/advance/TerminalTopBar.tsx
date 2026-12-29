"use client";

import { useEffect, useRef } from "react";
import type { BreadthSummary } from "@/types/advance";

interface Props {
  breadth: BreadthSummary | null;
  source: "live_engine" | "fallback";
  gapRatePct: number;
  lastUpdated: number;
  paused: boolean;
  loading: boolean;
  searchQuery: string;
  matchCount: number;
  onSearchChange: (val: string) => void;
  onTogglePause: () => void;
  onRefresh: () => void;
  onOpenAnalyst: () => void;
  activeView?: "terminal" | "copilot";
  onChangeView?: (view: "terminal" | "copilot") => void;
  onExit: () => void;
}

export default function TerminalTopBar({
  breadth,
  source,
  gapRatePct,
  lastUpdated,
  paused,
  loading,
  searchQuery,
  matchCount,
  onSearchChange,
  onTogglePause,
  onRefresh,
  onOpenAnalyst,
  activeView = "terminal",
  onChangeView,
  onExit,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const total = breadth?.total_scanned ?? 212;
  const bull = breadth?.bullish_count ?? 42;
  const bear = breadth?.bearish_count ?? 170;
  const isLive = source === "live_engine";
  const timeStr = lastUpdated
    ? new Date(lastUpdated * 1000).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
    : "--:--:--";

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.10] bg-[#03050A]/92 px-3 py-2 font-sans text-[11px] text-white backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Terminal Brand + Search 212 stocks */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-2 pr-1">
            <span
              className={`h-2 w-2 rounded-full ${
                isLive
                  ? paused
                    ? "bg-[#FAD4C5]"
                    : "animate-pulse bg-[#4ADE80] shadow-[0_0_8px_#4ADE80]"
                  : "bg-[#F26444]"
              }`}
            />
            <span translate="no" className="text-[16px] font-bold leading-none tracking-[-0.025em] text-white">
              AM<span className="text-[#3B82F6]">OGH</span>
            </span>
          </div>

          <div className="relative flex w-full max-w-[270px] items-center">
            <svg
              viewBox="0 0 20 20"
              className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-500"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="9" cy="9" r="5.5" />
              <path d="M13.5 13.5L17 17" strokeLinecap="round" />
            </svg>
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`Search ${total} stocks`}
              aria-label={`Search ${total} stocks`}
              className="h-7 w-full rounded-full border border-[rgba(255,225,210,0.10)] bg-[#141110] pl-7 pr-12 text-[11px] text-white outline-none placeholder:text-[#8C8581] focus:border-[#F26444]/60"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-1.5 rounded-full bg-[#241c19] px-1.5 py-0.5 text-[9px] text-[#FAD4C5] hover:text-white"
                title="Clear filter"
              >
                {matchCount} ×
              </button>
            ) : (
              <span className="pointer-events-none absolute right-2 rounded-full border border-[rgba(255,225,210,0.10)] px-1.5 text-[9px] text-[#8C8581]">
                /
              </span>
            )}
          </div>

          {/* Compact Status Pills */}
          <div className="hidden items-center gap-1.5 md:flex">
            <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-[rgba(255,225,210,0.10)] bg-[#141110] px-2.5 text-[10px] font-semibold tracking-[0.08em] text-[#d5ceca]">
              <span className={`h-1.5 w-1.5 rounded-full ${isLive ? "bg-[#4ADE80]" : "bg-[#F26444]"}`} />
              F&amp;O DATA
            </span>
            <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-[rgba(255,225,210,0.10)] bg-[#141110] px-2.5 text-[10px] font-semibold tracking-[0.08em] text-[#d5ceca] tabular-nums">
              GAP RATE
              <span className="text-[#FAD4C5]">{gapRatePct.toFixed(2)}%</span>
            </span>
          </div>
        </div>

        {/* Center: Paired BULLISH / BEARISH Counters */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex h-7 items-center gap-2 rounded-[2px] border border-emerald-500/35 bg-emerald-500/[0.08] px-2.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(34,197,94,0.8)]" />
            <span className="text-[10px] font-semibold tracking-[0.12em] text-emerald-300">
              BULLISH
            </span>
            <span className="text-[13px] font-bold leading-none tabular-nums text-emerald-400">
              {bull}
            </span>
          </div>

          <div className="inline-flex h-7 items-center gap-2 rounded-[2px] border border-rose-500/35 bg-rose-500/[0.08] px-2.5">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400 shadow-[0_0_6px_rgba(244,63,94,0.8)]" />
            <span className="text-[10px] font-semibold tracking-[0.12em] text-rose-300">
              BEARISH
            </span>
            <span className="text-[13px] font-bold leading-none tabular-nums text-rose-400">
              {bear}
            </span>
          </div>
        </div>

        {/* Right: Minimal Terminal Actions */}
        <div className="flex items-center gap-1.5">
          <span className="hidden text-[10px] tabular-nums text-slate-500 xl:inline">
            {timeStr} IST
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="h-7 rounded-[2px] border border-[#1d2734] bg-[#0b1017] px-2 text-[10px] font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-40"
            title="Sync market breadth snapshot"
          >
            {loading ? "SYNC" : "↻"}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className={`h-7 rounded-[2px] border px-2 text-[10px] font-semibold tracking-[0.06em] transition ${
              paused
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-[#1d2734] bg-[#0b1017] text-slate-300 hover:border-slate-500 hover:text-white"
            }`}
          >
            {paused ? "PLAY" : "LIVE"}
          </button>
          <button
            type="button"
            onClick={onOpenAnalyst}
            className="cta-blue h-7 px-3 text-[10px] tracking-[0.06em]"
            title="Open NSE MCP 5Y AI Analyst"
          >
            AI 5Y
          </button>
          {onChangeView && (
            <button
              type="button"
              onClick={() => onChangeView(activeView === "copilot" ? "terminal" : "copilot")}
              aria-pressed={activeView === "copilot"}
              className={`h-7 rounded-full border px-3 text-[10px] font-semibold tracking-[0.06em] transition ${
                activeView === "copilot"
                  ? "border-[#3B82F6] bg-[#1D63FF] text-white shadow-[0_0_16px_rgba(37,99,235,0.45)]"
                  : "border-[#3B82F6]/35 bg-[#081024] text-[#93C5FD] hover:border-[#3B82F6]"
              }`}
            >
              Quant Co-Pilot
            </button>
          )}
          <button
            type="button"
            onClick={onExit}
            aria-pressed="true"
            className="h-7 rounded-full border border-[rgba(255,225,210,0.16)] bg-[#141110] px-3 text-[10px] font-semibold tracking-[0.08em] text-[#FFF5F0] transition hover:border-[#F26444]/50"
          >
            EXIT
          </button>
        </div>
      </div>
    </header>
  );
}
