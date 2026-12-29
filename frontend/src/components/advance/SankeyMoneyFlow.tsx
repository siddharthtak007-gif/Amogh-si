"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadECharts, type EChartsInstance } from "@/lib/advance/loadECharts";
import type { SankeyGraph, SankeyNode } from "@/types/advance";

interface Props {
  sankey: SankeyGraph | null;
  onSelectSymbol: (symbol: string) => void;
}

function nodeColor(node: SankeyNode): string {
  switch (node.category) {
    case "root":
      return "#38bdf8";
    case "bull_pool":
      return "#10b981";
    case "bull_sector":
      return "#22c55e";
    case "bull_stock":
      return node.is_top_setup ? "#4ade80" : "#16a34a";
    case "bear_pool":
      return "#f43f5e";
    case "bear_sector":
      return "#ef4444";
    case "bear_stock":
      return node.is_top_setup ? "#fb7185" : "#dc2626";
    default:
      return "#64748b";
  }
}

export default function SankeyMoneyFlow({ sankey, onSelectSymbol }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsInstance | null>(null);
  const [renderer, setRenderer] = useState<"loading" | "echarts" | "svg">("loading");
  const [hoveredName, setHoveredName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadECharts().then((echarts) => {
      if (!active) return;
      if (!echarts) {
        setRenderer("svg");
        return;
      }
      setRenderer("echarts");
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (renderer !== "echarts" || !containerRef.current || !sankey) return;
    const echarts = window.echarts;
    if (!echarts) return;

    if (!chartRef.current) {
      chartRef.current = echarts.init(containerRef.current, null, {
        renderer: "canvas",
      });
    }
    const chart = chartRef.current;

    const option: Record<string, unknown> = {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        triggerOn: "mousemove",
        backgroundColor: "rgba(7, 11, 20, 0.96)",
        borderColor: "rgba(56, 189, 248, 0.35)",
        borderWidth: 1,
        textStyle: { color: "#e2e8f0", fontFamily: "ui-monospace, monospace", fontSize: 12 },
        formatter: (params: Record<string, unknown>) => {
          const dataType = params.dataType;
          const data = (params.data ?? {}) as Record<string, unknown>;
          if (dataType === "edge") {
            const val = Number(data.value ?? 0).toLocaleString("en-IN", {
              maximumFractionDigits: 1,
            });
            const dir = String(data.direction ?? "");
            const color = dir === "BULLISH" ? "#34d399" : "#fb7185";
            return (
              `<div style="line-height:1.5">` +
              `<div style="color:#94a3b8">${String(data.source)} → ${String(data.target)}</div>` +
              `<div style="color:${color};font-weight:700">₹${val} Cr · ${dir}</div>` +
              `</div>`
            );
          }
          const flow = Number(data.flow_cr ?? params.value ?? 0).toLocaleString("en-IN", {
            maximumFractionDigits: 1,
          });
          const pct = data.pct_change;
          const pctHtml =
            typeof pct === "number"
              ? `<div style="color:${pct >= 0 ? "#4ade80" : "#fb7185"}">${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%</div>`
              : "";
          const clickHint = data.symbol
            ? `<div style="color:#38bdf8;font-size:10px;margin-top:3px">Click to open Order-Block Chart</div>`
            : "";
          return (
            `<div style="line-height:1.5">` +
            `<div style="font-weight:700;color:#fff">${String(data.name ?? "")}</div>` +
            `<div>Flow: <b>₹${flow} Cr</b></div>` +
            pctHtml +
            clickHint +
            `</div>`
          );
        },
      },
      series: [
        {
          type: "sankey",
          left: "2%",
          right: "11%",
          top: 16,
          bottom: 16,
          nodeWidth: 16,
          nodeGap: 10,
          draggable: false,
          emphasis: { focus: "adjacency" },
          lineStyle: {
            curveness: 0.48,
            opacity: 0.42,
          },
          label: {
            color: "#e2e8f0",
            fontFamily: "ui-monospace, SFMono-Regular, monospace",
            fontSize: 11,
            fontWeight: 500,
          },
          data: sankey.nodes.map((n) => ({
            ...n,
            itemStyle: {
              color: nodeColor(n),
              borderColor: n.is_top_setup ? "#ffffff" : "#0b1120",
              borderWidth: n.is_top_setup ? 1.5 : 1,
              shadowBlur: n.is_top_setup ? 12 : 0,
              shadowColor: n.category === "bull_stock" ? "#22c55e" : "#ef4444",
            },
          })),
          links: sankey.links.map((l) => ({
            ...l,
            lineStyle: {
              color:
                l.direction === "BULLISH"
                  ? "rgba(34, 197, 94, 0.55)"
                  : "rgba(244, 63, 94, 0.55)",
            },
          })),
        },
      ],
    };

    chart.setOption(option, true);
    chart.off("click");
    chart.on("click", (params) => {
      if (params.dataType === "node") {
        const data = (params.data ?? {}) as Record<string, unknown>;
        if (typeof data.symbol === "string" && data.symbol.length > 0) {
          onSelectSymbol(data.symbol);
        }
      }
    });

    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
    };
  }, [renderer, sankey, onSelectSymbol]);

  useEffect(() => {
    return () => {
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-[#080d18]/90 p-4 shadow-[0_0_50px_rgba(15,23,42,0.75)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-400">
            Institutional Capital Flow
          </p>
          <h2 className="font-display text-base font-semibold text-white md:text-lg">
            Sankey Money-Flow Diagram
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Bullish Inflow
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            Bearish Outflow
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] text-slate-400">
            {renderer === "echarts"
              ? "ECharts Sankey"
              : renderer === "svg"
                ? "SVG Flow Fallback"
                : "Loading ECharts…"}
          </span>
        </div>
      </div>

      {renderer === "echarts" ? (
        <div
          ref={containerRef}
          className="h-[340px] w-full md:h-[390px]"
          aria-label="Institutional Sankey money flow diagram"
        />
      ) : renderer === "svg" && sankey ? (
        <SvgSankeyFallback
          sankey={sankey}
          hoveredName={hoveredName}
          setHoveredName={setHoveredName}
          onSelectSymbol={onSelectSymbol}
        />
      ) : (
        <div className="flex h-[340px] items-center justify-center font-mono text-xs text-slate-500 md:h-[390px]">
          Initializing Sankey money-flow visualization…
        </div>
      )}

      <p className="mt-2 font-mono text-[10px] text-slate-500">
        Tip: Hover links to inspect ₹ Cr institutional flow. Click any stock node to open its intraday Order-Block chart.
      </p>
    </section>
  );
}

/**
 * Crisp offline SVG Sankey fallback (used only if ECharts CDN cannot be reached).
 */
function SvgSankeyFallback({
  sankey,
  hoveredName,
  setHoveredName,
  onSelectSymbol,
}: {
  sankey: SankeyGraph;
  hoveredName: string | null;
  setHoveredName: (name: string | null) => void;
  onSelectSymbol: (symbol: string) => void;
}) {
  const layout = useMemo(() => {
    const width = 960;
    const height = 370;
    const padY = 20;
    const colX = [28, 250, 520, 790];
    const nodeW = 14;

    const byDepth = new Map<number, SankeyNode[]>();
    for (const n of sankey.nodes) {
      const list = byDepth.get(n.depth) ?? [];
      list.push(n);
      byDepth.set(n.depth, list);
    }

    const pos = new Map<
      string,
      { x: number; y: number; h: number; node: SankeyNode }
    >();

    for (const [depth, list] of byDepth) {
      const total = list.reduce((s, n) => s + Math.max(n.flow_cr, 1), 0);
      const gap = list.length > 8 ? 6 : 14;
      const avail = height - padY * 2 - gap * Math.max(list.length - 1, 0);
      let cursor = padY;
      for (const n of list) {
        const h = Math.max(10, (Math.max(n.flow_cr, 1) / total) * avail);
        pos.set(n.name, { x: colX[depth] ?? 28, y: cursor, h, node: n });
        cursor += h + gap;
      }
    }

    return { width, height, nodeW, pos };
  }, [sankey]);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="h-[340px] w-full min-w-[720px] md:h-[380px]"
      >
        {sankey.links.map((link, idx) => {
          const src = layout.pos.get(link.source);
          const tgt = layout.pos.get(link.target);
          if (!src || !tgt) return null;
          const x1 = src.x + layout.nodeW;
          const y1 = src.y + src.h / 2;
          const x2 = tgt.x;
          const y2 = tgt.y + tgt.h / 2;
          const cx = (x1 + x2) / 2;
          const strokeW = Math.max(2, Math.min(26, Math.min(src.h, tgt.h) * 0.68));
          const active =
            hoveredName == null ||
            hoveredName === link.source ||
            hoveredName === link.target;
          return (
            <path
              key={`${link.source}-${link.target}-${idx}`}
              d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke={link.direction === "BULLISH" ? "#22c55e" : "#f43f5e"}
              strokeWidth={strokeW}
              strokeOpacity={active ? 0.34 : 0.08}
              className="transition-opacity duration-200"
            />
          );
        })}

        {Array.from(layout.pos.values()).map(({ x, y, h, node }) => {
          const clickable = Boolean(node.symbol);
          return (
            <g
              key={node.name}
              onMouseEnter={() => setHoveredName(node.name)}
              onMouseLeave={() => setHoveredName(null)}
              onClick={() => node.symbol && onSelectSymbol(node.symbol)}
              className={clickable ? "cursor-pointer" : ""}
            >
              <rect
                x={x}
                y={y}
                width={layout.nodeW}
                height={h}
                rx={3}
                fill={nodeColor(node)}
                stroke={node.is_top_setup ? "#ffffff" : "#0b1120"}
                strokeWidth={node.is_top_setup ? 1.5 : 1}
              />
              <text
                x={x + layout.nodeW + 8}
                y={y + h / 2 + 4}
                fill={node.is_top_setup ? "#ffffff" : "#cbd5e1"}
                fontSize={node.depth === 3 ? 10 : 11}
                fontFamily="ui-monospace, monospace"
                fontWeight={node.is_top_setup ? 700 : 500}
              >
                {node.name}
                {typeof node.pct_change === "number"
                  ? ` ${node.pct_change >= 0 ? "+" : ""}${node.pct_change.toFixed(1)}%`
                  : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
