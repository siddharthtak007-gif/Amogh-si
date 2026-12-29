"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createChart,
  ColorType,
  CrosshairMode,
  LineStyle,
  LineType,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type Time,
} from "lightweight-charts";
import { fetchOrderBlocks } from "@/lib/advance/api";
import {
  computeVwapSeries,
  displayTicker,
  formatShortPrice,
} from "@/lib/advance/terminal";
import type {
  FlowStock,
  OrderBlockPayload,
  OrderBlockZone,
} from "@/types/advance";

interface Props {
  symbol: string;
  meta?: FlowStock | null;
  onClose: () => void;
  onAskAnalyst: (symbol: string) => void;
}

export default function OrderBlockChartModal({
  symbol,
  meta,
  onClose,
  onAskAnalyst,
}: Props) {
  const [interval, setInterval] = useState<"5m" | "15m">("5m");
  const [chartMode, setChartMode] = useState<"step" | "candle">("step");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<OrderBlockPayload | null>(null);

  const chartWrapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const stepSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const zonesRef = useRef<OrderBlockZone[]>([]);
  const modeRef = useRef<"step" | "candle">("step");

  useEffect(() => {
    modeRef.current = chartMode;
  }, [chartMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    zonesRef.current = [];
    fetchOrderBlocks(symbol, interval, meta)
      .then((payload) => {
        if (!active) return;
        setData(payload);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, interval, meta]);

  const drawZones = useCallback(() => {
    const canvas = overlayRef.current;
    const chart = chartRef.current;
    const primarySeries =
      modeRef.current === "step" ? stepSeriesRef.current : candleSeriesRef.current;
    const wrap = chartWrapRef.current;
    if (!canvas || !chart || !primarySeries || !wrap) return;

    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (width <= 0 || height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    if (
      canvas.width !== Math.round(width * dpr) ||
      canvas.height !== Math.round(height * dpr)
    ) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const priceScaleWidth = chart.priceScale("right").width();
    const plotRight = Math.max(0, width - priceScaleWidth);
    const timeAxisHeight = 28;
    const plotBottom = Math.max(0, height - timeAxisHeight);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotRight, plotBottom);
    ctx.clip();

    const ts = chart.timeScale();
    const visibleRange = ts.getVisibleRange();

    for (const zone of zonesRef.current) {
      if (
        visibleRange &&
        typeof visibleRange.to === "number" &&
        zone.start_time > visibleRange.to
      ) {
        continue;
      }

      const yTopRaw = primarySeries.priceToCoordinate(zone.top);
      const yBotRaw = primarySeries.priceToCoordinate(zone.bottom);
      if (yTopRaw == null || yBotRaw == null) continue;

      const xStartRaw = ts.timeToCoordinate(zone.start_time as Time);
      if (
        xStartRaw == null &&
        visibleRange &&
        typeof visibleRange.from === "number" &&
        zone.start_time >= visibleRange.from
      ) {
        continue;
      }
      const xStart = xStartRaw == null ? 0 : Math.max(0, xStartRaw);
      const xEnd = plotRight;
      const top = Math.min(yTopRaw, yBotRaw);
      const boxH = Math.max(6, Math.abs(yBotRaw - yTopRaw));
      const boxW = Math.max(0, xEnd - xStart);
      if (boxW <= 4) continue;

      const isDemand = zone.type === "DEMAND";
      const alphaFill = zone.mitigated ? 0.08 : 0.19;
      const alphaBorder = zone.mitigated ? 0.42 : 0.88;

      ctx.fillStyle = isDemand
        ? `rgba(16, 185, 129, ${alphaFill})`
        : `rgba(244, 63, 94, ${alphaFill})`;
      ctx.fillRect(xStart, top, boxW, boxH);

      ctx.strokeStyle = isDemand
        ? `rgba(52, 211, 153, ${alphaBorder})`
        : `rgba(251, 113, 133, ${alphaBorder})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xStart, top);
      ctx.lineTo(xEnd, top);
      ctx.moveTo(xStart, top + boxH);
      ctx.lineTo(xEnd, top + boxH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isDemand ? "#10b981" : "#f43f5e";
      ctx.fillRect(xStart, top, 2.5, boxH);

      const tag = `${isDemand ? "DEMAND" : "SUPPLY"} OB · ${zone.strength}%${zone.mitigated ? " · TESTED" : ""}`;
      ctx.font = "600 9.5px ui-monospace, SFMono-Regular, monospace";
      const labelW = ctx.measureText(tag).width + 10;
      const labelX = Math.min(Math.max(xStart + 6, 6), Math.max(6, plotRight - labelW - 6));
      const labelY = top >= 17 ? top - 15 : top + 3;

      ctx.fillStyle = isDemand
        ? "rgba(4, 31, 20, 0.94)"
        : "rgba(44, 10, 16, 0.94)";
      ctx.fillRect(labelX, labelY, labelW, 14);
      ctx.strokeStyle = isDemand
        ? "rgba(52, 211, 153, 0.6)"
        : "rgba(251, 113, 133, 0.6)";
      ctx.lineWidth = 0.8;
      ctx.strokeRect(labelX, labelY, labelW, 14);

      ctx.fillStyle = isDemand ? "#6ee7b7" : "#fda4af";
      ctx.fillText(tag, labelX + 5, labelY + 10);
    }

    ctx.restore();
  }, []);

  // Init chart once
  useEffect(() => {
    const wrap = chartWrapRef.current;
    if (!wrap) return;

    const chart = createChart(wrap, {
      height: 390,
      width: wrap.clientWidth || 720,
      layout: {
        background: { type: ColorType.Solid, color: "#050811" },
        textColor: "#94A3B8",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(59, 130, 246, 0.08)" },
        horzLines: { color: "rgba(59, 130, 246, 0.08)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: "rgba(59, 130, 246, 0.16)",
        scaleMargins: { top: 0.08, bottom: 0.25 },
      },
      timeScale: {
        borderColor: "rgba(59, 130, 246, 0.16)",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const stepSeries = chart.addLineSeries({
      color: "#22c55e",
      lineWidth: 2,
      lineType: LineType.WithSteps,
      priceLineVisible: true,
      lastValueVisible: true,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#22c55e",
      downColor: "#f43f5e",
      borderUpColor: "#22c55e",
      borderDownColor: "#f43f5e",
      wickUpColor: "#22c55e",
      wickDownColor: "#f43f5e",
      visible: false,
    });

    const vwapSeries = chart.addLineSeries({
      color: "#FAD4C5",
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "VWAP",
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.79, bottom: 0 },
    });

    chartRef.current = chart;
    stepSeriesRef.current = stepSeries;
    candleSeriesRef.current = candleSeries;
    vwapSeriesRef.current = vwapSeries;
    volumeSeriesRef.current = volumeSeries;

    const scheduleDraw = () => {
      window.requestAnimationFrame(drawZones);
    };

    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(scheduleDraw);
    ts.subscribeVisibleTimeRangeChange(scheduleDraw);

    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons === 1) scheduleDraw();
    };
    wrap.addEventListener("pointermove", onPointerMove);
    wrap.addEventListener("wheel", scheduleDraw, { passive: true });

    const ro = new ResizeObserver(() => {
      if (!chartWrapRef.current) return;
      chart.applyOptions({ width: chartWrapRef.current.clientWidth });
      scheduleDraw();
    });
    ro.observe(wrap);

    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(scheduleDraw);
      ts.unsubscribeVisibleTimeRangeChange(scheduleDraw);
      wrap.removeEventListener("pointermove", onPointerMove);
      wrap.removeEventListener("wheel", scheduleDraw);
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      stepSeriesRef.current = null;
      candleSeriesRef.current = null;
      vwapSeriesRef.current = null;
      volumeSeriesRef.current = null;
      priceLinesRef.current = [];
    };
  }, [drawZones]);

  // Toggle series visibility cleanly when user switches STEP vs OHLC
  useEffect(() => {
    stepSeriesRef.current?.applyOptions({ visible: chartMode === "step" });
    candleSeriesRef.current?.applyOptions({ visible: chartMode === "candle" });
    window.requestAnimationFrame(drawZones);
  }, [chartMode, drawZones]);

  // Populate data & OB bands
  useEffect(() => {
    const chart = chartRef.current;
    const stepSeries = stepSeriesRef.current;
    const candleSeries = candleSeriesRef.current;
    const vwapSeries = vwapSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (!chart || !stepSeries || !candleSeries || !vwapSeries || !volumeSeries || !data) return;

    const isBull = data.bias === "BULLISH";
    stepSeries.applyOptions({ color: isBull ? "#22c55e" : "#f43f5e" });

    const lData: LineData[] = data.candles.map((c) => ({
      time: c.time as Time,
      value: c.close,
    }));
    const cData: CandlestickData[] = data.candles.map((c) => ({
      time: c.time as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    const vwapPts =
      Array.isArray(data.vwap_series) && data.vwap_series.length > 0
        ? data.vwap_series
        : computeVwapSeries(data.candles);
    const vwData: LineData[] = vwapPts.map((pt) => ({
      time: pt.time as Time,
      value: pt.value,
    }));
    const vData: HistogramData[] = data.candles.map((c) => ({
      time: c.time as Time,
      value: c.volume,
      color:
        c.close >= c.open
          ? "rgba(34, 197, 94, 0.42)"
          : "rgba(244, 63, 94, 0.42)",
    }));

    stepSeries.setData(lData);
    candleSeries.setData(cData);
    vwapSeries.setData(vwData);
    volumeSeries.setData(vData);

    for (const line of priceLinesRef.current) {
      stepSeries.removePriceLine(line);
    }
    priceLinesRef.current = [];
    zonesRef.current = data.order_blocks;

    if (data.primary_zone) {
      const isDemand = data.primary_zone.type === "DEMAND";
      const color = isDemand ? "#22c55e" : "#f43f5e";
      const topOpts = {
        price: data.primary_zone.top,
        color,
        lineWidth: 1 as const,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: isDemand ? "DEMAND HI" : "SUPPLY HI",
      };
      const botOpts = {
        price: data.primary_zone.bottom,
        color,
        lineWidth: 1 as const,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: isDemand ? "DEMAND LO" : "SUPPLY LO",
      };
      priceLinesRef.current.push(
        stepSeries.createPriceLine(topOpts),
        stepSeries.createPriceLine(botOpts)
      );
    }

    chart.timeScale().fitContent();
    const raf = window.requestAnimationFrame(() => {
      drawZones();
      window.requestAnimationFrame(drawZones);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [data, drawZones]);

  const isBull = (data?.bias ?? meta?.bias ?? "BULLISH") === "BULLISH";
  const pct = data?.pct_change ?? meta?.pct_change ?? 0;
  const ltp = data?.ltp ?? meta?.ltp ?? 0;

  const fallbackVwapSeries = data ? computeVwapSeries(data.candles) : [];
  const latestVwap =
    data?.vwap ??
    (fallbackVwapSeries.length > 0
      ? fallbackVwapSeries[fallbackVwapSeries.length - 1].value
      : ltp);
  const vwapDelta =
    typeof data?.vwap_delta_pct === "number"
      ? data.vwap_delta_pct
      : latestVwap > 0
        ? ((ltp - latestVwap) / latestVwap) * 100
        : 0;
  const vwapStatus =
    data?.vwap_status ??
    `${vwapDelta >= 0 ? "ABOVE" : "BELOW"} VWAP ${vwapDelta >= 0 ? "+" : ""}${vwapDelta.toFixed(2)}%`;

  const oiVal = data?.oi_display ?? meta?.oi_display ?? "—";
  const chgVal =
    data?.chg_display ??
    (typeof meta?.signed_oi_pct === "number"
      ? `${meta.signed_oi_pct >= 0 ? "+" : ""}${meta.signed_oi_pct.toFixed(1)}%`
      : `${(meta?.oi_change_pct ?? 0).toFixed(1)}%`);
  const convVal = data?.conv_label ?? `${data?.conviction ?? meta?.conviction ?? 0}%`;
  const packVal =
    data?.pack_label ??
    meta?.pack_label ??
    (isBull ? "ACCUM-A+" : "DIST-A+");
  const supZone = data?.support_zone ?? meta?.support_zone ?? null;
  const res1 = data?.resistance_1 ?? meta?.resistance_1 ?? null;
  const riskPct = data?.risk_pct ?? meta?.risk_pct ?? null;
  const rrRatio = data?.rr_ratio ?? meta?.rr_ratio ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm md:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${symbol} Order Block Chart`}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-[1060px] flex-col overflow-hidden rounded-2xl border border-[#3B82F6]/30 bg-[#050811]/95 font-mono backdrop-blur-md shadow-[0_28px_100px_rgba(3,5,10,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Terminal Overlay Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.10] bg-[#0a1226]/90 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isBull
                  ? "bg-emerald-400 shadow-[0_0_8px_#22c55e]"
                  : "bg-rose-400 shadow-[0_0_8px_#f43f5e]"
              }`}
            />
            <h2 className="text-sm font-bold tracking-[0.06em] text-white">
              {displayTicker(data?.symbol ?? symbol)}
            </h2>
            <span className="text-xs font-bold tabular-nums text-white">
              ₹{formatShortPrice(ltp)}
            </span>
            <span
              className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                pct >= 0
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-300"
              }`}
            >
              {pct >= 0 ? "+" : ""}
              {pct.toFixed(2)}%
            </span>
            <span
              className={`rounded-[2px] border px-1.5 py-0.5 text-[9.5px] font-semibold tabular-nums ${
                vwapDelta >= 0
                  ? "border-cyan-500/35 bg-cyan-500/10 text-cyan-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-300"
              }`}
            >
              {vwapStatus}
            </span>
            <span className="hidden text-[10px] text-slate-500 sm:inline">
              {data?.build_up ?? meta?.build_up ?? (isBull ? "Long Build" : "Short Build")} · {data?.sector ?? meta?.sector ?? "F&O"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {/* STEP / OHLC mode toggle */}
            <div className="flex rounded-[2px] border border-[#222f40] bg-[#050709] p-0.5">
              {(["step", "candle"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setChartMode(m)}
                  className={`rounded-[1px] px-2 py-0.5 font-semibold uppercase tracking-[0.06em] transition ${
                    chartMode === m
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {m === "step" ? "STEP" : "OHLC"}
                </button>
              ))}
            </div>

            {/* Timeframe toggle */}
            <div className="flex rounded-[2px] border border-[#222f40] bg-[#050709] p-0.5">
              {(["5m", "15m"] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setInterval(tf)}
                  className={`rounded-[1px] px-2 py-0.5 font-semibold transition ${
                    interval === tf
                      ? "bg-cyan-500/20 text-cyan-300"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onAskAnalyst(symbol)}
              className="cta-blue px-3 py-1 text-[10px]"
            >
              ASK AI 5Y
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[rgba(255,225,210,0.16)] bg-[#141110] px-3 py-1 text-[10px] font-semibold text-[#FFF5F0] transition hover:border-[#F26444]/50"
              aria-label="Close chart modal"
            >
              ESC ✕
            </button>
          </div>
        </div>

        {/* Compact Telemetry Strip: OI / CHG / CONV / PACK + Zone Levels */}
        <div className="grid grid-cols-4 gap-px border-b border-[#19222e] bg-[#141b24] text-[10px] sm:grid-cols-8">
          <TelemetryCell label="OI" value={oiVal} tone="neutral" />
          <TelemetryCell label="CHG" value={chgVal} tone={chgVal.startsWith("-") ? "bear" : "bull"} />
          <TelemetryCell label="CONV" value={convVal} tone="accent" />
          <TelemetryCell label="PACK" value={packVal} tone={isBull ? "bull" : "bear"} />
          <TelemetryCell
            label="SUP 1 ZONE"
            value={supZone ? `${formatShortPrice(supZone[0])}–${formatShortPrice(supZone[1])}` : "—"}
            tone="bull"
          />
          <TelemetryCell
            label="RES 1"
            value={res1 ? `₹${formatShortPrice(res1)}` : "—"}
            tone="bear"
          />
          <TelemetryCell
            label="RISK %"
            value={riskPct !== null ? `${riskPct.toFixed(2)}%` : "—"}
            tone="warn"
          />
          <TelemetryCell
            label="R:R"
            value={rrRatio !== null ? `1:${rrRatio.toFixed(1)}` : "—"}
            tone="accent"
          />
        </div>

        {/* Chart Area + Canvas OB Overlay */}
        <div className="overflow-y-auto overscroll-contain p-3">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[9.5px] text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-2 w-3.5 border border-emerald-400/80 bg-emerald-500/20" />
                DEMAND OB
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-300">
                <span className="h-2 w-3.5 border border-rose-400/80 bg-rose-500/20" />
                SUPPLY OB
              </span>
              <span className="inline-flex items-center gap-1.5 text-cyan-300">
                <span className="h-0.5 w-3.5 border-t border-dotted border-cyan-400" />
                VWAP ₹{formatShortPrice(latestVwap)}
              </span>
            </div>
            <span className="text-slate-500">
              {chartMode === "step" ? "Stepped Intraday" : "OHLC Candlesticks"} · Drag/scroll to inspect
            </span>
          </div>

          <div
            ref={chartWrapRef}
            className="relative h-[390px] w-full overflow-hidden rounded-[2px] border border-[#19222e] bg-[#050709]"
          >
            <canvas
              ref={overlayRef}
              className="pointer-events-none absolute inset-0 z-10 h-full w-full"
            />
            {loading && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050709]/80 text-[11px] tracking-[0.1em] text-cyan-300">
                LOADING {symbol} ORDER BLOCKS…
              </div>
            )}
          </div>

          {/* Detected Order-Block Band Ledger */}
          <div className="mt-2.5 grid gap-px bg-[#161e28] sm:grid-cols-2 lg:grid-cols-4">
            {(data?.order_blocks ?? []).map((z) => {
              const demand = z.type === "DEMAND";
              return (
                <div
                  key={z.id}
                  className={`p-2 text-[10px] ${
                    demand ? "bg-[#06120d]" : "bg-[#13070a]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-bold tracking-[0.08em] ${
                        demand ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {demand ? "DEMAND OB" : "SUPPLY OB"}
                    </span>
                    <span
                      className={`rounded-[1px] px-1 py-0.5 text-[8.5px] font-semibold uppercase ${
                        z.mitigated
                          ? "bg-slate-800 text-slate-400"
                          : demand
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {z.mitigated ? "TESTED" : "FRESH"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-bold tabular-nums text-white">
                    ₹{formatShortPrice(z.bottom)} – ₹{formatShortPrice(z.top)}
                  </p>
                  <p className="mt-0.5 text-[9px] tabular-nums text-slate-400">
                    STR <b className="text-slate-200">{z.strength}%</b> · VOL{" "}
                    <b className="text-slate-200">{z.volume_ratio.toFixed(2)}×</b>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function TelemetryCell({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "bull" | "bear" | "accent" | "warn" | "neutral";
}) {
  const valueClass =
    tone === "bull"
      ? "text-emerald-300"
      : tone === "bear"
        ? "text-rose-300"
        : tone === "accent"
          ? "text-cyan-300"
          : tone === "warn"
            ? "text-amber-300"
            : "text-slate-100";

  return (
    <div className="bg-[#06090d] px-2.5 py-1.5">
      <p className="text-[8.5px] tracking-[0.1em] text-slate-500">{label}</p>
      <p className={`mt-0.5 truncate text-[11px] font-bold tabular-nums ${valueClass}`}>
        {value}
      </p>
    </div>
  );
}
