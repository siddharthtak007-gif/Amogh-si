"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchBreadthFlow } from "@/lib/advance/api";
import { buildTerminalUniverse, type TerminalStock } from "@/lib/advance/terminal";
import type { AdvanceSnapshot } from "@/types/advance";
import TerminalTopBar from "@/components/advance/TerminalTopBar";
import FlowSpineTreemap from "@/components/advance/FlowSpineTreemap";
import OrderBlockChartModal from "@/components/advance/OrderBlockChartModal";
import AiAnalystDrawer from "@/components/advance/AiAnalystDrawer";
import CopilotCockpit from "@/components/copilot/CopilotCockpit";
import { MotionConfig } from "@/components/motion/MotionPrimitives";

const LiveBlueAmbientBg = dynamic(
  () => import("@/components/ambient/LiveBlueAmbientBg"),
  { ssr: false }
);

interface Props {
  onExit: () => void;
}

/**
 * Isolated dark-mode F&O Order-Block Breadth & Flow Terminal UI.
 * Pure #050709 hairline terminal shell — zero SaaS hero/marketing sections.
 */
export default function AdvanceMode({ onExit }: Props) {
  const [snapshot, setSnapshot] = useState<AdvanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [analystSymbol, setAnalystSymbol] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"terminal" | "copilot">("terminal");

  const loadSnapshot = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const next = await fetchBreadthFlow();
      setSnapshot(next);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async (silent: boolean) => {
      if (!silent && active) setLoading(true);
      try {
        const next = await fetchBreadthFlow();
        if (active) setSnapshot(next);
      } finally {
        if (!silent && active) setLoading(false);
      }
    };
    void run(false);

    if (paused) {
      return () => {
        active = false;
      };
    }

    const timer = window.setInterval(() => {
      void run(true);
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [paused]);

  const universe = useMemo(() => buildTerminalUniverse(snapshot), [snapshot]);

  const matchCount = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    if (!q) return universe.length;
    return universe.filter(
      (s) =>
        s.symbol.includes(q) ||
        s.display_symbol.includes(q) ||
        s.name.toUpperCase().includes(q) ||
        s.sector.toUpperCase().includes(q) ||
        s.build_up.toUpperCase().includes(q)
    ).length;
  }, [universe, searchQuery]);

  const selectedMeta = useMemo(
    () => universe.find((s) => s.symbol === selectedSymbol) ?? null,
    [universe, selectedSymbol]
  );

  const drawerStocks = useMemo(() => {
    const priority = new Set<string>([
      "FORTIS",
      "ICICIBANK",
      "UNOMINDA",
      "FORCEMOT",
      "TATAELXSI",
      "CROMPTON",
    ]);
    if (analystSymbol) priority.add(analystSymbol);
    const out: TerminalStock[] = [];
    const seen = new Set<string>();
    for (const s of universe) {
      if (priority.has(s.symbol) && !seen.has(s.symbol)) {
        seen.add(s.symbol);
        out.push(s);
      }
    }
    for (const s of universe) {
      if (out.length >= 45) break;
      if (!seen.has(s.symbol)) {
        seen.add(s.symbol);
        out.push(s);
      }
    }
    return out;
  }, [universe, analystSymbol]);

  const gapRatePct = useMemo(() => {
    if (typeof snapshot?.gap_rate_pct === "number") return snapshot.gap_rate_pct;
    if (universe.length === 0) return 0;
    const avgAbs = universe.reduce((acc, s) => acc + Math.abs(s.pct_change), 0) / universe.length;
    return Number((avgAbs * 0.42).toFixed(2));
  }, [snapshot, universe]);

  const handleOpenStock = useCallback((stock: TerminalStock) => {
    setSelectedSymbol(stock.symbol);
    setAnalystSymbol(stock.symbol);
  }, []);

  const handleAskAnalyst = useCallback((sym: string) => {
    setAnalystSymbol(sym);
    setSelectedSymbol(null);
    setDrawerOpen(true);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative isolate min-h-screen w-full text-white antialiased"
        data-advance-mode="active"
      >
        <LiveBlueAmbientBg />
      {/* Top Bar: #050709 Search 212 stocks + F&O DATA / GAP RATE pills + BULLISH/BEARISH counters */}
      <TerminalTopBar
        breadth={snapshot?.breadth ?? null}
        source={snapshot?.source ?? "fallback"}
        gapRatePct={gapRatePct}
        lastUpdated={snapshot?.ts ?? 0}
        paused={paused}
        loading={loading}
        searchQuery={searchQuery}
        matchCount={matchCount}
        onSearchChange={setSearchQuery}
        onTogglePause={() => setPaused((p) => !p)}
        onRefresh={() => void loadSnapshot()}
        onOpenAnalyst={() => setDrawerOpen(true)}
        activeView={activeView}
        onChangeView={setActiveView}
        onExit={onExit}
      />

      {/* Unified 3-Zone Terminal OR Quant Co-Pilot Cockpit */}
      <main className="w-full">
        {activeView === "copilot" ? (
          <CopilotCockpit />
        ) : (
          <FlowSpineTreemap
            universe={universe}
            searchQuery={searchQuery}
            selectedSymbol={selectedSymbol}
            onSelectStock={handleOpenStock}
          />
        )}
      </main>

      {/* Interactive Order-Block Chart Modal (Stepped Intraday + OB Bands + VWAP + Volume + Telemetry) */}
      {selectedSymbol && (
        <OrderBlockChartModal
          symbol={selectedSymbol}
          meta={selectedMeta}
          onClose={() => setSelectedSymbol(null)}
          onAskAnalyst={handleAskAnalyst}
        />
      )}

        {/* Collapsible NSE MCP 5Y AI Analyst Drawer (closed by default) */}
        <AiAnalystDrawer
          open={drawerOpen}
          onToggle={() => setDrawerOpen((o) => !o)}
          focusSymbol={analystSymbol}
          availableStocks={drawerStocks}
        />
      </div>
    </MotionConfig>
  );
}
