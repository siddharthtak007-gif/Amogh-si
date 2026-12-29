import type { AdvanceSnapshot, FlowStock, OrderBlockCandle, VwapPoint } from "@/types/advance";

export const HERO_SYMBOLS = [
  "FORTIS",
  "ICICIBANK",
  "UNOMINDA",
  "FORCEMOT",
  "TATAELXSI",
  "CROMPTON",
] as const;

export const TERMINAL_TIME_SLOTS = [
  "10:00",
  "10:30",
  "11:00",
  "11:30",
  "12:00",
  "12:30",
  "13:00",
  "13:30",
  "14:00",
  "14:30",
  "15:00",
] as const;

const DISPLAY_TICKER_MAP: Record<string, string> = {
  ICICIBANK: "ICICI",
};

export function displayTicker(symbol: string): string {
  return DISPLAY_TICKER_MAP[symbol] ?? symbol;
}

export interface TerminalStock extends FlowStock {
  display_symbol: string;
  build_up: string;
  pack_label: string;
  sparkline: number[];
  support_zone: [number, number];
  resistance_1: number;
  risk_pct: number;
  rr_ratio: number;
  vwap: number;
  oi_display: string;
  signed_oi_pct: number;
  time_slot: string;
}

function hashStr(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function deriveBuildUp(pct: number, signedOi: number): string {
  if (pct >= 0 && signedOi >= 0) return "Long Build";
  if (pct >= 0 && signedOi < 0) return "Short Cov";
  if (pct < 0 && signedOi >= 0) return "Short Build";
  return "Long Unw";
}

function derivePack(conviction: number, volRatio: number, bias: FlowStock["bias"]): string {
  if (bias === "BULLISH") {
    return conviction >= 84 && volRatio >= 1.8 ? "ACCUM-A+" : "DEMAND-B";
  }
  if (bias === "BEARISH") {
    return conviction >= 84 && volRatio >= 1.8 ? "DIST-A+" : "SUPPLY-B";
  }
  return "RANGE-C";
}

/**
 * Guarantees every stock row has full terminal telemetry (even against older cached payloads).
 */
export function enrichTerminalStock(stock: FlowStock): TerminalStock {
  const rand = seededRand(hashStr(`term:${stock.symbol}`));
  const isBull = stock.bias === "BULLISH" || (stock.bias === "NEUTRAL" && stock.pct_change >= 0);

  const signedOi =
    typeof stock.signed_oi_pct === "number"
      ? stock.signed_oi_pct
      : Number(
          (
            (Math.abs(stock.pct_change) > 0.35 && rand() > 0.28 ? 1 : -0.45) *
            Math.max(1.2, stock.oi_change_pct)
          ).toFixed(1)
        );

  const buildUp = stock.build_up ?? deriveBuildUp(stock.pct_change, signedOi);
  const packLabel = stock.pack_label ?? derivePack(stock.conviction, stock.volume_ratio, stock.bias);

  const sparkline =
    Array.isArray(stock.sparkline) && stock.sparkline.length >= 6
      ? stock.sparkline
      : (() => {
          const pts: number[] = [];
          let cur = stock.prev_close || stock.ltp;
          const step = (stock.ltp - cur) / 15;
          for (let i = 0; i < 16; i += 1) {
            cur = i === 15 ? stock.ltp : cur + step + (rand() - 0.5) * stock.ltp * 0.004;
            pts.push(Number(Math.max(0.5, cur).toFixed(2)));
          }
          return pts;
        })();

  const ltp = stock.ltp || 100;
  const supportZone: [number, number] =
    stock.support_zone && stock.support_zone.length === 2
      ? stock.support_zone
      : (() => {
          const high = Number((ltp * (1 - (0.004 + rand() * 0.007))).toFixed(2));
          const low = Number(Math.max(0.5, high - Math.max(ltp * (0.004 + rand() * 0.005), 0.5)).toFixed(2));
          return [low, high];
        })();

  const resistance1 =
    typeof stock.resistance_1 === "number"
      ? stock.resistance_1
      : Number((ltp * (1 + (0.016 + rand() * 0.024))).toFixed(2));

  const riskBase = isBull
    ? Math.max(((ltp - supportZone[0]) / ltp) * 100, 0.65)
    : Math.max(((resistance1 - ltp) / ltp) * 100, 0.65);
  const rewardBase = isBull
    ? Math.max(((resistance1 - ltp) / ltp) * 100, 1.35)
    : Math.max(((ltp - supportZone[0]) / ltp) * 100, 1.35);

  const riskPct =
    typeof stock.risk_pct === "number"
      ? stock.risk_pct
      : Number(Math.min(4.2, Math.max(0.55, riskBase)).toFixed(2));

  const rrRatio =
    typeof stock.rr_ratio === "number"
      ? stock.rr_ratio
      : Number(Math.min(4.6, Math.max(1.4, rewardBase / Math.max(riskBase, 0.25))).toFixed(1));

  const vwap =
    typeof stock.vwap === "number"
      ? stock.vwap
      : Number((ltp * (1 - Math.max(-0.014, Math.min(0.014, stock.pct_change * 0.0028)))).toFixed(2));

  const oiDisplay = stock.oi_display ?? `${(14 + rand() * 185).toFixed(1)}L`;
  const timeSlot =
    stock.time_slot ??
    TERMINAL_TIME_SLOTS[hashStr(`slot:${stock.symbol}`) % TERMINAL_TIME_SLOTS.length];

  return {
    ...stock,
    display_symbol: displayTicker(stock.symbol),
    build_up: buildUp,
    pack_label: packLabel,
    sparkline,
    support_zone: supportZone,
    resistance_1: resistance1,
    risk_pct: riskPct,
    rr_ratio: rrRatio,
    vwap,
    oi_display: oiDisplay,
    signed_oi_pct: signedOi,
    time_slot: timeSlot,
  };
}

export function buildTerminalUniverse(snapshot: AdvanceSnapshot | null): TerminalStock[] {
  if (!snapshot) return [];
  const raw =
    Array.isArray(snapshot.all_stocks) && snapshot.all_stocks.length > 0
      ? snapshot.all_stocks
      : [...snapshot.top_bullish, ...snapshot.top_bearish];
  const seen = new Set<string>();
  const out: TerminalStock[] = [];
  for (const row of raw) {
    if (!seen.has(row.symbol)) {
      seen.add(row.symbol);
      out.push(enrichTerminalStock(row));
    }
  }
  return out;
}

const DEFAULT_HERO_META: Record<string, [string, string, number, number]> = {
  FORTIS: ["Fortis Healthcare", "Pharma", 695, 2.84],
  ICICIBANK: ["ICICI Bank", "Banking", 1280, 1.92],
  UNOMINDA: ["Uno Minda Ltd", "Auto", 1045, 3.16],
  FORCEMOT: ["Force Motors Ltd", "Auto", 7480, -2.14],
  TATAELXSI: ["Tata Elxsi", "IT", 7050, -2.76],
  CROMPTON: ["Crompton Greaves Consumer", "Durables", 392, -1.88],
};

/**
 * Picks the 6 rightmost Hero cards (3 Bullish top, 3 Bearish bottom), preferring the
 * canonical video ticker set: FORTIS, ICICI, UNOMINDA, FORCEMOT, TATAELXSI, CROMPTON.
 */
export function selectHeroCards(universe: TerminalStock[]): {
  bullHeroes: TerminalStock[];
  bearHeroes: TerminalStock[];
} {
  const bySym = new Map(universe.map((s) => [s.symbol, s]));
  const bullHeroes: TerminalStock[] = [];
  const bearHeroes: TerminalStock[] = [];

  const desiredBull = ["FORTIS", "ICICIBANK", "UNOMINDA"];
  const desiredBear = ["FORCEMOT", "TATAELXSI", "CROMPTON"];

  const makePlaceholder = (sym: string, bull: boolean, idx: number): TerminalStock => {
    const meta = DEFAULT_HERO_META[sym] ?? [sym, "NSE F&O", 1200, bull ? 2.1 : -2.1];
    const [name, sector, base, pct] = meta;
    const ltp = Number((base * (1 + pct / 100)).toFixed(2));
    return enrichTerminalStock({
      symbol: sym,
      name,
      sector,
      ltp,
      prev_close: base,
      pct_change: pct,
      flow_cr: Number((310 - idx * 35).toFixed(1)),
      signed_flow_cr: bull ? 310 - idx * 35 : -(310 - idx * 35),
      volume_ratio: Number((2.4 - idx * 0.25).toFixed(2)),
      oi_change_pct: Number((12.4 - idx * 1.4).toFixed(1)),
      conviction: 91 - idx * 3,
      bias: bull ? "BULLISH" : "BEARISH",
      setup_label: bull ? "Demand OB Retest" : "Supply OB Rejection",
      ob_status: idx === 0 ? "AT OB" : "NEAR OB",
      ob_distance_pct: 0.28 + idx * 0.14,
      lot_size: 250,
      is_top_setup: true,
      rank: idx + 1,
    });
  };

  desiredBull.forEach((sym, i) => {
    const found = bySym.get(sym);
    bullHeroes.push(found ? { ...found, is_top_setup: true } : makePlaceholder(sym, true, i));
  });
  desiredBear.forEach((sym, i) => {
    const found = bySym.get(sym);
    bearHeroes.push(found ? { ...found, is_top_setup: true } : makePlaceholder(sym, false, i));
  });

  return { bullHeroes, bearHeroes };
}

export function computeVwapSeries(candles: OrderBlockCandle[]): VwapPoint[] {
  const out: VwapPoint[] = [];
  let cumPv = 0;
  let cumV = 0;
  for (const bar of candles) {
    const typical = (bar.high + bar.low + bar.close) / 3;
    const vol = Math.max(bar.volume, 1);
    cumPv += typical * vol;
    cumV += vol;
    out.push({ time: bar.time, value: Number((cumPv / cumV).toFixed(2)) });
  }
  return out;
}

export function formatShortPrice(val: number): string {
  return val.toLocaleString("en-IN", {
    minimumFractionDigits: val >= 1000 ? 0 : 2,
    maximumFractionDigits: val >= 1000 ? 1 : 2,
  });
}
