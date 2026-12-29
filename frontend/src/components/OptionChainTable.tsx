"use client";

import type { OptionContract, ChainMetrics } from "@/types/market";

interface Props {
  chain: OptionContract[];
  metrics: ChainMetrics | null;
  spot: number;
}

export default function OptionChainTable({ chain, metrics, spot }: Props) {
  const strikes = Array.from(new Set(chain.map((c) => c.strike))).sort(
    (a, b) => a - b
  );

  const byKey = new Map(
    chain.map((c) => [`${c.strike}-${c.option_type}`, c] as const)
  );

  const atm = strikes.reduce(
    (best, s) => (Math.abs(s - spot) < Math.abs(best - spot) ? s : best),
    strikes[0] ?? 0
  );

  const maxCombinedOi = Math.max(
    1,
    ...strikes.map((s) => (byKey.get(`${s}-CE`)?.oi ?? 0) + (byKey.get(`${s}-PE`)?.oi ?? 0))
  );

  return (
    <div className="glass-card flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3.5">
        <span className="text-[14px] font-medium text-white">Option Chain</span>
        <div className="flex flex-wrap items-center gap-3 text-[12px] tabular-nums text-[#8C8581]">
          {metrics && (
            <>
              <span>PCR <b className="font-semibold text-white">{metrics.pcr_oi.toFixed(2)}</b></span>
              <span>MaxPain <b className="font-semibold text-white">{metrics.max_pain}</b></span>
              <span>VWAP <b className="font-semibold text-white">{metrics.vwap.toFixed(1)}</b></span>
              <span>ATM IV <b className="font-semibold text-[#FAD4C5]">{(metrics.atm_iv * 100).toFixed(1)}%</b></span>
              {metrics.volume_breakout && (
                <span className="rounded-full bg-[rgba(242,100,68,0.18)] px-2.5 py-0.5 text-[10.5px] font-medium text-[#FF8566]">
                  VOL BREAKOUT
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto overscroll-contain">
        <table className="w-full min-w-[680px] border-collapse text-[12px] tabular-nums">
          <thead className="sticky top-0 z-10 bg-[#0c1836] text-[#94A3B8]">
            <tr className="border-b border-white/[0.06]">
              <th className="px-3.5 py-2.5 text-left font-medium">Strike</th>
              <th className="px-2.5 py-2.5 text-right font-medium">CE OI</th>
              <th className="px-2.5 py-2.5 text-right font-medium">CE ΔOI</th>
              <th className="px-2.5 py-2.5 text-right font-medium">CE LTP</th>
              <th className="px-2.5 py-2.5 text-right font-medium">PE LTP</th>
              <th className="px-2.5 py-2.5 text-right font-medium">PE ΔOI</th>
              <th className="px-2.5 py-2.5 text-right font-medium">PE OI</th>
              <th className="px-3.5 py-2.5 text-right font-medium">Depth</th>
            </tr>
          </thead>
          <tbody>
            {strikes.map((strike) => {
              const ce = byKey.get(`${strike}-CE`);
              const pe = byKey.get(`${strike}-PE`);
              const isAtm = strike === atm;
              const ceBuild = (ce?.oi_change ?? 0) > 0;
              const peBuild = (pe?.oi_change ?? 0) > 0;
              const cePct = Math.min(100, ((ce?.oi ?? 0) / maxCombinedOi) * 180);
              const pePct = Math.min(100, ((pe?.oi ?? 0) / maxCombinedOi) * 180);
              const avgPct = Math.min(100, (((ce?.oi ?? 0) + (pe?.oi ?? 0)) / maxCombinedOi) * 100);

              return (
                <tr
                  key={strike}
                  className={`border-t border-white/[0.06] transition-colors ${
                    isAtm
                      ? "bg-[#2563EB]/15"
                      : "hover:bg-white/[0.03]"
                  }`}
                >
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-semibold ${
                          isAtm
                            ? "bg-gradient-to-br from-[#1D63FF] to-[#3B82F6] text-white shadow-[0_0_12px_rgba(37,99,235,0.45)]"
                            : "bg-white/[0.06] text-[#93C5FD]"
                        }`}
                      >
                        {isAtm ? "ATM" : "OPT"}
                      </span>
                      <div>
                        <span className={`font-semibold ${isAtm ? "text-[#FFF5F0]" : "text-white"}`}>
                          {strike}
                        </span>
                        <span className="ml-2 text-[10.5px] text-[#8C8581]">
                          IV {ce ? (ce.iv * 100).toFixed(1) : "—"}% / {pe ? (pe.iv * 100).toFixed(1) : "—"}%
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className={`px-2.5 py-2.5 text-right ${ceBuild ? "text-[#4ADE80]" : "text-[#d5ceca]"}`}>
                    {fmtOi(ce?.oi)}
                  </td>
                  <td className={`px-2.5 py-2.5 text-right ${(ce?.oi_change ?? 0) >= 0 ? "text-[#4ADE80]" : "text-[#FF6B4A]"}`}>
                    {fmtSigned(ce?.oi_change)}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-white">
                    {ce?.ltp?.toFixed(1) ?? "—"}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-white">
                    {pe?.ltp?.toFixed(1) ?? "—"}
                  </td>
                  <td className={`px-2.5 py-2.5 text-right ${(pe?.oi_change ?? 0) >= 0 ? "text-[#4ADE80]" : "text-[#FF6B4A]"}`}>
                    {fmtSigned(pe?.oi_change)}
                  </td>
                  <td className={`px-2.5 py-2.5 text-right ${peBuild ? "text-[#FF6B4A]" : "text-[#d5ceca]"}`}>
                    {fmtOi(pe?.oi)}
                  </td>
                  {/* Mini vertical bar sparkline (white-to-coral gradient) */}
                  <td className="px-3.5 py-2.5">
                    <div className="flex h-6 items-end justify-end gap-[3px]">
                      {[cePct * 0.6, cePct, avgPct, pePct, pePct * 0.55].map((h, i) => (
                        <span
                          key={i}
                          className="amogh-spark-bar w-[4px] rounded-t-[2px]"
                          style={{
                            height: `${Math.max(18, Math.min(100, h))}%`,
                            opacity: 0.45 + i * 0.11,
                          }}
                        />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function fmtOi(n?: number) {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function fmtSigned(n?: number) {
  if (n == null) return "—";
  const sign = n > 0 ? "+" : "";
  return sign + fmtOi(Math.abs(n));
}
