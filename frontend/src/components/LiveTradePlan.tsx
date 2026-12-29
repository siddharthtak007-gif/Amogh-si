"use client";

import { useEffect, useState } from "react";
import SymbolSearch from "@/components/SymbolSearch";
import { generateTradePlan } from "@/lib/copilot/api";
import type { TradePlanResponse, TradePlanSegment } from "@/types/copilot";
import type { PredictionOverlay } from "@/types/market";

interface Props {
  prediction: PredictionOverlay | null;
  underlying: string;
  spot: number;
}

export default function LiveTradePlan({ prediction, underlying, spot }: Props) {
  const [tab, setTab] = useState<"signal" | "generator">("signal");
  const [planSymbol, setPlanSymbol] = useState<string>(underlying || "NIFTY");
  const [segment, setSegment] = useState<TradePlanSegment>("FNO");
  const [capital, setCapital] = useState<number>(100000);
  const [riskPercent, setRiskPercent] = useState<number>(1.0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<TradePlanResponse | null>(null);

  useEffect(() => {
    if (underlying) {
      setPlanSymbol(underlying.toUpperCase());
    }
  }, [underlying]);

  const handleGenerate = async () => {
    const sym = planSymbol.trim().toUpperCase();
    if (!sym) return;
    setLoading(true);
    setError(null);
    try {
      const data = await generateTradePlan({
        symbol: sym,
        capital: Math.max(1000, Number(capital) || 100000),
        risk_percent: Math.max(0.1, Math.min(10, Number(riskPercent) || 1.0)),
        segment,
      });
      setPlan(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate trade plan");
    } finally {
      setLoading(false);
    }
  };

  const bull = prediction?.direction_bias === "BULLISH" || prediction?.side === "BUY";
  const bear = prediction?.direction_bias === "BEARISH" || prediction?.side === "SELL";
  const active = Boolean(prediction?.active);

  return (
    <section className="glass-card flex h-full flex-col justify-between p-5 md:p-6">
      <div>
        {/* Mode Switcher: Existing Live Signal vs Stock Trade Plan Generator */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
          <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#060d1f]/80 p-1 text-[11.5px] font-semibold">
            <button
              type="button"
              onClick={() => setTab("signal")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                tab === "signal"
                  ? "bg-gradient-to-r from-[#1D63FF] to-[#3B82F6] text-white shadow-[0_0_14px_rgba(37,99,235,0.35)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Live Signal
            </button>
            <button
              type="button"
              onClick={() => setTab("generator")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                tab === "generator"
                  ? "bg-gradient-to-r from-[#1D63FF] to-[#3B82F6] text-white shadow-[0_0_14px_rgba(37,99,235,0.35)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Trade Plan Generator
            </button>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            {tab === "signal" ? underlying : `${planSymbol} · ${segment}`}
          </span>
        </div>

        {tab === "signal" ? (
          !prediction ? (
            <div className="flex min-h-[240px] items-center justify-center text-[13px] text-[#8C8581]">
              Loading prediction…
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-medium text-[#8C8581]">
                    Live Trade Indication · {underlying}
                  </p>
                  <h2
                    className={`mt-1 text-[22px] font-semibold leading-snug tracking-[-0.02em] ${
                      active
                        ? bull
                          ? "text-[#4ADE80]"
                          : "text-[#FF6B4A]"
                        : "text-[#FFF5F0]"
                    }`}
                  >
                    {prediction.headline || "Analyzing…"}
                  </h2>
                  <p className="mt-1 text-[12.5px] text-[#9E9691]">
                    {prediction.spot_line}
                  </p>
                </div>
                <div className="rounded-xl border border-[rgba(255,225,210,0.08)] bg-[#0E0B0A] px-3 py-2 text-right tabular-nums">
                  <p className="text-[10.5px] text-[#8C8581]">Confidence</p>
                  <p
                    className={`text-[22px] font-bold leading-tight ${
                      active
                        ? bull
                          ? "text-[#4ADE80]"
                          : "text-[#FF6B4A]"
                        : "text-[#FAD4C5]"
                    }`}
                  >
                    {(prediction.confidence * 100).toFixed(0)}%
                  </p>
                  <p className="text-[10px] text-[#8C8581]">
                    Score {prediction.score?.toFixed(2) ?? "—"} · RR{" "}
                    {prediction.rr_ratio?.toFixed(2) ?? "—"}
                  </p>
                </div>
              </div>

              {active ? (
                <>
                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    <Level
                      label="BUY / ENTRY"
                      hint="Recommended entry level"
                      value={prediction.entry}
                      className="text-[#FAD4C5]"
                    />
                    <Level
                      label="STOP LOSS (EXIT)"
                      hint="Exit position here to limit risk"
                      value={prediction.stop_loss}
                      className="text-[#FF6B4A]"
                    />
                    <Level
                      label="TARGET 1"
                      hint="First profit-taking level"
                      value={prediction.target}
                      className="text-[#4ADE80]"
                    />
                    <Level
                      label="TARGET 2 / 3"
                      hint="Extend trail"
                      value={prediction.target_2}
                      extra={prediction.target_3}
                      className="text-[#4ADE80]"
                    />
                  </div>

                  <div className="mt-4 grid gap-3 border-t border-white/[0.06] pt-4 text-[12px]">
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-[#8C8581]">
                        F&amp;O Option Leg
                      </p>
                      <p className="text-[13px] font-medium text-white">
                        {prediction.action_text}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums text-[#d0c8c3]">
                        <span>
                          Type{" "}
                          <b className={bull ? "text-[#4ADE80]" : "text-[#FF6B4A]"}>
                            {prediction.option_type ?? "—"}
                          </b>
                        </span>
                        <span>
                          Strike <b className="text-white">{prediction.option_strike ?? "—"}</b>
                        </span>
                        <span>
                          Premium BUY @{" "}
                          <b className="text-[#FAD4C5]">{fmt(prediction.option_entry)}</b>
                        </span>
                        <span>
                          Premium EXIT (SL){" "}
                          <b className="text-[#FF6B4A]">{fmt(prediction.option_sl)}</b>
                        </span>
                        <span>
                          Prem T1{" "}
                          <b className="text-[#4ADE80]">{fmt(prediction.option_target)}</b>
                        </span>
                        <span>
                          Prem T2{" "}
                          <b className="text-[#4ADE80]">{fmt(prediction.option_target_2)}</b>
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-[#0E0B0A]/80 p-3">
                      <p className="mb-1 text-[11px] font-medium text-[#8C8581]">Exit plan</p>
                      <p className="text-[12px] leading-relaxed text-[#f2ebe7]">
                        {prediction.exit_text ||
                          "Exit at Stop Loss to limit risk, book profits at Target, and use a Trailing Stop Loss to lock in gains."}
                      </p>
                      <p className="mt-1.5 text-[11px] tabular-nums text-[#8C8581]">
                        Live spot {spot.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ·{" "}
                        {bear
                          ? "Bearish bias — profit potential on Put (PE)"
                          : "Bullish bias — profit potential on Call (CE)"}
                      </p>
                      {prediction.reason && (
                        <p className="mt-1 truncate text-[10.5px] text-[#756d68]">
                          Why: {prediction.reason}
                        </p>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-6 rounded-xl border border-[rgba(255,225,210,0.08)] bg-[#0E0B0A] p-4">
                  <p className="text-[13px] leading-relaxed text-[#9E9691]">
                    Waiting for a high-probability setup — a clear BUY CE or BUY PE signal will
                    appear once PCR, VWAP, and trend align. Bearish Put (PE) plans are generated
                    automatically during downtrends.
                  </p>
                </div>
              )}
            </>
          )
        ) : (
          /* Stock / F&O Trade Plan Generator */
          <div className="space-y-3.5">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Stock / Index
              </p>
              <SymbolSearch
                activeSymbol={planSymbol}
                onSelect={(sym) => setPlanSymbol(sym.toUpperCase())}
                disabled={loading}
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Segment
                </span>
                <select
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as TradePlanSegment)}
                  className="w-full rounded-[10px] border border-[#3B82F6]/25 bg-[#060d1f]/80 px-2.5 py-2 font-mono text-xs text-white outline-none focus:border-[#3B82F6]"
                >
                  <option value="FNO">F&amp;O</option>
                  <option value="EQUITY">EQUITY</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Capital (₹)
                </span>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={capital}
                  onChange={(e) => setCapital(Number(e.target.value) || 0)}
                  className="w-full rounded-[10px] border border-[#3B82F6]/25 bg-[#060d1f]/80 px-2.5 py-2 font-mono text-xs tabular-nums text-white outline-none focus:border-[#3B82F6]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Risk %
                </span>
                <input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.25}
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(Number(e.target.value) || 1)}
                  className="w-full rounded-[10px] border border-[#3B82F6]/25 bg-[#060d1f]/80 px-2.5 py-2 font-mono text-xs tabular-nums text-white outline-none focus:border-[#3B82F6]"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={loading || !planSymbol.trim()}
              onClick={() => void handleGenerate()}
              className="cta-blue w-full py-2.5 text-xs font-bold uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Generating Plan…" : "Get Trade Plan"}
            </button>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            {plan && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold tracking-wider ${
                        plan.action === "BUY"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : plan.action === "SELL"
                            ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                            : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {plan.action}
                    </span>
                    <span className="font-mono font-semibold text-white">
                      {plan.symbol} · LTP ₹{fmt(plan.ltp)}
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-wider ${
                      (plan.data_source || plan.source) === "upstox_live" ||
                      (plan.data_source || plan.source) === "mcp_live"
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {(plan.data_source || plan.source) === "mcp_live"
                      ? "MCP LIVE"
                      : (plan.data_source || plan.source) === "upstox_live"
                        ? "UPSTOX LIVE"
                        : "FALLBACK SNAPSHOT"}{" "}
                    · {plan.rationale_source === "gemini_live" ? "GEMINI" : "RULE"}
                  </span>
                </div>

                {plan.skills_used && plan.skills_used.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                      Modules:
                    </span>
                    {plan.skills_used.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md border border-[#3B82F6]/25 bg-[#1D63FF]/10 px-1.5 py-0.5 font-mono text-[9.5px] text-[#93C5FD]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                {/* Clear Plan Cards: Buy Price, Sell Price, Stop Loss, Lot/Qty, Risk:Reward & Max Risk */}
                <div className="grid grid-cols-2 gap-2">
                  <Level
                    label="BUY PRICE (ENTRY)"
                    hint={`ATR ₹${fmt(plan.atr)}`}
                    value={plan.entry_price}
                    className="text-[#38BDF8]"
                    prefix="₹"
                  />
                  <Level
                    label="SELL PRICE (TARGET)"
                    hint={`Res ₹${fmt(plan.resistance)}`}
                    value={plan.target_price}
                    className="text-[#4ADE80]"
                    prefix="₹"
                  />
                  <Level
                    label="STOP LOSS"
                    hint={`Sup ₹${fmt(plan.support)}`}
                    value={plan.stop_loss}
                    className="text-[#FF6B4A]"
                    prefix="₹"
                  />
                  <div className="rounded-xl border border-white/[0.06] bg-[#0E0B0A] px-3 py-2.5">
                    <p className="text-[10px] font-medium tracking-[0.06em] text-[#8C8581]">
                      LOT SIZE / QUANTITY
                    </p>
                    <p className="mt-1 text-[17px] font-bold tabular-nums text-white">
                      {plan.segment === "FNO"
                        ? `${plan.recommended_lots} lot · ${plan.recommended_qty} qty`
                        : `${plan.recommended_qty} shares`}
                    </p>
                    <p className="text-[10px] text-[#756d68]">
                      {plan.segment === "FNO"
                        ? `Lot size ${plan.lot_size}`
                        : "Equity delivery / intraday"}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#3B82F6]/25 bg-[#060d1f]/80 p-3 text-xs">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                    <span className="text-emerald-300">R:R {plan.risk_reward}</span>
                    <span className="text-amber-300">
                      Max Risk ₹{plan.max_risk_inr.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="whitespace-pre-line text-[11.5px] leading-relaxed text-slate-200">
                    {plan.rationale}
                  </p>
                  {plan.segment === "FNO" && plan.recommended_lots === 0 && (
                    <p className="mt-1.5 text-[10.5px] text-amber-300">
                      1 F&amp;O lot exceeds your ₹
                      {plan.risk_budget_inr?.toLocaleString("en-IN")} risk budget — increase capital/risk% or switch to EQUITY.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Level({
  label,
  hint,
  value,
  extra,
  className,
  prefix = "",
}: {
  label: string;
  hint: string;
  value: number | null | undefined;
  extra?: number | null;
  className?: string;
  prefix?: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-[#0E0B0A] px-3 py-2.5">
      <p className="text-[10px] font-medium tracking-[0.06em] text-[#8C8581]">
        {label}
      </p>
      <p className={`mt-1 text-[17px] font-bold tabular-nums ${className ?? "text-white"}`}>
        {value != null ? `${prefix}${fmt(value)}` : "—"}
        {extra != null ? ` / ${prefix}${fmt(extra)}` : ""}
      </p>
      <p className="text-[10px] text-[#756d68]">{hint}</p>
    </div>
  );
}

function fmt(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
