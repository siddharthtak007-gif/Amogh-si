"use client";

import { useMemo, useState } from "react";
import {
  TERMINAL_TIME_SLOTS,
  formatShortPrice,
  selectHeroCards,
  type TerminalStock,
} from "@/lib/advance/terminal";

interface Props {
  universe: TerminalStock[];
  searchQuery: string;
  selectedSymbol: string | null;
  onSelectStock: (stock: TerminalStock) => void;
}

interface TooltipState {
  stock: TerminalStock;
  x: number;
  y: number;
}

function hashNum(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function matchesSearch(stock: TerminalStock, q: string): boolean {
  if (!q) return true;
  return (
    stock.symbol.includes(q) ||
    stock.display_symbol.includes(q) ||
    stock.name.toUpperCase().includes(q) ||
    stock.sector.toUpperCase().includes(q) ||
    stock.build_up.toUpperCase().includes(q)
  );
}

export default function FlowSpineTreemap({
  universe,
  searchQuery,
  selectedSymbol,
  onSelectStock,
}: Props) {
  const [hoveredSymbol, setHoveredSymbol] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const normalizedQuery = searchQuery.trim().toUpperCase();

  const { bullHeroes, bearHeroes, bullTiles, bearTiles, flowLines, spineBull, spineBear } =
    useMemo(() => {
      const { bullHeroes: bHero, bearHeroes: rHero } = selectHeroCards(universe);
      const heroSet = new Set([...bHero, ...rHero].map((s) => s.symbol));

      const bullSorted = universe
        .filter((s) => s.pct_change >= 0)
        .sort((a, b) => b.pct_change - a.pct_change || b.flow_cr - a.flow_cr);
      const bearSorted = universe
        .filter((s) => s.pct_change < 0)
        .sort((a, b) => a.pct_change - b.pct_change || b.flow_cr - a.flow_cr);

      // Dense treemap tiles excluding the 6 hero cards so every card has a unique slot
      const bTiles = bullSorted.filter((s) => !heroSet.has(s.symbol)).slice(0, 24);
      const rTiles = bearSorted.filter((s) => !heroSet.has(s.symbol)).slice(0, 28);

      // Zone 1 flow curves: include all 6 heroes + top movers for rich diverging fan
      const linePool: TerminalStock[] = [];
      const seenLine = new Set<string>();
      for (const s of [...bHero, ...rHero, ...bullSorted.slice(0, 20), ...bearSorted.slice(0, 26)]) {
        if (!seenLine.has(s.symbol)) {
          seenLine.add(s.symbol);
          linePool.push(s);
        }
      }

      // Zone 2 spine histogram: 14 green depth bins (top) + 14 red depth bins (bottom)
      const mkBins = (list: TerminalStock[], count: number, isBull: boolean) => {
        const bins: Array<{ idx: number; pct: number; weight: number; label: string }> = [];
        for (let i = 0; i < count; i += 1) {
          const item = list[i];
          const raw = item ? Math.min(1, Math.abs(item.pct_change) / 4.8) : 0.16 + (count - i) / (count * 2.2);
          bins.push({
            idx: i,
            pct: Number((raw * 100).toFixed(0)),
            weight: Math.max(0.14, raw),
            label: item ? item.display_symbol : isBull ? `B${i + 1}` : `S${i + 1}`,
          });
        }
        return bins;
      };

      return {
        bullHeroes: bHero,
        bearHeroes: rHero,
        bullTiles: bTiles,
        bearTiles: rTiles,
        flowLines: linePool,
        spineBull: mkBins(bullSorted, 14, true),
        spineBear: mkBins(bearSorted, 14, false),
      };
    }, [universe]);

  const activeHover = hoveredSymbol;

  return (
    <div className="grid min-h-[calc(100vh-46px)] w-full grid-cols-1 gap-px bg-white/[0.10] lg:grid-cols-[minmax(300px,31%)_86px_minmax(0,1fr)]">
      {/* ══════════════════ ZONE 1: LEFT TIME-INDEXED FLOW CANVAS ══════════════════ */}
      <section className="relative flex min-h-[380px] flex-col bg-[#03050A]/90 lg:min-h-0">
        <div className="flex items-center justify-between border-b border-white/[0.10] px-3 py-1.5 text-[10px] font-medium tracking-[0.12em]">
          <span className="font-semibold text-[#38BDF8]">ORDER-BLOCK FLOW</span>
          <span className="text-[#94A3B8] tabular-nums">10:00 — 15:00 IST</span>
        </div>

        <div
          className="relative flex-1 overflow-hidden"
          onMouseLeave={() => {
            setHoveredSymbol(null);
            setTooltip(null);
          }}
        >
          <FlowSplineCanvas
            lines={flowLines}
            hoveredSymbol={activeHover}
            selectedSymbol={selectedSymbol}
            query={normalizedQuery}
            onHover={(stock, evt) => {
              if (!stock || !evt) {
                setHoveredSymbol(null);
                setTooltip(null);
                return;
              }
              const rect = evt.currentTarget.ownerSVGElement?.getBoundingClientRect();
              setHoveredSymbol(stock.symbol);
              setTooltip({
                stock,
                x: rect ? evt.clientX - rect.left : 120,
                y: rect ? evt.clientY - rect.top : 120,
              });
            }}
            onSelect={onSelectStock}
          />

          {/* Floating Dark Tooltip on Hover */}
          {tooltip && (
            <div
              className="pointer-events-none absolute z-20 w-[196px] rounded-[2px] border border-[#2a384c] bg-[#070b10]/95 p-2 font-mono text-[10px] shadow-[0_8px_28px_rgba(0,0,0,0.85)]"
              style={{
                left: Math.min(Math.max(tooltip.x + 12, 8), 220),
                top: Math.max(8, tooltip.y - 68),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white">{tooltip.stock.display_symbol}</span>
                <span
                  className={`font-bold tabular-nums ${
                    tooltip.stock.pct_change >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {tooltip.stock.pct_change >= 0 ? "+" : ""}
                  {tooltip.stock.pct_change.toFixed(2)}%
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-slate-400">
                <span>{tooltip.stock.sector}</span>
                <span className="tabular-nums text-slate-300">{tooltip.stock.time_slot}</span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1 border-t border-[#18202c] pt-1 text-[9px]">
                <span className="text-slate-500">
                  FLOW{" "}
                  <b className={tooltip.stock.pct_change >= 0 ? "text-emerald-300" : "text-rose-300"}>
                    ₹{tooltip.stock.flow_cr.toFixed(0)}Cr
                  </b>
                </span>
                <span className="text-right text-slate-500">
                  OI <b className="text-slate-200">{tooltip.stock.oi_display}</b>
                </span>
                <span className="col-span-2 text-slate-400">{tooltip.stock.build_up}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ══════════════════ ZONE 2: CENTER SPINE HISTOGRAM & CONNECTORS ══════════════════ */}
      <section className="relative hidden flex-col bg-[#050811]/90 lg:flex">
        <div className="flex items-center justify-center border-b border-white/[0.10] px-1 py-1.5 text-[9px] font-semibold tracking-[0.12em] text-[#94A3B8]">
          DEPTH
        </div>
        <CenterSpine
          bullBins={spineBull}
          bearBins={spineBear}
          hasHover={Boolean(activeHover)}
        />
      </section>

      {/* ══════════════════ ZONE 3: RIGHT TREEMAP + HERO COLUMN ══════════════════ */}
      <section className="flex min-w-0 flex-col bg-[#03050A]/90">
        <div className="flex items-center justify-between border-b border-white/[0.10] px-3 py-1.5 text-[10px] font-medium tracking-[0.12em]">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-[#38BDF8]">BREADTH MATRIX</span>
            <span className="text-[9px] text-[#4ADE80]">▲ BULLISH</span>
            <span className="text-[9px] text-[#FF6B4A]">▼ BEARISH</span>
          </div>
          <span className="text-[9px] text-[#94A3B8]">CLICK ANY TILE → ORDER-BLOCK CHART</span>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-px bg-white/[0.10] xl:grid-cols-[minmax(0,1fr)_286px]">
          {/* Earlier sub-columns: dense rectangular treemap tiles grouped Bullish (top) / Bearish (bottom) */}
          <div className="flex flex-col gap-px bg-white/[0.10]">
            {/* BULLISH GROUP (TOP) */}
            <div className="flex flex-1 flex-col bg-[#050811]/88 p-1.5">
              <div className="mb-1 flex items-center justify-between px-0.5 font-mono text-[9px] tracking-[0.12em]">
                <span className="font-semibold text-emerald-400">BULLISH ACCUMULATION</span>
                <span className="tabular-nums text-emerald-300/70">{bullTiles.length} TILES</span>
              </div>
              <div className="grid flex-1 auto-rows-[minmax(44px,1fr)] grid-cols-2 gap-[2px] sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-5">
                {bullTiles.map((stock, idx) => (
                  <TreemapTile
                    key={stock.symbol}
                    stock={stock}
                    spanWide={idx < 2}
                    active={selectedSymbol === stock.symbol}
                    hovered={activeHover === stock.symbol}
                    dimmed={
                      (activeHover !== null && activeHover !== stock.symbol) ||
                      (normalizedQuery !== "" && !matchesSearch(stock, normalizedQuery))
                    }
                    onHover={setHoveredSymbol}
                    onClick={() => onSelectStock(stock)}
                  />
                ))}
              </div>
            </div>

            {/* BEARISH GROUP (BOTTOM) */}
            <div className="flex flex-[1.15] flex-col bg-[#050811]/88 p-1.5">
              <div className="mb-1 flex items-center justify-between px-0.5 font-mono text-[9px] tracking-[0.12em]">
                <span className="font-semibold text-rose-400">BEARISH DISTRIBUTION</span>
                <span className="tabular-nums text-rose-300/70">{bearTiles.length} TILES</span>
              </div>
              <div className="grid flex-1 auto-rows-[minmax(42px,1fr)] grid-cols-2 gap-[2px] sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-5">
                {bearTiles.map((stock, idx) => (
                  <TreemapTile
                    key={stock.symbol}
                    stock={stock}
                    spanWide={idx < 2}
                    active={selectedSymbol === stock.symbol}
                    hovered={activeHover === stock.symbol}
                    dimmed={
                      (activeHover !== null && activeHover !== stock.symbol) ||
                      (normalizedQuery !== "" && !matchesSearch(stock, normalizedQuery))
                    }
                    onHover={setHoveredSymbol}
                    onClick={() => onSelectStock(stock)}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Rightmost HERO Column: 6 Large Cards (FORTIS, ICICI, UNOMINDA, FORCEMOT, TATAELXSI, CROMPTON) */}
          <aside className="flex flex-col gap-px bg-white/[0.10]">
            <div className="flex flex-1 flex-col gap-[2px] bg-[#060d1f]/90 p-1.5">
              <div className="px-0.5 text-[9px] font-semibold tracking-[0.12em] text-[#38BDF8]">
                HERO · DEMAND
              </div>
              {bullHeroes.map((stock) => (
                <HeroStockCard
                  key={stock.symbol}
                  stock={stock}
                  tone="BULL"
                  active={selectedSymbol === stock.symbol}
                  hovered={activeHover === stock.symbol}
                  dimmed={
                    (activeHover !== null && activeHover !== stock.symbol) ||
                    (normalizedQuery !== "" && !matchesSearch(stock, normalizedQuery))
                  }
                  onHover={setHoveredSymbol}
                  onClick={() => onSelectStock(stock)}
                />
              ))}
            </div>

            <div className="flex flex-1 flex-col gap-[2px] bg-[#060d1f]/90 p-1.5">
              <div className="px-0.5 text-[9px] font-semibold tracking-[0.12em] text-[#38BDF8]">
                HERO · SUPPLY
              </div>
              {bearHeroes.map((stock) => (
                <HeroStockCard
                  key={stock.symbol}
                  stock={stock}
                  tone="BEAR"
                  active={selectedSymbol === stock.symbol}
                  hovered={activeHover === stock.symbol}
                  dimmed={
                    (activeHover !== null && activeHover !== stock.symbol) ||
                    (normalizedQuery !== "" && !matchesSearch(stock, normalizedQuery))
                  }
                  onHover={setHoveredSymbol}
                  onClick={() => onSelectStock(stock)}
                />
              ))}
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}

/* ───────────────────────── Zone 1 SVG Spline Canvas ───────────────────────── */
function FlowSplineCanvas({
  lines,
  hoveredSymbol,
  selectedSymbol,
  query,
  onHover,
  onSelect,
}: {
  lines: TerminalStock[];
  hoveredSymbol: string | null;
  selectedSymbol: string | null;
  query: string;
  onHover: (stock: TerminalStock | null, evt: React.MouseEvent<SVGPathElement> | null) => void;
  onSelect: (stock: TerminalStock) => void;
}) {
  const W = 440;
  const H = 620;
  const padL = 16;
  const padR = 8;
  const padT = 18;
  const padB = 14;
  const originX = padL;
  const midY = (padT + (H - padB)) / 2;
  const plotW = W - padL - padR;
  const halfH = midY - padT - 10;

  const paths = useMemo(() => {
    const bull = lines.filter((s) => s.pct_change >= 0);
    const bear = lines.filter((s) => s.pct_change < 0);

    const build = (list: TerminalStock[], dir: 1 | -1) =>
      list.map((stock, idx) => {
        const frac = list.length > 1 ? idx / (list.length - 1) : 0.5;
        const mag = Math.min(1, Math.max(0.16, Math.abs(stock.pct_change) / 4.2));
        const jitter = (hashNum(stock.symbol) - 0.5) * 18;
        const endY = midY - dir * (22 + (0.28 + mag * 0.72) * (halfH - 22) * (0.45 + frac * 0.55));
        const slotIdx = Math.max(0, TERMINAL_TIME_SLOTS.indexOf(stock.time_slot as typeof TERMINAL_TIME_SLOTS[number]));
        const inflectionX = originX + plotW * (0.22 + (slotIdx / TERMINAL_TIME_SLOTS.length) * 0.42);
        const c1x = originX + plotW * 0.24;
        const c1y = midY - dir * (8 + mag * 26) + jitter * 0.2;
        const c2x = Math.min(W - padR - 20, inflectionX + 65);
        const c2y = endY + dir * (12 + jitter * 0.35);
        const d = `M ${originX} ${midY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${W - padR} ${endY}`;
        return {
          stock,
          d,
          endY,
          isBull: dir === 1,
          strokeW: stock.is_top_setup ? 2.1 : 0.9 + mag * 0.75,
        };
      });

    return [...build(bull, 1), ...build(bear, -1)];
  }, [lines, midY, halfH, originX, plotW]);

  const xTicks = ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00"];

  return (
    <div className="flex h-full w-full flex-col">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="min-h-0 w-full flex-1 select-none"
        preserveAspectRatio="none"
        role="img"
        aria-label="Diverging Order-Block breadth splines 10:00 to 15:00"
      >
        <defs>
          <filter id="ob-glow-bull" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="ob-glow-bear" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="bull-line-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#14532d" stopOpacity="0.45" />
            <stop offset="45%" stopColor="#10b981" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#4ade80" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="bear-line-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#7f1d1d" stopOpacity="0.45" />
            <stop offset="45%" stopColor="#f43f5e" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#fb7185" stopOpacity="1" />
          </linearGradient>
        </defs>

        {/* Subtle hairline horizontal & vertical grid */}
        {[0.2, 0.4, 0.6, 0.8].map((f) => (
          <line
            key={`hg-u-${f}`}
            x1={padL}
            x2={W - padR}
            y1={midY - halfH * f}
            y2={midY - halfH * f}
            stroke="#111822"
            strokeWidth="1"
          />
        ))}
        {[0.2, 0.4, 0.6, 0.8].map((f) => (
          <line
            key={`hg-d-${f}`}
            x1={padL}
            x2={W - padR}
            y1={midY + halfH * f}
            y2={midY + halfH * f}
            stroke="#111822"
            strokeWidth="1"
          />
        ))}
        {xTicks.map((label, i) => {
          const x = padL + (i / (xTicks.length - 1)) * plotW;
          return (
            <line
              key={label}
              x1={x}
              x2={x}
              y1={padT}
              y2={H - padB}
              stroke="#101720"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          );
        })}

        {/* Central origin baseline */}
        <line
          x1={padL}
          x2={W - padR}
          y1={midY}
          y2={midY}
          stroke="#273446"
          strokeWidth="1"
        />
        <circle cx={originX} cy={midY} r="3.5" fill="#cbd5e1" />
        <circle cx={originX} cy={midY} r="8" fill="#38bdf8" fillOpacity="0.14" />

        {/* Diverging splines */}
        {paths.map(({ stock, d, endY, isBull, strokeW }) => {
          const isHover = hoveredSymbol === stock.symbol;
          const isSelected = selectedSymbol === stock.symbol;
          const matchQ = matchesSearch(stock, query);
          const dimByHover = hoveredSymbol !== null && !isHover;
          const dimByQuery = query !== "" && !matchQ;
          const opacity = isHover || isSelected ? 1 : dimByHover || dimByQuery ? 0.1 : stock.is_top_setup ? 0.92 : 0.42;

          return (
            <g key={stock.symbol}>
              <path
                d={d}
                fill="none"
                stroke={isBull ? "url(#bull-line-grad)" : "url(#bear-line-grad)"}
                strokeWidth={isHover || isSelected ? strokeW + 1.3 : strokeW}
                strokeOpacity={opacity}
                filter={isHover || isSelected || stock.is_top_setup ? (isBull ? "url(#ob-glow-bull)" : "url(#ob-glow-bear)") : undefined}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={(e) => onHover(stock, e)}
                onMouseMove={(e) => onHover(stock, e)}
                onClick={() => onSelect(stock)}
              />
              {(isHover || isSelected || (stock.is_top_setup && !dimByHover && !dimByQuery)) && (
                <circle
                  cx={W - padR}
                  cy={endY}
                  r={isHover || isSelected ? 3.5 : 2.1}
                  fill={isBull ? "#4ade80" : "#fb7185"}
                />
              )}
            </g>
          );
        })}
      </svg>
      <div className="flex items-center justify-between border-t border-[#141b24] px-3 py-1 font-mono text-[9.5px] tabular-nums text-slate-500">
        {xTicks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Zone 2 Center Spine ───────────────────────── */
function CenterSpine({
  bullBins,
  bearBins,
  hasHover,
}: {
  bullBins: Array<{ idx: number; pct: number; weight: number; label: string }>;
  bearBins: Array<{ idx: number; pct: number; weight: number; label: string }>;
  hasHover: boolean;
}) {
  const W = 86;
  const H = 620;
  const midY = H / 2;
  const spineX = 34;
  const rowH = (midY - 22) / bullBins.length;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-full w-full flex-1"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Center midline */}
      <line x1="0" x2={W} y1={midY} y2={midY} stroke="#243142" strokeWidth="1" />
      <line x1={spineX} x2={spineX} y1="12" y2={H - 12} stroke="#1a2431" strokeWidth="1" />

      {/* Upper Green Histogram + Connectors to Zone 3 */}
      {bullBins.map((bin, i) => {
        const y = midY - 12 - i * rowH;
        const barW = Math.max(6, bin.weight * 26);
        const targetY = 18 + (bullBins.length - 1 - i) * ((midY - 28) / bullBins.length);
        return (
          <g key={`sb-${bin.idx}`} opacity={hasHover ? 0.55 : 0.92}>
            <rect
              x={spineX - barW}
              y={y - 4.5}
              width={barW}
              height={7}
              rx={1}
              fill="#22c55e"
              fillOpacity={0.35 + bin.weight * 0.55}
            />
            <path
              d={`M ${spineX} ${y - 1} C ${spineX + 24} ${y - 1}, ${W - 24} ${targetY}, ${W} ${targetY}`}
              fill="none"
              stroke="#22c55e"
              strokeOpacity={0.18 + bin.weight * 0.28}
              strokeWidth="1"
            />
          </g>
        );
      })}

      {/* Lower Red Histogram + Connectors to Zone 3 */}
      {bearBins.map((bin, i) => {
        const y = midY + 12 + i * rowH;
        const barW = Math.max(6, bin.weight * 26);
        const targetY = midY + 18 + i * ((midY - 28) / bearBins.length);
        return (
          <g key={`sr-${bin.idx}`} opacity={hasHover ? 0.55 : 0.92}>
            <rect
              x={spineX - barW}
              y={y - 3.5}
              width={barW}
              height={7}
              rx={1}
              fill="#f43f5e"
              fillOpacity={0.35 + bin.weight * 0.55}
            />
            <path
              d={`M ${spineX} ${y} C ${spineX + 24} ${y}, ${W - 24} ${targetY}, ${W} ${targetY}`}
              fill="none"
              stroke="#f43f5e"
              strokeOpacity={0.18 + bin.weight * 0.28}
              strokeWidth="1"
            />
          </g>
        );
      })}
    </svg>
  );
}

/* ───────────────────────── Zone 3 Dense Treemap Tile ───────────────────────── */
function TreemapTile({
  stock,
  spanWide,
  active,
  hovered,
  dimmed,
  onHover,
  onClick,
}: {
  stock: TerminalStock;
  spanWide: boolean;
  active: boolean;
  hovered: boolean;
  dimmed: boolean;
  onHover: (symbol: string | null) => void;
  onClick: () => void;
}) {
  const isBull = stock.pct_change >= 0;
  const intensity = Math.min(1, Math.abs(stock.pct_change) / 4.2);

  const bgStyle = isBull
    ? { backgroundColor: `rgba(16, 185, 129, ${(0.06 + intensity * 0.17).toFixed(3)})` }
    : { backgroundColor: `rgba(244, 63, 94, ${(0.06 + intensity * 0.17).toFixed(3)})` };

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => onHover(stock.symbol)}
      onMouseLeave={() => onHover(null)}
      style={bgStyle}
      className={`group flex flex-col justify-between rounded-[1px] border p-1.5 text-left font-mono transition-all duration-100 ${
        spanWide ? "sm:col-span-2" : ""
      } ${
        active
          ? "border-cyan-400 ring-1 ring-cyan-400/50"
          : hovered
            ? isBull
              ? "border-emerald-300"
              : "border-rose-300"
            : isBull
              ? "border-emerald-500/20 hover:border-emerald-400/70"
              : "border-rose-500/20 hover:border-rose-400/70"
      } ${dimmed ? "opacity-30" : "opacity-100"}`}
    >
      <div className="flex w-full items-center justify-between gap-1">
        <span className="truncate text-[10.5px] font-bold leading-none text-white group-hover:text-cyan-200">
          {stock.display_symbol}
        </span>
        <span
          className={`shrink-0 text-[10px] font-bold leading-none tabular-nums ${
            isBull ? "text-emerald-300" : "text-rose-300"
          }`}
        >
          {stock.pct_change >= 0 ? "+" : ""}
          {stock.pct_change.toFixed(1)}%
        </span>
      </div>
      <div className="mt-1.5 flex w-full items-center justify-between gap-1 text-[8.5px] leading-none">
        <span
          className={`truncate uppercase tracking-[0.06em] ${
            isBull ? "text-emerald-200/75" : "text-rose-200/75"
          }`}
        >
          {stock.build_up}
        </span>
        <span className="tabular-nums text-slate-400">
          {stock.volume_ratio.toFixed(1)}x
        </span>
      </div>
    </button>
  );
}

/* ───────────────────────── Zone 3 Rightmost Hero Card ───────────────────────── */
function HeroStockCard({
  stock,
  tone,
  active,
  hovered,
  dimmed,
  onHover,
  onClick,
}: {
  stock: TerminalStock;
  tone: "BULL" | "BEAR";
  active: boolean;
  hovered: boolean;
  dimmed: boolean;
  onHover: (symbol: string | null) => void;
  onClick: () => void;
}) {
  const isBull = tone === "BULL";
  const pct = stock.pct_change;
  const stroke = isBull ? "#22c55e" : "#f43f5e";

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => onHover(stock.symbol)}
      onMouseLeave={() => onHover(null)}
      className={`group flex flex-1 flex-col justify-between rounded-[2px] border p-2 text-left font-mono transition-all duration-100 ${
        isBull
          ? "bg-gradient-to-br from-emerald-500/[0.09] via-[#070c11] to-[#05080b]"
          : "bg-gradient-to-br from-rose-500/[0.09] via-[#0c0709] to-[#05080b]"
      } ${
        active
          ? "border-cyan-400 ring-1 ring-cyan-400/50"
          : hovered
            ? isBull
              ? "border-emerald-300"
              : "border-rose-300"
            : isBull
              ? "border-emerald-500/30 hover:border-emerald-400"
              : "border-rose-500/30 hover:border-rose-400"
      } ${dimmed ? "opacity-35" : "opacity-100"}`}
    >
      {/* Top row: Ticker + % + LTP */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-bold tracking-[0.04em] text-white group-hover:text-cyan-200">
              {stock.display_symbol}
            </span>
            <span
              className={`rounded-[1px] px-1 py-0.5 text-[9px] font-bold leading-none tabular-nums ${
                pct >= 0
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-rose-500/20 text-rose-300"
              }`}
            >
              {pct >= 0 ? "+" : ""}
              {pct.toFixed(2)}%
            </span>
          </div>
          <p className="mt-0.5 text-[9px] uppercase tracking-[0.06em] text-slate-500">
            {stock.build_up} · {stock.sector}
          </p>
        </div>

        <div className="text-right">
          <p className="text-[12px] font-bold leading-none tabular-nums text-white">
            ₹{formatShortPrice(stock.ltp)}
          </p>
          <p className="mt-0.5 text-[8.5px] tracking-[0.08em] text-slate-500">LTP</p>
        </div>
      </div>

      {/* Mini Sparkline */}
      <div className="my-1.5 h-[22px] w-full">
        <MiniSparkline values={stock.sparkline} color={stroke} id={stock.symbol} />
      </div>

      {/* Zone + Risk + R:R Telemetry */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-white/[0.06] pt-1.5 text-[9px] leading-tight">
        <div>
          <span className="block text-[8px] tracking-[0.08em] text-slate-500">
            SUPPORT 1 ZONE
          </span>
          <span className="font-semibold tabular-nums text-emerald-300">
            {formatShortPrice(stock.support_zone[0])}–{formatShortPrice(stock.support_zone[1])}
          </span>
        </div>
        <div className="text-right">
          <span className="block text-[8px] tracking-[0.08em] text-slate-500">
            RESISTANCE 1
          </span>
          <span className="font-semibold tabular-nums text-rose-300">
            ₹{formatShortPrice(stock.resistance_1)}
          </span>
        </div>
        <div>
          <span className="text-slate-500">RISK </span>
          <span className="font-semibold tabular-nums text-amber-300">
            {stock.risk_pct.toFixed(2)}%
          </span>
        </div>
        <div className="text-right">
          <span className="text-slate-500">R:R </span>
          <span className="font-bold tabular-nums text-cyan-300">
            1:{stock.rr_ratio.toFixed(1)}
          </span>
        </div>
      </div>
    </button>
  );
}

function MiniSparkline({
  values,
  color,
  id,
}: {
  values: number[];
  color: string;
  id: string;
}) {
  const W = 200;
  const H = 22;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / Math.max(values.length - 1, 1)) * W;
    const y = H - 2 - ((v - min) / span) * (H - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `0,${H} ${pts.join(" ")} ${W},${H}`;
  const gradId = `spk-${id.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradId})`} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  );
}
