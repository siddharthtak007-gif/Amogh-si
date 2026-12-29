"use client";

import { useEffect, useRef } from "react";
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type CandlestickData,
  type Time,
  ColorType,
  CrosshairMode,
} from "lightweight-charts";
import type { Candle, PredictionOverlay, Side } from "@/types/market";

interface Props {
  candles: Candle[];
  prediction: PredictionOverlay | null;
  height?: number;
  isDark?: boolean;
}

function toCandle(c: Candle): CandlestickData {
  return {
    time: c.time as Time,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
  };
}

/**
 * LiveChartComponent — Actual OHLCV candlesticks + ML overlay
 * (entry / SL / target / trailing SL price lines + buy/sell markers).
 */
export default function LiveChartComponent({
  candles,
  prediction,
  height = 480,
  isDark = true,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);
  const lastMarkerSide = useRef<Side | null>(null);
  const lastMarkerTime = useRef<Time | null>(null);

  // Init chart once
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      height,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#050a18" : "#FFFFFF" },
        textColor: isDark ? "#94A3B8" : "#475569",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      },
      grid: {
        vertLines: { color: isDark ? "rgba(59, 130, 246, 0.08)" : "rgba(15, 23, 42, 0.06)" },
        horzLines: { color: isDark ? "rgba(59, 130, 246, 0.08)" : "rgba(15, 23, 42, 0.06)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: isDark ? "rgba(255, 225, 210, 0.08)" : "rgba(15, 23, 42, 0.1)" },
      timeScale: {
        borderColor: isDark ? "rgba(255, 225, 210, 0.08)" : "rgba(15, 23, 42, 0.1)",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const series = chart.addCandlestickSeries({
      upColor: "#4ADE80",
      downColor: "#F26444",
      borderUpColor: "#4ADE80",
      borderDownColor: "#F26444",
      wickUpColor: "#4ADE80",
      wickDownColor: "#F26444",
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver(() => {
      if (!containerRef.current) return;
      chart.applyOptions({ width: containerRef.current.clientWidth });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [height]);

  // Smoothly update chart palette when user switches Dark / Light Mode without recreating chart
  useEffect(() => {
    chartRef.current?.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#050a18" : "#FFFFFF" },
        textColor: isDark ? "#94A3B8" : "#475569",
      },
      grid: {
        vertLines: { color: isDark ? "rgba(59, 130, 246, 0.08)" : "rgba(15, 23, 42, 0.06)" },
        horzLines: { color: isDark ? "rgba(59, 130, 246, 0.08)" : "rgba(15, 23, 42, 0.06)" },
      },
      rightPriceScale: { borderColor: isDark ? "rgba(59, 130, 246, 0.16)" : "rgba(15, 23, 42, 0.1)" },
      timeScale: { borderColor: isDark ? "rgba(59, 130, 246, 0.16)" : "rgba(15, 23, 42, 0.1)" },
    });
  }, [isDark]);

  // Sync candle data
  useEffect(() => {
    const series = seriesRef.current;
    if (!series || candles.length === 0) return;

    const data = candles.map(toCandle);
    series.setData(data);
    chartRef.current?.timeScale().scrollToRealTime();
  }, [candles]);

  // Overlay prediction lines + markers
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    // Clear previous lines
    for (const line of linesRef.current) {
      series.removePriceLine(line);
    }
    linesRef.current = [];

    if (!prediction?.active) {
      series.setMarkers([]);
      lastMarkerSide.current = null;
      return;
    }

    const addLine = (
      price: number | null | undefined,
      color: string,
      title: string,
      style: 0 | 1 | 2 | 3 | 4 = 2
    ) => {
      if (price == null) return;
      const line = series.createPriceLine({
        price,
        color,
        lineWidth: 2,
        lineStyle: style,
        axisLabelVisible: true,
        title,
      });
      linesRef.current.push(line);
    };

    addLine(prediction.entry, "#38BDF8", "ENTRY", 0);
    addLine(prediction.stop_loss, "#F26444", "SL", 2);
    addLine(prediction.target, "#4ADE80", "T1", 2);
    addLine(prediction.target_2, "#22c55e", "T2", 3);
    addLine(prediction.target_3, "#16a34a", "T3", 4);
    addLine(prediction.trailing_sl, "#FF8566", "TRAIL", 3);

    // Predicted trajectory levels (fainter)
    prediction.predicted_levels?.forEach((lvl, i) => {
      addLine(lvl, "#8C8581", `P${i + 1}`, 4);
    });

    const last = candles[candles.length - 1];
    if (
      last &&
      prediction.side !== "FLAT" &&
      (lastMarkerSide.current !== prediction.side ||
        lastMarkerTime.current !== (last.time as Time))
    ) {
      const isBuy = prediction.side === "BUY";
      series.setMarkers([
        {
          time: last.time as Time,
          position: isBuy ? "belowBar" : "aboveBar",
          color: isBuy ? "#4ADE80" : "#F26444",
          shape: isBuy ? "arrowUp" : "arrowDown",
          text: `${prediction.side} ${(prediction.confidence * 100).toFixed(0)}%`,
        },
      ]);
      lastMarkerSide.current = prediction.side;
      lastMarkerTime.current = last.time as Time;
    }
  }, [prediction, candles]);

  return (
    <div className="glass-card relative h-full w-full overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
        <span className="text-[14px] font-medium text-white">
          Live Price + AI Overlay
        </span>
        {prediction?.active && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium tabular-nums text-[#FFF5F0]">
            <span
              className={
                prediction.side === "BUY" ? "text-[#4ADE80]" : "text-[#FF6B4A]"
              }
            >
              {prediction.side === "BUY" ? "↑" : "↓"}
            </span>
            {prediction.side} · RR {prediction.rr_ratio?.toFixed(2) ?? "—"} ·{" "}
            {(prediction.confidence * 100).toFixed(0)}%
          </span>
        )}
      </div>
      <div ref={containerRef} style={{ height }} className="w-full" />
    </div>
  );
}
