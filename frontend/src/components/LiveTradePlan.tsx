"use client";

import type { PredictionOverlay } from "@/types/market";

interface Props {
  prediction: PredictionOverlay | null;
  underlying: string;
  spot: number;
}

export default function LiveTradePlan({ prediction, underlying, spot }: Props) {
  if (!prediction) {
    return (
      <div className="glass-card flex h-full items-center justify-center p-5 text-[13px] text-[#8C8581]">
        Prediction load ho rahi hai…
      </div>
    );
  }

  const bull = prediction.direction_bias === "BULLISH" || prediction.side === "BUY";
  const bear = prediction.direction_bias === "BEARISH" || prediction.side === "SELL";
  const active = prediction.active;

  return (
    <section className="glass-card flex h-full flex-col justify-between p-5 md:p-6">
      <div>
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
                hint="Itne pe entry lo"
                value={prediction.entry}
                className="text-[#FAD4C5]"
              />
              <Level
                label="STOP LOSS (EXIT)"
                hint="Yahan pe position band / cut karo"
                value={prediction.stop_loss}
                className="text-[#FF6B4A]"
              />
              <Level
                label="TARGET 1"
                hint="Pehla book profit"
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
                <p className="mb-1 text-[11px] font-medium text-[#8C8581]">
                  Exit plan
                </p>
                <p className="text-[12px] leading-relaxed text-[#f2ebe7]">
                  {prediction.exit_text ||
                    "Stop Loss pe EXIT (cut) karo, Target pe profit BOOK karo. Trailing SL use karo."}
                </p>
                <p className="mt-1.5 text-[11px] tabular-nums text-[#8C8581]">
                  Live spot {spot.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ·{" "}
                  {bear
                    ? "Market down = PE se profit"
                    : "Market up = CE se profit"}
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
              High-probability setup wait — PCR / VWAP / trend align hone pe clear BUY CE
              ya BUY PE dikhega. Niche market me bhi PE se profit plan ready rahega.
            </p>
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
}: {
  label: string;
  hint: string;
  value: number | null | undefined;
  extra?: number | null;
  className?: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-[#0E0B0A] px-3 py-2.5">
      <p className="text-[10px] font-medium tracking-[0.06em] text-[#8C8581]">
        {label}
      </p>
      <p className={`mt-1 text-[17px] font-bold tabular-nums ${className ?? "text-white"}`}>
        {fmt(value)}
        {extra != null ? ` / ${fmt(extra)}` : ""}
      </p>
      <p className="text-[10px] text-[#756d68]">{hint}</p>
    </div>
  );
}

function fmt(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
