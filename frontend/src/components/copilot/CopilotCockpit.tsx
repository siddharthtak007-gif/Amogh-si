"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import LiveChartComponent from "@/components/LiveChartComponent";
import {
  analyzeCopilotSetup,
  fetchCopilotPortfolio,
  fetchCopilotScan,
  submitPaperTrade,
} from "@/lib/copilot/api";
import type {
  CopilotAnalyzeResponse,
  CopilotPortfolioResponse,
  CopilotScanResponse,
  CopilotSetup,
} from "@/types/copilot";
import type { Candle, PredictionOverlay } from "@/types/market";

export default function CopilotCockpit() {
  const [scan, setScan] = useState<CopilotScanResponse | null>(null);
  const [portfolio, setPortfolio] = useState<CopilotPortfolioResponse | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<CopilotAnalyzeResponse | null>(null);

  const selected = useMemo(() => {
    if (!scan?.setups.length) return null;
    if (selectedSymbol) {
      return scan.setups.find((s) => s.symbol === selectedSymbol) ?? scan.setups[0];
    }
    return scan.setups[0];
  }, [scan, selectedSymbol]);

  const [totalCapital, setTotalCapital] = useState<number>(100000);
  const [maxRiskPct, setMaxRiskPct] = useState<number>(2);
  const [dailyMaxLoss, setDailyMaxLoss] = useState<number>(5000);

  const [scanning, setScanning] = useState<boolean>(true);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const runAnalysis = useCallback(
    async (setup: CopilotSetup, indiaVix: number) => {
      setAnalyzing(true);
      setFeedback(null);
      try {
        const resp = await analyzeCopilotSetup(setup, {
          indiaVix,
          totalCapital,
          maxRiskPct,
          horizonCandles: 18,
        });
        setAnalysis(resp);
      } catch (err) {
        setFeedback({
          tone: "err",
          text: err instanceof Error ? err.message : "Analysis failed",
        });
      } finally {
        setAnalyzing(false);
      }
    },
    [totalCapital, maxRiskPct]
  );

  const loadAll = useCallback(async () => {
    setScanning(true);
    try {
      const [scanData, pfData] = await Promise.all([
        fetchCopilotScan(75),
        fetchCopilotPortfolio(dailyMaxLoss),
      ]);
      setScan(scanData);
      setPortfolio(pfData);
      if (scanData.setups.length > 0) {
        setSelectedSymbol((prev) =>
          prev && scanData.setups.some((s) => s.symbol === prev)
            ? prev
            : scanData.setups[0].symbol
        );
      }
    } catch (err) {
      setFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Unable to load Co-Pilot backend",
      });
    } finally {
      setScanning(false);
    }
  }, [dailyMaxLoss]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Silent 5-second portfolio refresh with clean clearInterval teardown
  useEffect(() => {
    let active = true;
    const timer = window.setInterval(() => {
      void fetchCopilotPortfolio(dailyMaxLoss)
        .then((pf) => {
          if (active) setPortfolio(pf);
        })
        .catch(() => {
          /* ignore transient poll failures */
        });
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [dailyMaxLoss]);

  // Re-run analysis ONLY when selectedSymbol actually changes (no redundant flicker)
  useEffect(() => {
    if (!selected || !scan) return;
    void runAnalysis(selected, scan.regime.india_vix);
  }, [selected?.symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  const chartCandles: Candle[] = useMemo(() => {
    if (!selected) return [];
    return selected.candles.map((c) => ({
      time: Math.floor(c.time),
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));
  }, [selected]);

  const chartOverlay: PredictionOverlay | null = useMemo(() => {
    if (!selected) return null;
    return {
      active: true,
      confidence: selected.score / 100,
      side: selected.direction === "BULLISH" ? "BUY" : "SELL",
      entry: selected.spot,
      stop_loss: selected.vwap,
      target: null,
      trailing_sl: null,
      predicted_levels: [],
      rr_ratio: selected.rr_ratio,
    };
  }, [selected]);

  const killLocked = portfolio?.kill_switch.locked ?? false;
  const maxOiAbs = useMemo(() => {
    if (!selected?.oi_bars.length) return 10;
    return Math.max(
      10,
      ...selected.oi_bars.flatMap((b) => [Math.abs(b.ce_oi_chg_pct), Math.abs(b.pe_oi_chg_pct)])
    );
  }, [selected]);

  const handleApproveTrade = async () => {
    if (!selected || !analysis || killLocked) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await submitPaperTrade({
        setup: selected,
        analysis,
        totalCapital,
        maxRiskPct,
        dailyMaxLoss,
      });
      setFeedback({
        tone: "ok",
        text: `Paper trade logged: ${selected.option_symbol} · ${analysis.sizing.lots} lot(s)`,
      });
      const updated = await fetchCopilotPortfolio(dailyMaxLoss);
      setPortfolio(updated);
    } catch (err) {
      setFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Trade blocked",
      });
      const updated = await fetchCopilotPortfolio(dailyMaxLoss).catch(() => null);
      if (updated) setPortfolio(updated);
    } finally {
      setSubmitting(false);
    }
  };

  const regime = scan?.regime;
  const todayPnl = portfolio?.total_mtm_pnl_inr ?? 0;

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 p-4 font-sans text-white">
      {/* Top Bar: India VIX, Nifty PCR, Today's Paper P&L, Kill-Switch Badge */}
      <div className="glass-blue flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
          <MetricChip
            label="INDIA VIX"
            value={regime ? regime.india_vix.toFixed(2) : "—"}
            tone={regime?.vix_status === "SPIKE" ? "bear" : regime?.vix_status === "ELEVATED" ? "warn" : "bull"}
          />
          <MetricChip
            label="NIFTY PCR"
            value={regime ? regime.nifty_pcr.toFixed(2) : "—"}
            tone={(regime?.nifty_pcr ?? 1) >= 1 ? "bull" : "bear"}
          />
          <MetricChip
            label="TODAY'S PAPER P&L"
            value={`${todayPnl >= 0 ? "+" : ""}₹${todayPnl.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}
            tone={todayPnl >= 0 ? "bull" : "bear"}
          />
          <MetricChip
            label="FII / DII"
            value={
              regime
                ? `${regime.fii_net_cr >= 0 ? "+" : ""}${regime.fii_net_cr.toFixed(0)} / +${regime.dii_net_cr.toFixed(0)} Cr`
                : "—"
            }
            tone="accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scan && (
            <span className="rounded-full border border-white/10 bg-[#081024] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-300">
              {scan.source === "upstox_live" ? "UPSTOX LIVE" : "PREVIEW SNAPSHOT"}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold tracking-wider ${
              killLocked
                ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                : "border-emerald-500/45 bg-emerald-500/[0.12] text-emerald-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                killLocked ? "bg-rose-400" : "bg-emerald-400 shadow-[0_0_8px_#34d399]"
              }`}
            />
            KILL-SWITCH: {killLocked ? "LOCKED" : "ACTIVE"}
          </span>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={scanning}
            className="btn-glass px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
          >
            {scanning ? "Scanning…" : "↻ Rescan"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            feedback.tone === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 3-Column Quant Co-Pilot Cockpit */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[290px_minmax(0,1fr)_310px]">
        {/* LEFT COLUMN: Radar (/api/copilot/scan cards, Score >= 75) */}
        <section className="glass-card flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Confluence Radar</h2>
              <p className="text-[11px] text-slate-400">Setups with Score ≥ 75</p>
            </div>
            <span className="rounded-full bg-[#1D63FF]/20 px-2 py-0.5 font-mono text-[11px] font-bold text-[#93C5FD]">
              {scan?.count ?? 0}
            </span>
          </div>

          <div className="max-h-[660px] flex-1 space-y-2 overflow-y-auto p-3">
            {scanning && !scan && (
              <p className="py-8 text-center text-xs text-slate-400">Scanning F&amp;O confluence…</p>
            )}
            {scan?.setups.length === 0 && (
              <p className="py-8 text-center text-xs text-slate-400">
                No setups ≥ 75 right now.
              </p>
            )}
            {scan?.setups.map((setup) => {
              const active = selected?.symbol === setup.symbol;
              const isBull = setup.direction === "BULLISH";
              return (
                <button
                  key={setup.symbol}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSelectedSymbol(setup.symbol);
                  }}
                  onClick={() => setSelectedSymbol(setup.symbol)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? "border-[#3B82F6] bg-[#1D63FF]/[0.16] shadow-[0_0_20px_rgba(37,99,235,0.22)]"
                      : "border-white/[0.08] bg-[#060d1f]/75 hover:border-[#3B82F6]/45"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{setup.option_symbol}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                        isBull
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {setup.score}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-slate-400">
                    <span>{setup.oi_trend}</span>
                    <span className="text-slate-200">₹{setup.entry_price.toFixed(1)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
                    <span>VOL {setup.vol_ratio.toFixed(1)}x</span>
                    <span>Δ {setup.delta.toFixed(2)}</span>
                    <span>R:R 1:{setup.rr_ratio.toFixed(1)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* CENTER COLUMN: Quant Proof (Chart + OI Change Bars + Time Machine + AI Thesis) */}
        <section className="space-y-4">
          {/* Existing LiveChartComponent */}
          <div className="overflow-hidden rounded-2xl">
            <LiveChartComponent
              candles={chartCandles}
              prediction={chartOverlay}
              height={280}
              isDark
            />
          </div>

          {/* OI Change Bars */}
          <div className="glass-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Option Chain OI Change ({selected?.symbol ?? "—"})
              </h3>
              <div className="flex items-center gap-3 text-[10px] text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-rose-400" /> CE OI %
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-emerald-400" /> PE OI %
                </span>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {(selected?.oi_bars ?? []).map((bar) => (
                <div
                  key={bar.strike}
                  className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 ${
                    bar.is_atm
                      ? "border-[#3B82F6]/50 bg-[#1D63FF]/10"
                      : "border-white/[0.06] bg-[#060d1f]/60"
                  }`}
                >
                  <div className="flex h-14 w-full items-end justify-center gap-1">
                    <div
                      className="w-2.5 rounded-t-sm bg-rose-400/85"
                      style={{ height: `${Math.max(8, (Math.abs(bar.ce_oi_chg_pct) / maxOiAbs) * 100)}%` }}
                      title={`CE ${bar.ce_oi_chg_pct}%`}
                    />
                    <div
                      className="w-2.5 rounded-t-sm bg-emerald-400/85"
                      style={{ height: `${Math.max(8, (Math.abs(bar.pe_oi_chg_pct) / maxOiAbs) * 100)}%` }}
                      title={`PE ${bar.pe_oi_chg_pct}%`}
                    />
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-slate-300">
                    {bar.strike}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Time Machine Bar: Target Hit % vs SL Hit % + Expected Value */}
          <div className="glass-card p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Time Machine (10,000 Monte Carlo Paths)
                </h3>
                <p className="text-[11px] text-slate-400">
                  {analysis
                    ? `Horizon ${analysis.time_machine.horizon_candles} bars · Theta -₹${analysis.time_machine.theta_cost_inr} · Slip+Brok -₹${analysis.time_machine.slippage_brokerage_inr}`
                    : "Select a setup to simulate 60d log-return paths"}
                </p>
              </div>
              {analysis && (
                <span
                  className={`rounded-lg border px-3 py-1 font-mono text-sm font-bold tabular-nums ${
                    analysis.time_machine.expected_value_inr >= 0
                      ? "border-emerald-500/40 bg-emerald-500/[0.12] text-emerald-300"
                      : "border-rose-500/40 bg-rose-500/[0.12] text-rose-300"
                  }`}
                >
                  EV {analysis.time_machine.expected_value_inr >= 0 ? "+" : ""}₹
                  {analysis.time_machine.expected_value_inr.toLocaleString("en-IN")}
                </span>
              )}
            </div>

            {analyzing ? (
              <p className="py-4 text-center font-mono text-xs text-cyan-300">
                Running 10,000 vectorized paths…
              </p>
            ) : analysis ? (
              <div className="space-y-2">
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300"
                    style={{ width: `${analysis.time_machine.target_hit_prob}%` }}
                  />
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-rose-400"
                    style={{ width: `${analysis.time_machine.sl_hit_prob}%` }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                  <span className="text-emerald-300">
                    TARGET HIT {analysis.time_machine.target_hit_prob.toFixed(1)}%
                  </span>
                  <span className="text-slate-400">
                    OPEN {analysis.time_machine.timeout_prob.toFixed(1)}%
                  </span>
                  <span className="text-rose-300">
                    SL HIT {analysis.time_machine.sl_hit_prob.toFixed(1)}%
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Gemini 3-Bullet AI Thesis Box */}
          <div className="glass-card p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">AI 3-Line Thesis</h3>
              <span className="rounded-full border border-[#3B82F6]/30 bg-[#1D63FF]/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#93C5FD]">
                {analysis?.ai_thesis.source === "gemini_live" ? "GEMINI LIVE" : "ZERO-HALLUCINATION JSON"}
              </span>
            </div>
            <ul className="space-y-2 text-xs leading-relaxed text-slate-200">
              {(analysis?.ai_thesis.bullets ?? []).map((line, i) => (
                <li
                  key={i}
                  className="flex gap-2.5 rounded-lg border border-white/[0.06] bg-[#060d1f]/70 px-3 py-2"
                >
                  <span className="font-mono text-[#38BDF8]">{i + 1}.</span>
                  <span>{line}</span>
                </li>
              ))}
              {!analysis && !analyzing && (
                <li className="text-slate-400">Pick a Radar setup to generate thesis.</li>
              )}
            </ul>
          </div>
        </section>

        {/* RIGHT COLUMN: Execution Card */}
        <section className="glass-card flex flex-col justify-between p-4">
          <div className="space-y-4">
            <div className="border-b border-white/[0.08] pb-3">
              <p className="font-mono text-[10px] uppercase tracking-widest text-[#38BDF8]">
                Execution Card
              </p>
              <h2 className="mt-1 text-base font-bold text-white">
                {selected?.option_symbol ?? "Select Setup"}
              </h2>
              <p className="text-[11px] text-slate-400">
                {selected ? `Confluence Score ${selected.score}/100 · Lot ${selected.lot_size}` : "—"}
              </p>
            </div>

            {/* Sizing Inputs */}
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="block">
                <span className="text-[9.5px] uppercase text-slate-400">Capital ₹</span>
                <input
                  type="number"
                  value={totalCapital}
                  onChange={(e) => setTotalCapital(Math.max(1000, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#050a18] px-2 py-1.5 font-mono text-xs text-white outline-none focus:border-[#3B82F6]"
                />
              </label>
              <label className="block">
                <span className="text-[9.5px] uppercase text-slate-400">Risk %</span>
                <input
                  type="number"
                  step="0.5"
                  value={maxRiskPct}
                  onChange={(e) => setMaxRiskPct(Math.max(0.2, Math.min(10, Number(e.target.value) || 1)))}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#050a18] px-2 py-1.5 font-mono text-xs text-white outline-none focus:border-[#3B82F6]"
                />
              </label>
              <label className="block">
                <span className="text-[9.5px] uppercase text-slate-400">Max Loss ₹</span>
                <input
                  type="number"
                  value={dailyMaxLoss}
                  onChange={(e) => setDailyMaxLoss(Math.max(500, Number(e.target.value) || 5000))}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#050a18] px-2 py-1.5 font-mono text-xs text-white outline-none focus:border-[#3B82F6]"
                />
              </label>
            </div>

            {/* Auto-Filled Levels */}
            <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
              <ExecField label="AUTO LOTS" value={analysis ? `${analysis.sizing.lots} (${analysis.sizing.qty} qty)` : "—"} tone="accent" />
              <ExecField label="RISK : REWARD" value={selected ? `1 : ${selected.rr_ratio.toFixed(2)}` : "—"} tone="accent" />
              <ExecField label="ENTRY" value={selected ? `₹${selected.entry_price.toFixed(2)}` : "—"} tone="neutral" />
              <ExecField label="STOP LOSS" value={selected ? `₹${selected.stop_loss.toFixed(2)}` : "—"} tone="bear" />
              <ExecField label="TARGET" value={selected ? `₹${selected.target_price.toFixed(2)}` : "—"} tone="bull" />
              <ExecField
                label="MAX RISK ₹"
                value={analysis ? `₹${analysis.sizing.max_risk_inr.toLocaleString("en-IN")}` : "—"}
                tone="warn"
              />
            </div>

            {/* Open Positions Ledger */}
            <div className="border-t border-white/[0.08] pt-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">
                  Open Paper Trades ({portfolio?.open_count ?? 0})
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {portfolio?.persistence === "supabase" ? "Cloud Ledger" : "Session Ledger"}
                </span>
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto text-[11px] font-mono">
                {(portfolio?.open_trades ?? []).map((t) => (
                  <div
                    key={t.id ?? t.option_symbol}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#060d1f]/70 px-2.5 py-1.5"
                  >
                    <span className="truncate text-slate-200">
                      {t.option_symbol} ×{t.lots}
                    </span>
                    <span className={(t.mtm_pnl ?? 0) >= 0 ? "text-emerald-300" : "text-rose-300"}>
                      {(t.mtm_pnl ?? 0) >= 0 ? "+" : ""}₹{(t.mtm_pnl ?? 0).toFixed(0)}
                    </span>
                  </div>
                ))}
                {(portfolio?.open_trades.length ?? 0) === 0 && (
                  <p className="text-[11px] text-slate-500">No open positions today.</p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={!selected || !analysis || analyzing || submitting || killLocked || (analysis?.sizing.lots ?? 0) < 1}
              onClick={() => void handleApproveTrade()}
              className={`w-full rounded-xl py-3 text-xs font-bold uppercase tracking-wider transition ${
                killLocked
                  ? "cursor-not-allowed border border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "cta-blue disabled:cursor-not-allowed disabled:opacity-45"
              }`}
            >
              {killLocked
                ? "Daily Kill-Switch Locked"
                : submitting
                  ? "Submitting…"
                  : "Approve Paper Trade"}
            </button>
            <p className="text-center text-[10px] text-slate-500">
              Paper execution only · Auto-exit worker runs 09:15–15:30 IST
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function MetricChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "bull" | "bear" | "warn" | "accent";
}) {
  const cls =
    tone === "bull"
      ? "text-emerald-300"
      : tone === "bear"
        ? "text-rose-300"
        : tone === "warn"
          ? "text-amber-300"
          : "text-[#38BDF8]";
  return (
    <div>
      <p className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`text-sm font-bold leading-tight ${cls}`}>{value}</p>
    </div>
  );
}

function ExecField({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "bull" | "bear" | "warn" | "accent" | "neutral";
}) {
  const cls =
    tone === "bull"
      ? "text-emerald-300"
      : tone === "bear"
        ? "text-rose-300"
        : tone === "warn"
          ? "text-amber-300"
          : tone === "accent"
            ? "text-[#38BDF8]"
            : "text-white";
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#060d1f]/80 px-3 py-2">
      <p className="text-[9px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-0.5 font-bold ${cls}`}>{value}</p>
    </div>
  );
}
