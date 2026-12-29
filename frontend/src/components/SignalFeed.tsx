"use client";

import type { Signal } from "@/types/market";
import { MDiv } from "@/components/motion/MotionPrimitives";

interface Props {
  signals: Signal[];
}

export default function SignalFeed({ signals }: Props) {
  return (
    <div className="glass-card flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
        <span className="text-[14px] font-medium text-white">Live Signal Feed</span>
        <span className="text-[12px] tabular-nums text-[#8C8581]">
          {signals.length} signals
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-5">
        {signals.length === 0 && (
          <p className="py-12 text-center text-[13px] text-[#8C8581]">
            Waiting for high-probability setups…
          </p>
        )}

        {signals.map((s) => {
          const rejected = s.discarded;
          const pct = Math.max(4, Math.min(100, Math.round(s.confidence * 100)));
          const sideColor =
            s.side === "BUY"
              ? "text-[#4ADE80]"
              : s.side === "SELL"
                ? "text-[#FF6B4A]"
                : "text-[#9E9691]";

          return (
            <article
              key={s.id}
              className={`space-y-2 pb-3 border-b border-white/[0.06] last:border-b-0 ${
                rejected ? "opacity-55" : ""
              }`}
            >
              {/* Label left / Value right */}
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`font-semibold ${sideColor}`}>
                    {s.side}
                  </span>
                  <span className="truncate font-medium text-white">
                    {s.underlying}
                  </span>
                  {s.option_type && (
                    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#FAD4C5]">
                      {s.option_type} {s.option_strike}
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-white">
                  {pct}%
                </span>
              </div>

              {/* Coral-orange to cream-white horizontal gradient progress bar (GPU scaleX) */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <MDiv
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: pct / 100 }}
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: "left center", willChange: "transform" }}
                  className="blue-progress-fill h-full w-full rounded-full"
                />
              </div>

              {/* Compact telemetry line */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-[#8C8581]">
                <span>
                  Entry <b className="text-[#d5ceca]">{s.entry.toFixed(1)}</b> · SL{" "}
                  <b className="text-[#FF6B4A]">{s.stop_loss.toFixed(1)}</b> · TGT{" "}
                  <b className="text-[#4ADE80]">{s.target.toFixed(1)}</b>
                </span>
                <span>RR {s.rr_ratio.toFixed(2)}</span>
              </div>

              {(rejected || s.action_text || s.reason) && (
                <p className="truncate text-[11px] text-[#7c7470]">
                  {rejected
                    ? `DISCARD · ${s.discard_reason ?? "gate"}`
                    : s.action_text || s.reason}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
