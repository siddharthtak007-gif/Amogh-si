"use client";

import dynamic from "next/dynamic";
import { useMarketWebSocket } from "@/hooks/useMarketWebSocket";
import LiveChartComponent from "@/components/LiveChartComponent";
import OptionChainTable from "@/components/OptionChainTable";
import SignalFeed from "@/components/SignalFeed";
import SymbolSearch from "@/components/SymbolSearch";
import LiveTradePlan from "@/components/LiveTradePlan";
import OnboardingTour from "@/components/OnboardingTour";
import AdvanceMode from "@/components/AdvanceMode";
import McpSettingsModal from "@/components/mcp/McpSettingsModal";
import { useMcpStream } from "@/hooks/useMcpStream";
import {
  MDiv,
  MSpan,
  MotionConfig,
  Tilt3DCard,
} from "@/components/motion/MotionPrimitives";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

// Lazy-load live volumetric royal-blue ambient background (Vercel bundle-dynamic-imports)
const LiveBlueAmbientBg = dynamic(
  () => import("@/components/ambient/LiveBlueAmbientBg"),
  { ssr: false }
);

export default function Dashboard() {
  const router = useRouter();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [advanceMode, setAdvanceMode] = useState(false);
  const [mcpSettingsOpen, setMcpSettingsOpen] = useState(false);
  const {
    connected: wsConnected,
    spot: wsSpot,
    underlying,
    instrumentName,
    candles: wsCandles,
    chain: wsChain,
    metrics: wsMetrics,
    prediction: wsPrediction,
    signals,
    lastTs: wsLastTs,
    switching,
    selectSymbol,
  } = useMarketWebSocket();

  // Isolated NSE Live Data MCP SSE stream — falls back seamlessly to primary WS feed
  const mcp = useMcpStream(underlying);
  const connected = mcp.isStreamingLive || wsConnected;
  const spot = mcp.isStreamingLive && mcp.snapshot?.spot ? mcp.snapshot.spot : wsSpot;
  const candles =
    mcp.isStreamingLive && mcp.snapshot?.candles.length ? mcp.snapshot.candles : wsCandles;
  const chain =
    mcp.isStreamingLive && mcp.snapshot?.chain.length ? mcp.snapshot.chain : wsChain;
  const metrics =
    mcp.isStreamingLive && mcp.snapshot?.metrics ? mcp.snapshot.metrics : wsMetrics;
  const prediction =
    mcp.isStreamingLive && mcp.snapshot?.prediction ? mcp.snapshot.prediction : wsPrediction;
  const lastTs = mcp.isStreamingLive && mcp.snapshot?.ts ? mcp.snapshot.ts : wsLastTs;

  useEffect(() => {
    const storedTheme = window.localStorage.getItem("theme") as "dark" | "light" | null;
    const nextTheme = storedTheme ?? "dark";
    setTheme(nextTheme);
    document.documentElement.classList.toggle("light", nextTheme === "light");
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem("theme", theme);
  }, [theme]);

  const confValue = prediction ? prediction.confidence * 100 : 0;
  const confPct = prediction ? confValue.toFixed(0) : "—";
  const ageMs = lastTs ? Math.max(0, Date.now() - lastTs * 1000) : 0;
  const isDark = theme === "dark";

  const handleLogout = () => {
    document.cookie = "custom_auth=; path=/; max-age=0";
    router.push("/");
  };

  // Derive real session metrics from existing live feed (no dummy data)
  const spotDelta = useMemo(() => {
    if (candles.length < 2) return { pct: 0, up: true };
    const first = candles[0].open || spot || 1;
    const last = spot || candles[candles.length - 1].close;
    const pct = ((last - first) / first) * 100;
    return { pct, up: pct >= 0 };
  }, [candles, spot]);

  const oiSplit = useMemo(() => {
    let ceOi = 0;
    let peOi = 0;
    let ceChg = 0;
    let peChg = 0;
    for (const c of chain) {
      if (c.option_type === "CE") {
        ceOi += Math.max(0, c.oi || 0);
        ceChg += Math.max(0, c.oi_change || 0);
      } else {
        peOi += Math.max(0, c.oi || 0);
        peChg += Math.max(0, c.oi_change || 0);
      }
    }
    const freshTotal = ceChg + peChg;
    const baseTotal = ceOi + peOi + freshTotal;
    if (baseTotal <= 0) {
      return { ceOi: 0, peOi: 0, freshTotal: 0, cePct: 34, pePct: 33, freshPct: 33 };
    }
    return {
      ceOi,
      peOi,
      freshTotal,
      cePct: (ceOi / baseTotal) * 100,
      pePct: (peOi / baseTotal) * 100,
      freshPct: (freshTotal / baseTotal) * 100,
    };
  }, [chain]);

  if (advanceMode) {
    return <AdvanceMode onExit={() => setAdvanceMode(false)} />;
  }

  const cardSurface = isDark
    ? "glass-card"
    : "rounded-2xl border border-[#2b1e19]/12 bg-white shadow-[0_8px_28px_rgba(0,0,0,0.05)]";

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`relative min-h-screen isolate font-sans transition-colors duration-200 ${
          isDark
            ? "bg-transparent text-white"
            : "amogh-light-scope bg-[#FAF9F7] text-[#0F172A]"
        }`}
      >
        {/* LIVE volumetric royal-blue / cobalt ambient background (Dark Mode only) */}
        {isDark ? <LiveBlueAmbientBg /> : null}

        {/* 1. Single-Row Frosted Glass Top Navigation Bar */}
        <header
          className={`sticky top-0 z-30 border-b px-5 py-3 backdrop-blur-md md:px-6 ${
            isDark
              ? "border-white/[0.10] bg-[#03050A]/75"
              : "border-[rgba(15,23,42,0.08)] bg-[#FAF9F7]/92"
          }`}
        >
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-4">
          {/* Left: Brand Icon + Name */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#3B82F6]/45 bg-gradient-to-br from-[#1D63FF] to-[#0A2472] text-white shadow-[0_0_20px_rgba(37,99,235,0.4)]">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 17l5-5 4 4 7-8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 8h4v4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p
                translate="no"
                className="text-[17px] font-bold leading-none tracking-[-0.025em]"
              >
                AM<span className={isDark ? "text-[#3B82F6]" : "text-[#1D4ED8]"}>OGH</span>
              </p>
              <p className={`mt-1 text-[11px] tracking-[0.01em] ${isDark ? "text-[#94A3B8]" : "text-[#475569]"}`}>
                {underlying} · {instrumentName}
              </p>
            </div>
          </div>

          {/* Center: Post-Login Navigation Pills with layoutId transition */}
          <nav aria-label="Dashboard" className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium">
            <button
              type="button"
              onClick={() => setAdvanceMode(false)}
              className="relative rounded-full px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26444]"
            >
              <MSpan
                layoutId="post-login-nav-pill"
                transition={{ type: "spring", stiffness: 360, damping: 30 }}
                className={`absolute inset-0 rounded-full ${
                  isDark
                    ? "nav-pill-active"
                    : "border border-[#2563EB]/40 bg-[#2563EB]/12"
                }`}
              />
              <span className={`relative z-10 ${isDark ? "text-[#FFF5F0]" : "text-[#9E3E2A]"}`}>
                Overview
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAdvanceMode(true)}
              aria-pressed={advanceMode}
              className={`rounded-full px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26444] ${
                isDark
                  ? "border border-transparent text-[#9E9691] hover:bg-white/[0.06] hover:text-white"
                  : "border border-transparent text-[#57504c] hover:bg-black/5 hover:text-black"
              }`}
            >
              Advance Mode
            </button>
            <OnboardingTour
              buttonClassName={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                isDark
                  ? "border border-transparent text-[#9E9691] hover:bg-white/[0.06] hover:text-white"
                  : "border border-transparent text-[#57504c] hover:bg-black/5 hover:text-black"
              }`}
            />
            <button
              type="button"
              onClick={() => setMcpSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                isDark
                  ? "border border-transparent text-[#9E9691] hover:bg-white/[0.06] hover:text-white"
                  : "border border-transparent text-[#57504c] hover:bg-black/5 hover:text-black"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  mcp.status === "connected"
                    ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                    : mcp.status === "connecting"
                      ? "bg-amber-400 animate-pulse"
                      : mcp.status === "error"
                        ? "bg-rose-400"
                        : "bg-slate-500"
                }`}
              />
              Settings
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className={`rounded-full px-3.5 py-1.5 transition ${
                isDark
                  ? "border border-transparent text-[#9E9691] hover:bg-white/[0.06] hover:text-white"
                  : "border border-transparent text-[#57504c] hover:bg-black/5 hover:text-black"
              }`}
            >
              {isDark ? "☀️ Day" : "🌙 Dark"}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={`rounded-full px-3.5 py-1.5 transition ${
                isDark
                  ? "border border-transparent text-[#9E9691] hover:bg-white/[0.06] hover:text-white"
                  : "border border-transparent text-[#57504c] hover:bg-black/5 hover:text-black"
              }`}
            >
              Logout
            </button>
          </nav>

          {/* Right: Circular Avatar + Live Desk Profile */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[rgba(255,225,210,0.16)] bg-gradient-to-br from-[#2a1d18] to-[#181311] text-[12px] font-semibold text-[#FAD4C5]">
              {underlying.slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden text-left sm:block">
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connected && !switching
                      ? "bg-[#4ADE80] shadow-[0_0_8px_#4ADE80]"
                      : "bg-[#f87171]"
                  }`}
                />
                <p className="text-[12.5px] font-medium leading-none">
                  {switching ? "Switching" : connected ? "Live Desk" : "Reconnecting"}
                </p>
              </div>
              <p className="mt-1 text-[11px] tabular-nums text-[#8C8581]">
                {underlying} · {lastTs ? `${ageMs}ms` : "—"}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1520px] space-y-5 p-5 md:p-6">
        {/* Non-intrusive NSE MCP status / fallback alert (only shown when active or errored) */}
        {(mcp.isStreamingLive || mcp.fallbackActive || mcp.status === "connecting") && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-xs ${
              mcp.fallbackActive
                ? "border-amber-500/35 bg-amber-500/10 text-amber-200"
                : mcp.isStreamingLive
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                  : "border-[#3B82F6]/35 bg-[#1D63FF]/10 text-[#93C5FD]"
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  mcp.fallbackActive
                    ? "bg-amber-400"
                    : mcp.isStreamingLive
                      ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                      : "bg-[#38BDF8] animate-pulse"
                }`}
              />
              <span>
                {mcp.fallbackActive
                  ? `MCP disconnected (${mcp.fallbackReason || "error"}) — gracefully showing primary feed.`
                  : mcp.isStreamingLive
                    ? `NSE Live Data MCP active (${mcp.liveState.server_name || "Connected"} · ${mcp.liveState.last_latency_ms ?? "—"}ms).`
                    : "Connecting to NSE Live Data MCP server…"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMcpSettingsOpen(true)}
              className="font-mono text-[11px] font-semibold underline-offset-2 hover:underline"
            >
              Manage MCP
            </button>
          </div>
        )}

        {/* 2. Sub-Header Ticker / Quick-Metrics Bar + Symbol Search */}
      <div
        className={`flex flex-col gap-4 lg:flex-row lg:items-center`}
      >
          <div
            className={`flex flex-1 flex-wrap items-center justify-between gap-4 rounded-xl border px-5 py-3 tabular-nums ${
              isDark
                ? "border-[rgba(255,225,210,0.08)] bg-[#141110]"
                : "border-[rgba(15,23,42,0.08)] bg-white shadow-[0_2px_12px_rgba(15,23,42,0.03)]"
            }`}
          >
            <TickerItem
              label={underlying}
              value={spot ? spot.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—"}
              trend={`${spotDelta.up ? "+" : ""}${spotDelta.pct.toFixed(2)}%`}
              positive={spotDelta.up}
            />
            <TickerDivider isDark={isDark} />
            <TickerItem
              label="Confidence"
              value={`${confPct}%`}
              trend={prediction?.side ?? "FLAT"}
              positive={prediction?.side !== "SELL"}
            />
            <TickerDivider isDark={isDark} />
            <TickerItem
              label="PCR OI"
              value={metrics?.pcr_oi?.toFixed(2) ?? "—"}
              positive={(metrics?.pcr_oi ?? 1) >= 1}
            />
            <TickerDivider isDark={isDark} />
            <TickerItem
              label="Max Pain"
              value={metrics?.max_pain != null ? String(metrics.max_pain) : "—"}
            />
            <TickerDivider isDark={isDark} />
            <TickerItem
              label="VWAP"
              value={metrics?.vwap?.toFixed(1) ?? "—"}
            />
            <TickerDivider isDark={isDark} />
            <TickerItem
              label="ATM IV"
              value={metrics ? `${(metrics.atm_iv * 100).toFixed(1)}%` : "—"}
            />
            <TickerDivider isDark={isDark} />
            <TickerItem
              label="Latency"
              value={lastTs ? `${ageMs}ms` : "—"}
            />
          </div>

          <div id="tour-search" className="w-full lg:w-[360px] lg:shrink-0">
            <SymbolSearch
              activeSymbol={underlying}
              onSelect={selectSymbol}
              disabled={switching}
            />
          </div>
        </div>

        {/* 3. Primary KPI Row — 3 Equal-Height Cards with 3D Perspective Hover Tilt */}
        <section className="grid gap-5 md:grid-cols-3">
          {/* Card 1: Stepped Area / Bar Chart (Live Spot Momentum) */}
          <Tilt3DCard maxTilt={5} className="h-full">
            <MDiv
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className={`${cardSurface} flex h-full flex-col justify-between p-5`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium text-[#8C8581]">
                    Spot Price · {underlying}
                  </p>
                  <p className="mt-1.5 text-[30px] font-bold leading-none tracking-[-0.02em] tabular-nums">
                    {spot ? spot.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—"}
                  </p>
                </div>
                <TrendBadge
                  positive={spotDelta.up}
                  label={`${spotDelta.up ? "+" : ""}${spotDelta.pct.toFixed(2)}%`}
                />
              </div>

              <div className="mt-5 h-[112px] w-full">
                <SpotSteppedChart candles={candles} />
              </div>

              <div className="mt-2 flex items-center justify-between text-[12px] text-[#8C8581] tabular-nums">
                <span>{instrumentName}</span>
                <span>VWAP {metrics?.vwap?.toFixed(1) ?? "—"}</span>
              </div>
            </MDiv>
          </Tilt3DCard>

          {/* Card 2: Thick Rounded-Cap Radial / Donut Gauge (AI Confidence) */}
          <Tilt3DCard maxTilt={5} className="h-full">
            <MDiv
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className={`${cardSurface} flex h-full flex-col justify-between p-5`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium text-[#8C8581]">
                    AI Signal Confidence
                  </p>
                  <p className="mt-1 text-[12px] text-[#9E9691]">
                    {prediction?.headline || "Waiting for alignment"}
                  </p>
                </div>
                <TrendBadge
                  positive={prediction?.side !== "SELL"}
                  label={prediction?.side ?? "FLAT"}
                />
              </div>

              <div className="my-2 flex items-center justify-center">
                <ConfidenceDonutGauge
                  percent={confValue}
                  display={confPct === "—" ? "—" : `${confPct}%`}
                  sublabel={prediction?.rr_ratio ? `RR ${prediction.rr_ratio.toFixed(2)}` : "Risk Check"}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3 text-center text-[11px] tabular-nums">
                <div>
                  <span className="block text-[#8C8581]">Entry</span>
                  <span className="font-semibold text-[#FFF5F0]">
                    {prediction?.entry != null ? prediction.entry.toFixed(1) : "—"}
                  </span>
                </div>
                <div>
                  <span className="block text-[#8C8581]">SL</span>
                  <span className="font-semibold text-[#f87171]">
                    {prediction?.stop_loss != null ? prediction.stop_loss.toFixed(1) : "—"}
                  </span>
                </div>
                <div>
                  <span className="block text-[#8C8581]">Target</span>
                  <span className="font-semibold text-[#4ADE80]">
                    {prediction?.target != null ? prediction.target.toFixed(1) : "—"}
                  </span>
                </div>
              </div>
            </MDiv>
          </Tilt3DCard>

          {/* Card 3: Segmented Breakdown Bar (Option Chain OI Structure) */}
          <Tilt3DCard maxTilt={5} className="h-full">
            <MDiv
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className={`${cardSurface} flex h-full flex-col justify-between p-5`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium text-[#8C8581]">
                    OI Structure · {underlying}
                  </p>
                  <p className="mt-1.5 text-[30px] font-bold leading-none tracking-[-0.02em] tabular-nums">
                    {metrics?.pcr_oi?.toFixed(2) ?? "—"}
                    <span className="ml-2 text-[13px] font-medium text-[#8C8581]">
                      PCR OI
                    </span>
                  </p>
                </div>
                <TrendBadge
                  positive={(metrics?.pcr_oi ?? 1) >= 1}
                  label={metrics?.max_pain != null ? `MP ${metrics.max_pain}` : "Live"}
                />
              </div>

              <div className="my-5 space-y-3">
                <div className="flex h-5 w-full overflow-hidden rounded-lg bg-white/[0.06] p-0.5 gap-0.5">
                  <div
                    className="h-full rounded-l-[6px] bg-[#2563EB] transition-[width] duration-500"
                    style={{ width: `${Math.max(4, oiSplit.cePct)}%` }}
                    title="Call OI"
                  />
                  <div
                    className="h-full bg-[#0E3B9E] transition-[width] duration-500"
                    style={{ width: `${Math.max(4, oiSplit.pePct)}%` }}
                    title="Put OI"
                  />
                  <div
                    className="h-full rounded-r-[6px] bg-[#38BDF8] transition-[width] duration-500"
                    style={{ width: `${Math.max(4, oiSplit.freshPct)}%` }}
                    title="OI Change"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3 text-[12px] tabular-nums">
                  <div>
                    <span className="flex items-center gap-1.5 text-[#94A3B8]">
                      <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                      Call OI
                    </span>
                    <p className="mt-1 font-semibold text-white">
                      {fmtCompact(oiSplit.ceOi)}
                    </p>
                  </div>
                  <div>
                    <span className="flex items-center gap-1.5 text-[#94A3B8]">
                      <span className="h-2 w-2 rounded-full bg-[#0E3B9E]" />
                      Put OI
                    </span>
                    <p className="mt-1 font-semibold text-white">
                      {fmtCompact(oiSplit.peOi)}
                    </p>
                  </div>
                  <div>
                    <span className="flex items-center gap-1.5 text-[#94A3B8]">
                      <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                      ΔOI Add
                    </span>
                    <p className="mt-1 font-semibold text-[#38BDF8]">
                      {fmtCompact(oiSplit.freshTotal)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-[12px] text-[#8C8581] tabular-nums">
                <span>ATM IV {metrics ? `${(metrics.atm_iv * 100).toFixed(1)}%` : "—"}</span>
                <span>Strikes {chain.length ? Math.round(chain.length / 2) : 0}</span>
              </div>
            </MDiv>
          </Tilt3DCard>
        </section>

        {/* Execution Plan + Live Price Chart */}
        <section className="grid gap-5 xl:grid-cols-12">
          <div id="tour-execution" className="xl:col-span-5">
            <LiveTradePlan
              prediction={prediction}
              underlying={underlying}
              spot={spot}
            />
          </div>
          <div id="tour-chart" className="xl:col-span-7">
            <LiveChartComponent
              candles={candles}
              prediction={prediction}
              height={390}
              isDark={isDark}
            />
          </div>
        </section>

        {/* 4. Secondary Content Row — Asymmetric 65% Left / 35% Right */}
        <section className="grid gap-5 lg:grid-cols-[minmax(0,65%)_minmax(0,35%)]">
          <div id="tour-chain" className="h-[420px]">
            <OptionChainTable chain={chain} metrics={metrics} spot={spot} />
          </div>
          <div id="tour-signals" className="h-[420px]">
            <SignalFeed signals={signals} />
          </div>
        </section>
      </main>

      <McpSettingsModal
        open={mcpSettingsOpen}
        isDark={isDark}
        activeSymbol={underlying}
        config={mcp.config}
        liveState={mcp.liveState}
        onClose={() => setMcpSettingsOpen(false)}
        onUpdated={mcp.applyConfigUpdate}
      />
    </div>
    </MotionConfig>
  );
}

function TickerItem({
  label,
  value,
  trend,
  positive = true,
}: {
  label: string;
  value: string;
  trend?: string;
  positive?: boolean;
}) {
  return (
    <div className="min-w-[82px]">
      <p className="text-[11px] font-medium text-[#8C8581]">{label}</p>
      <div className="mt-0.5 flex items-baseline gap-2">
        <span className="text-[14px] font-semibold tabular-nums">{value}</span>
        {trend && (
          <span
            className={`text-[11px] font-medium tabular-nums ${
              positive ? "text-[#4ADE80]" : "text-[#f87171]"
            }`}
          >
            {positive ? "↑" : "↓"} {trend}
          </span>
        )}
      </div>
    </div>
  );
}

function TickerDivider({ isDark }: { isDark: boolean }) {
  return (
    <span
      className={`hidden h-7 w-px xl:block ${
        isDark ? "bg-white/[0.07]" : "bg-black/10"
      }`}
    />
  );
}

function TrendBadge({ positive, label }: { positive: boolean; label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium tabular-nums text-[#FFF5F0]">
      <span className={positive ? "text-[#4ADE80]" : "text-[#FF6B4A]"}>
        {positive ? "↑" : "↓"}
      </span>
      {label}
    </span>
  );
}

function SpotSteppedChart({
  candles,
}: {
  candles: ReturnType<typeof useMarketWebSocket>["candles"];
}) {
  const pts = candles.slice(-28);
  const vals = pts.length > 0 ? pts.map((c) => c.close) : [1, 1.01, 1, 1.02, 1.015, 1.03];
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const W = 320;
  const H = 110;

  let stepPath = "";
  const coords = vals.map((v, i) => {
    const x = (i / Math.max(vals.length - 1, 1)) * W;
    const y = H - 8 - ((v - min) / span) * (H - 18);
    return { x, y };
  });

  coords.forEach((p, i) => {
    if (i === 0) {
      stepPath += `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    } else {
      stepPath += ` H ${p.x.toFixed(1)} V ${p.y.toFixed(1)}`;
    }
  });
  const areaPath = `${stepPath} V ${H} H 0 Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id="coralAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.5" />
          <stop offset="60%" stopColor="#0E3B9E" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#0A2472" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#coralAreaGrad)" />
      <path
        d={stepPath}
        fill="none"
        stroke="#38BDF8"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ConfidenceDonutGauge({
  percent,
  display,
  sublabel,
}: {
  percent: number;
  display: string;
  sublabel: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent || 0));
  const r = 46;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (clamped / 100) * c;

  return (
    <div className="relative flex h-[126px] w-[126px] items-center justify-center">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="coralGaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1D63FF" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="currentColor"
          className="amogh-gauge-track text-white/[0.08]"
          strokeWidth="12"
        />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="url(#coralGaugeGrad)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[28px] font-bold leading-none tabular-nums text-white">
          {display}
        </span>
        <span className="mt-1 text-[10.5px] font-medium tracking-[0.01em] text-[#8C8581]">
          {sublabel}
        </span>
      </div>
    </div>
  );
}

function fmtCompact(n: number) {
  if (!n || Number.isNaN(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}
