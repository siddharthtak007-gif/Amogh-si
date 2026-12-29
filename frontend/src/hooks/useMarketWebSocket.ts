"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChainMetrics,
  OptionContract,
  PredictionOverlay,
  Signal,
  StreamPayload,
  Candle,
} from "@/types/market";

const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000/ws/market";
const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

// Smooth 5-second cadence prevents UI number flickering from sub-second mock/tick bursts
const POLL_INTERVAL_MS = 5000;

export interface MarketState {
  connected: boolean;
  spot: number;
  underlying: string;
  instrumentName: string;
  candles: Candle[];
  chain: OptionContract[];
  metrics: ChainMetrics | null;
  prediction: PredictionOverlay | null;
  signals: Signal[];
  lastTs: number;
  switching: boolean;
}

const initial: MarketState = {
  connected: false,
  spot: 0,
  underlying: "NIFTY",
  instrumentName: "Nifty 50",
  candles: [],
  chain: [],
  metrics: null,
  prediction: null,
  signals: [],
  lastTs: 0,
  switching: false,
};

function decodePayload(data: ArrayBuffer | Blob | string): Promise<StreamPayload> {
  if (typeof data === "string") {
    return Promise.resolve(JSON.parse(data) as StreamPayload);
  }
  if (data instanceof Blob) {
    return data.arrayBuffer().then((buf) => {
      const text = new TextDecoder().decode(buf);
      return JSON.parse(text) as StreamPayload;
    });
  }
  const text = new TextDecoder().decode(data);
  return Promise.resolve(JSON.parse(text) as StreamPayload);
}

interface SnapshotPayload {
  underlying?: string;
  spot?: number;
  candles?: Candle[];
  chain?: OptionContract[];
  metrics?: ChainMetrics | null;
  prediction?: PredictionOverlay | null;
  instrument?: {
    symbol: string;
    name: string;
    segment?: string;
    lot_size?: number;
  } | null;
}

export function useMarketWebSocket() {
  const [state, setState] = useState<MarketState>(initial);
  const [selectedSymbol, setSelectedSymbol] = useState<string>("NIFTY");
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const alive = useRef(true);
  const lastUiApplyRef = useRef(0);
  const activeSymbolRef = useRef("NIFTY");

  useEffect(() => {
    activeSymbolRef.current = selectedSymbol;
  }, [selectedSymbol]);

  const applySnapshot = useCallback((data: SnapshotPayload, expectedSym?: string) => {
    if (!alive.current) return;
    if (expectedSym && expectedSym !== activeSymbolRef.current) return;

    setState((prev) => {
      const sym = (data.underlying || expectedSym || prev.underlying).toUpperCase();
      const pred = data.prediction ?? prev.prediction;
      let nextSignals = prev.signals;

      if (pred?.active && data.spot) {
        const sigId = `${sym}-${pred.side}-${Math.round((pred.entry ?? 0) * 10)}`;
        const already = prev.signals.some((s) => s.id === sigId);
        if (!already && pred.entry != null && pred.stop_loss != null && pred.target != null) {
          const derived: Signal = {
            id: sigId,
            timestamp: Math.floor(Date.now() / 1000),
            underlying: sym,
            side: pred.side,
            entry: pred.entry,
            stop_loss: pred.stop_loss,
            target: pred.target,
            target_2: pred.target_2,
            target_3: pred.target_3,
            trailing_sl: pred.trailing_sl,
            confidence: pred.confidence,
            rr_ratio: pred.rr_ratio ?? 2.0,
            reason: pred.reason ?? "Confluence update",
            predicted_levels: pred.predicted_levels ?? [],
            discarded: Boolean(pred.discarded),
            discard_reason: pred.discard_reason,
            option_type: pred.option_type,
            option_strike: pred.option_strike,
            option_entry: pred.option_entry,
            option_sl: pred.option_sl,
            option_target: pred.option_target,
            action_text: pred.action_text,
            exit_text: pred.exit_text,
            direction_bias: pred.direction_bias,
          };
          nextSignals = [derived, ...prev.signals.filter((s) => s.underlying === sym)].slice(0, 40);
        }
      }

      return {
        ...prev,
        connected: true,
        underlying: sym,
        instrumentName: data.instrument?.name ?? (sym === prev.underlying ? prev.instrumentName : sym),
        spot: data.spot && data.spot > 0 ? data.spot : prev.spot,
        candles: Array.isArray(data.candles) && data.candles.length > 0 ? data.candles : prev.candles,
        chain: Array.isArray(data.chain) && data.chain.length > 0 ? data.chain : prev.chain,
        metrics: data.metrics ?? prev.metrics,
        prediction: pred,
        signals: nextSignals,
        lastTs: Math.floor(Date.now() / 1000),
        switching: false,
      };
    });
  }, []);

  const fetchSnapshotForSymbol = useCallback(
    async (sym: string, signal?: AbortSignal) => {
      try {
        const res = await fetch(
          `${API_URL}/api/snapshot?symbol=${encodeURIComponent(sym)}`,
          { cache: "no-store", signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as SnapshotPayload;
        applySnapshot(data, sym);
      } catch {
        // Ignore aborts / transient network errors
      }
    },
    [applySnapshot]
  );

  const apply = useCallback((msg: StreamPayload) => {
    const incomingSym = (msg.underlying || "").toUpperCase();
    // Ignore stale WS frames from a previously selected symbol
    if (incomingSym && incomingSym !== activeSymbolRef.current && msg.type !== "symbol_switch") {
      return;
    }

    const now = Date.now();
    const isCritical = msg.type === "symbol_switch" || lastUiApplyRef.current === 0;
    if (!isCritical && now - lastUiApplyRef.current < POLL_INTERVAL_MS) {
      return;
    }
    lastUiApplyRef.current = now;

    setState((prev) => {
      const next: MarketState = {
        ...prev,
        connected: true,
        spot: msg.spot || prev.spot,
        underlying: msg.underlying || prev.underlying,
        lastTs: msg.ts || prev.lastTs,
        switching: msg.type === "symbol_switch" ? false : prev.switching,
      };

      if (msg.instrument?.name) {
        next.instrumentName = msg.instrument.name;
      }

      if (msg.type === "symbol_switch") {
        next.candles = msg.candles?.length ? msg.candles : [];
        next.chain = [];
        next.metrics = null;
        next.prediction = null;
        next.signals = [];
        return next;
      }

      if (msg.candles && msg.candles.length) {
        next.candles = msg.candles;
      } else if (msg.candle) {
        const copy = [...prev.candles];
        const last = copy[copy.length - 1];
        if (last && last.time === msg.candle.time) {
          copy[copy.length - 1] = msg.candle;
        } else {
          copy.push(msg.candle);
          if (copy.length > 300) copy.shift();
        }
        next.candles = copy;
      }

      if (msg.chain && msg.chain.length) next.chain = msg.chain;
      if (msg.metrics) next.metrics = msg.metrics;
      if (msg.prediction) next.prediction = msg.prediction;

      if (msg.signal) {
        const exists = prev.signals.some((s) => s.id === msg.signal!.id);
        if (!exists) {
          next.signals = [msg.signal, ...prev.signals].slice(0, 40);
        } else {
          next.signals = prev.signals.map((s) =>
            s.id === msg.signal!.id ? msg.signal! : s
          );
        }
      }

      return next;
    });
  }, []);

  // Re-fetch immediately + poll every 5s whenever selectedSymbol changes
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    void fetchSnapshotForSymbol(selectedSymbol, controller.signal);

    const pollTimer = window.setInterval(() => {
      void fetchSnapshotForSymbol(selectedSymbol);
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(pollTimer);
    };
  }, [selectedSymbol, fetchSnapshotForSymbol]);

  // Optional WS stream (throttled to 5s cadence so UI never flickers)
  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (!alive.current) return;
      try {
        const ws = new WebSocket(WS_URL);
        ws.binaryType = "arraybuffer";
        wsRef.current = ws;

        ws.onopen = () => {
          retryRef.current = 0;
          setState((p) => ({ ...p, connected: true }));
          if (activeSymbolRef.current !== "NIFTY") {
            ws.send(JSON.stringify({ action: "subscribe", symbol: activeSymbolRef.current }));
          }
        };

        ws.onmessage = async (ev) => {
          try {
            const msg = await decodePayload(ev.data);
            apply(msg);
          } catch {
            /* ignore malformed */
          }
        };

        ws.onclose = () => {
          if (!alive.current) return;
          const delay = Math.min(15_000, 1500 * 2 ** retryRef.current);
          retryRef.current += 1;
          timer = setTimeout(connect, delay);
        };

        ws.onerror = () => ws.close();
      } catch {
        // REST 5s polling continues seamlessly
      }
    };

    connect();
    const ping = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send("ping");
      }
    }, 20_000);

    return () => {
      alive.current = false;
      window.clearInterval(ping);
      if (timer) clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [apply]);

  const selectSymbol = useCallback(
    async (symbol: string) => {
      const sym = symbol.trim().toUpperCase();
      if (!sym) return;

      activeSymbolRef.current = sym;
      lastUiApplyRef.current = 0;
      setSelectedSymbol(sym);
      setState((p) => ({
        ...p,
        underlying: sym,
        switching: true,
        candles: [],
        chain: [],
        metrics: null,
        prediction: null,
        signals: [],
      }));

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: "subscribe", symbol: sym }));
      }

      try {
        await fetch(`${API_URL}/api/instruments/select`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbol: sym }),
        });
      } catch {
        // Snapshot query below still fetches the requested symbol directly
      }

      await fetchSnapshotForSymbol(sym);
    },
    [fetchSnapshotForSymbol]
  );

  return { ...state, selectedSymbol, selectSymbol };
}
