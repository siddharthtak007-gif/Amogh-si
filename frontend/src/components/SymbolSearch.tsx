"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface InstrumentHit {
  symbol: string;
  name: string;
  segment: string;
  base_spot: number;
  lot_size: number;
  exchange: string;
}

interface Props {
  activeSymbol: string;
  onSelect: (symbol: string) => void;
  disabled?: boolean;
}

const API = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

export default function SymbolSearch({ activeSymbol, onSelect, disabled }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<InstrumentHit[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchHits = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/instruments?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(data.results ?? []);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHits("");
  }, [fetchHits]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const onChange = (value: string) => {
    setQuery(value);
    setOpen(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => fetchHits(value), 180);
  };

  const pick = (sym: string) => {
    setQuery("");
    setOpen(false);
    onSelect(sym);
  };

  return (
    <div ref={boxRef} className="relative w-full">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <svg
            viewBox="0 0 20 20"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8581]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="M13.5 13.5L17 17" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setOpen(true)}
            disabled={disabled}
            aria-label="Search symbol / company → get prediction"
            placeholder="Search NIFTY, BANKNIFTY, RELIANCE…"
            className="w-full rounded-[10px] border border-[#3B82F6]/25 bg-[#060d1f]/80 py-2.5 pl-10 pr-3 text-[13px] text-white outline-none transition-colors placeholder:text-[#64748B] focus-visible:border-[#3B82F6] focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
          />
          {open && (
            <ul className="absolute z-50 mt-2 max-h-72 w-full overflow-auto overscroll-contain rounded-2xl border border-[#3B82F6]/25 bg-[#080f22]/96 p-1.5 backdrop-blur-md shadow-[0_24px_56px_rgba(0,0,0,0.85)]">
              {loading && (
                <li className="px-3 py-2 text-xs text-[#8C8581]">Searching…</li>
              )}
              {!loading && results.length === 0 && (
                <li className="px-3 py-2 text-xs text-[#8C8581]">
                  No match — try NIFTY / RELIANCE
                </li>
              )}
              {results.map((r) => (
                <li key={r.symbol}>
                  <button
                    type="button"
                    data-symbol-option={r.symbol}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(r.symbol);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pick(r.symbol);
                      }
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                      r.symbol === activeSymbol
                        ? "bg-[rgba(242,100,68,0.16)] text-[#FFF5F0]"
                        : "text-[#d5ceca] hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-semibold text-white">{r.symbol}</span>
                      <span className="ml-2 text-[#8C8581]">{r.name}</span>
                    </span>
                    <span className="ml-2 shrink-0 text-[10px] uppercase tabular-nums text-[#8C8581]">
                      {r.segment} · lot {r.lot_size}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 items-center rounded-[10px] border border-[#3B82F6]/40 bg-[#1D63FF]/15 px-3.5 text-[12px] font-semibold tracking-[0.04em] text-[#38BDF8]">
          {activeSymbol}
        </div>
      </div>
    </div>
  );
}
