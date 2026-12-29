import type {
  AdvanceSnapshot,
  AnalystResponse,
  FlowStock,
  OrderBlockCandle,
  OrderBlockPayload,
  OrderBlockZone,
  SankeyLink,
  SankeyNode,
} from "@/types/advance";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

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

const FALLBACK_BULL: Array<[string, string, string, number, number]> = [
  ["FORTIS", "Fortis Healthcare", "Pharma", 695, 2.84],
  ["UNOMINDA", "Uno Minda Ltd", "Auto", 1045, 3.16],
  ["RELIANCE", "Reliance Industries", "Energy", 2980, 4.18],
  ["ICICIBANK", "ICICI Bank", "Banking", 1280, 3.64],
  ["TCS", "Tata Consultancy Services", "IT", 4150, 3.21],
  ["TRENT", "Trent Limited", "Consumer", 6980, 2.95],
  ["BEL", "Bharat Electronics", "Defence", 298, 2.84],
  ["HDFCBANK", "HDFC Bank", "Banking", 1720, 2.66],
  ["INFY", "Infosys", "IT", 1890, 2.52],
  ["M&M", "Mahindra & Mahindra", "Auto", 3040, 2.41],
  ["SUNPHARMA", "Sun Pharma", "Pharma", 1780, 2.28],
  ["HAL", "Hindustan Aeronautics", "Defence", 4290, 2.15],
  ["BSE", "BSE Limited", "Financials", 5240, 2.04],
  ["COFORGE", "Coforge", "IT", 8640, 1.96],
  ["BHARTIARTL", "Bharti Airtel", "Telecom", 1650, 1.88],
  ["LT", "Larsen & Toubro", "Infra", 3620, 1.79],
  ["PERSISTENT", "Persistent Systems", "IT", 5980, 1.72],
  ["TITAN", "Titan Company", "Consumer", 3450, 1.65],
  ["BAJFINANCE", "Bajaj Finance", "Financials", 7250, 1.54],
  ["ZOMATO", "Zomato", "IT", 268, 1.48],
];

const FALLBACK_BEAR: Array<[string, string, string, number, number]> = [
  ["FORCEMOT", "Force Motors Ltd", "Auto", 7480, -3.62],
  ["TATAELXSI", "Tata Elxsi", "IT", 7050, -3.18],
  ["CROMPTON", "Crompton Greaves Consumer", "Durables", 392, -2.74],
  ["INDUSINDBK", "IndusInd Bank", "Banking", 1040, -3.92],
  ["TATASTEEL", "Tata Steel", "Metals", 148, -3.48],
  ["ASIANPAINT", "Asian Paints", "Chemicals", 2450, -3.14],
  ["TATAMOTORS", "Tata Motors", "Auto", 980, -2.86],
  ["HINDALCO", "Hindalco Industries", "Metals", 645, -2.64],
  ["VEDL", "Vedanta", "Metals", 458, -2.45],
  ["ONGC", "ONGC", "Energy", 252, -2.31],
  ["UPL", "UPL Limited", "Chemicals", 548, -2.19],
  ["BPCL", "Bharat Petroleum", "Energy", 308, -2.08],
  ["BANDHANBNK", "Bandhan Bank", "Banking", 172, -1.96],
  ["DLF", "DLF Limited", "Realty", 835, -1.87],
  ["SAIL", "SAIL", "Metals", 118, -1.79],
  ["DABUR", "Dabur India", "FMCG", 522, -1.68],
  ["NESTLEIND", "Nestle India", "FMCG", 2240, -1.61],
  ["DRREDDY", "Dr. Reddy's Labs", "Pharma", 1295, -1.52],
  ["HEROMOTOCO", "Hero MotoCorp", "Auto", 4420, -1.44],
  ["COALINDIA", "Coal India", "Metals", 412, -1.36],
];

function buildFallbackSnapshot(): AdvanceSnapshot {
  const bullSetups = [
    "Demand OB Retest",
    "Institutional Accumulation",
    "VWAP Breakout Surge",
  ];
  const bearSetups = [
    "Supply OB Rejection",
    "Institutional Distribution",
    "VWAP Breakdown",
  ];

  const makeRow = (
    item: [string, string, string, number, number],
    idx: number,
    bull: boolean
  ): FlowStock => {
    const [symbol, name, sector, base, pctBase] = item;
    // Fixed deterministic seed (no time-bucket random jitter)
    const r = seededRand(hashStr(symbol));
    const pct = Number(pctBase.toFixed(2));
    const ltp = Number((base * (1 + pct / 100)).toFixed(2));
    const flow = Number((120 + Math.abs(pct) * 85 + (20 - idx) * 14).toFixed(1));
    return {
      symbol,
      name,
      sector,
      ltp,
      prev_close: base,
      pct_change: pct,
      flow_cr: flow,
      signed_flow_cr: bull ? flow : -flow,
      volume_ratio: Number((1.4 + (20 - idx) * 0.12 + r() * 0.2).toFixed(2)),
      oi_change_pct: Number((6 + Math.abs(pct) * 2.8 + r() * 1.5).toFixed(1)),
      conviction: Math.min(97, Math.max(58, Math.round(94 - idx * 1.4))),
      bias: bull ? "BULLISH" : "BEARISH",
      setup_label: bull
        ? bullSetups[idx % bullSetups.length]
        : bearSetups[idx % bearSetups.length],
      ob_status: idx < 3 ? "AT OB" : idx < 10 ? "NEAR OB" : "TRENDING",
      ob_distance_pct: Number((0.18 + idx * 0.08).toFixed(2)),
      lot_size: 250,
      is_top_setup: idx < 3,
      rank: idx + 1,
    };
  };

  const topBull = FALLBACK_BULL.map((item, i) => makeRow(item, i, true));
  const topBear = FALLBACK_BEAR.map((item, i) => makeRow(item, i, false));

  const bullFlowTotal = Number(
    (topBull.reduce((a, b) => a + b.flow_cr, 0) * 1.8).toFixed(1)
  );
  const bearFlowTotal = Number(
    (topBear.reduce((a, b) => a + b.flow_cr, 0) * 1.8).toFixed(1)
  );

  const bullCount = 42;
  const bearCount = 170;
  const neutralCount = 0;

  const nodesMap = new Map<string, SankeyNode>();
  const links: SankeyLink[] = [];
  const root = "Institutional Capital";
  const bullPool = "Bullish Inflow";
  const bearPool = "Bearish Outflow";

  nodesMap.set(root, {
    name: root,
    category: "root",
    depth: 0,
    flow_cr: Number((bullFlowTotal + bearFlowTotal).toFixed(1)),
  });
  nodesMap.set(bullPool, {
    name: bullPool,
    category: "bull_pool",
    depth: 1,
    flow_cr: bullFlowTotal,
  });
  nodesMap.set(bearPool, {
    name: bearPool,
    category: "bear_pool",
    depth: 1,
    flow_cr: bearFlowTotal,
  });

  links.push(
    {
      source: root,
      target: bullPool,
      value: bullFlowTotal,
      direction: "BULLISH",
    },
    {
      source: root,
      target: bearPool,
      value: bearFlowTotal,
      direction: "BEARISH",
    }
  );

  const bullSectors = new Map<string, number>();
  for (const s of topBull.slice(0, 8)) {
    bullSectors.set(s.sector, (bullSectors.get(s.sector) ?? 0) + s.flow_cr);
  }
  for (const [sector, val] of bullSectors) {
    const key = `${sector} ↑`;
    nodesMap.set(key, {
      name: key,
      category: "bull_sector",
      depth: 2,
      sector,
      flow_cr: Number(val.toFixed(1)),
    });
    links.push({
      source: bullPool,
      target: key,
      value: Number(val.toFixed(1)),
      direction: "BULLISH",
    });
  }
  for (const s of topBull.slice(0, 8)) {
    nodesMap.set(s.symbol, {
      name: s.symbol,
      symbol: s.symbol,
      category: "bull_stock",
      depth: 3,
      pct_change: s.pct_change,
      flow_cr: s.flow_cr,
      is_top_setup: s.is_top_setup,
      rank: s.rank,
    });
    links.push({
      source: `${s.sector} ↑`,
      target: s.symbol,
      value: s.flow_cr,
      direction: "BULLISH",
    });
  }

  const bearSectors = new Map<string, number>();
  for (const s of topBear.slice(0, 8)) {
    bearSectors.set(s.sector, (bearSectors.get(s.sector) ?? 0) + s.flow_cr);
  }
  for (const [sector, val] of bearSectors) {
    const key = `${sector} ↓`;
    nodesMap.set(key, {
      name: key,
      category: "bear_sector",
      depth: 2,
      sector,
      flow_cr: Number(val.toFixed(1)),
    });
    links.push({
      source: bearPool,
      target: key,
      value: Number(val.toFixed(1)),
      direction: "BEARISH",
    });
  }
  for (const s of topBear.slice(0, 8)) {
    nodesMap.set(s.symbol, {
      name: s.symbol,
      symbol: s.symbol,
      category: "bear_stock",
      depth: 3,
      pct_change: s.pct_change,
      flow_cr: s.flow_cr,
      is_top_setup: s.is_top_setup,
      rank: s.rank,
    });
    links.push({
      source: `${s.sector} ↓`,
      target: s.symbol,
      value: s.flow_cr,
      direction: "BEARISH",
    });
  }

  return {
    ts: Math.floor(Date.now() / 1000),
    source: "fallback",
    gap_rate_pct: 1.18,
    hero_symbols: ["FORTIS", "ICICIBANK", "UNOMINDA", "FORCEMOT", "TATAELXSI", "CROMPTON"],
    breadth: {
      total_scanned: bullCount + bearCount + neutralCount,
      bullish_count: bullCount,
      bearish_count: bearCount,
      neutral_count: neutralCount,
      bullish_pct: Number(((bullCount / 212) * 100).toFixed(1)),
      bearish_pct: Number(((bearCount / 212) * 100).toFixed(1)),
      ad_ratio: Number((bullCount / bearCount).toFixed(2)),
      bull_flow_cr: bullFlowTotal,
      bear_flow_cr: bearFlowTotal,
      net_flow_cr: Number((bullFlowTotal - bearFlowTotal).toFixed(1)),
    },
    sankey: { nodes: Array.from(nodesMap.values()), links },
    top_bullish: topBull,
    top_bearish: topBear,
    all_stocks: [...topBull, ...topBear],
  };
}

function buildFallbackOrderBlocks(
  symbol: string,
  interval: "5m" | "15m",
  meta?: FlowStock | null
): OrderBlockPayload {
  const sym = symbol.toUpperCase();
  const isBear =
    meta?.bias === "BEARISH" ||
    FALLBACK_BEAR.some((row) => row[0] === sym);
  const bias: "BULLISH" | "BEARISH" = isBear ? "BEARISH" : "BULLISH";
  const baseLtp =
    meta?.ltp ??
    FALLBACK_BULL.find((r) => r[0] === sym)?.[3] ??
    FALLBACK_BEAR.find((r) => r[0] === sym)?.[3] ??
    1500;
  const pct = meta?.pct_change ?? (bias === "BULLISH" ? 2.45 : -2.25);

  const stepSec = interval === "15m" ? 900 : 300;
  const bars = 88;
  const now = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
  const rand = seededRand(hashStr(`ob:${sym}:${interval}`));
  const candles: OrderBlockCandle[] = [];
  let p = baseLtp * (bias === "BULLISH" ? 0.985 : 1.015);

  for (let i = 0; i < bars; i += 1) {
    const t = now - (bars - 1 - i) * stepSec;
    let delta = (rand() - 0.48) * 0.0036 + (bias === "BULLISH" ? 0.0003 : -0.0003);
    let vol = 38000 + rand() * 24000;
    if (i === 28 || i === 56) {
      delta = bias === "BULLISH" ? 0.0082 : -0.0082;
      vol *= 2.8;
    } else if (i === 27 || i === 55) {
      delta = bias === "BULLISH" ? -0.0022 : 0.0022;
      vol *= 1.4;
    }
    const o = p;
    const c = Math.max(1, o * (1 + delta));
    const h = Math.max(o, c) * (1 + rand() * 0.0018);
    const l = Math.min(o, c) * (1 - rand() * 0.0018);
    candles.push({
      time: t,
      open: Number(o.toFixed(2)),
      high: Number(h.toFixed(2)),
      low: Number(l.toFixed(2)),
      close: Number(c.toFixed(2)),
      volume: Math.round(vol),
    });
    p = c;
  }

  const last = candles[candles.length - 1];
  const scale = baseLtp / Math.max(last.close, 0.01);
  for (const c of candles) {
    c.open = Number((c.open * scale).toFixed(2));
    c.high = Number((c.high * scale).toFixed(2));
    c.low = Number((c.low * scale).toFixed(2));
    c.close = Number((c.close * scale).toFixed(2));
  }

  const c1 = candles[27];
  const c2 = candles[55];
  const lastTime = candles[candles.length - 1].time;

  const mkZone = (
    id: string,
    c: OrderBlockCandle,
    type: "DEMAND" | "SUPPLY",
    strength: number
  ): OrderBlockZone => {
    const pad = Math.max(baseLtp * 0.0028, 0.4);
    const bottom = type === "DEMAND" ? Math.min(c.low, c.close - pad * 0.2) : c.open;
    const top = type === "DEMAND" ? Math.max(c.open, bottom + pad) : Math.max(c.high, bottom + pad);
    return {
      id,
      type,
      label: type === "DEMAND" ? "Bullish Demand OB" : "Bearish Supply OB",
      start_time: c.time,
      end_time: lastTime,
      top: Number(top.toFixed(2)),
      bottom: Number(bottom.toFixed(2)),
      strength,
      volume_ratio: 2.45,
      mitigated: false,
    };
  };

  const zType: "DEMAND" | "SUPPLY" = bias === "BULLISH" ? "DEMAND" : "SUPPLY";
  const zones = [mkZone("ob-1", c2, zType, 91), mkZone("ob-2", c1, zType, 82)];

  return {
    symbol: sym,
    name: meta?.name ?? sym,
    sector: meta?.sector ?? "NSE F&O",
    interval,
    ltp: baseLtp,
    pct_change: pct,
    bias,
    setup_label:
      meta?.setup_label ??
      (bias === "BULLISH" ? "Demand OB Retest" : "Supply OB Rejection"),
    flow_cr: meta?.flow_cr ?? 420.5,
    signed_flow_cr: meta?.signed_flow_cr ?? (bias === "BULLISH" ? 420.5 : -420.5),
    volume_ratio: meta?.volume_ratio ?? 2.34,
    conviction: meta?.conviction ?? 88,
    candles,
    order_blocks: zones,
    primary_zone: zones[0],
  };
}

export async function fetchBreadthFlow(): Promise<AdvanceSnapshot> {
  try {
    const res = await fetch(`${API_URL}/api/advance/breadth-flow`, {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as AdvanceSnapshot;
    if (!data?.breadth || !Array.isArray(data.top_bullish)) {
      throw new Error("Invalid payload");
    }
    return { ...data, source: "live_engine" };
  } catch {
    return buildFallbackSnapshot();
  }
}

export async function fetchOrderBlocks(
  symbol: string,
  interval: "5m" | "15m" = "5m",
  meta?: FlowStock | null
): Promise<OrderBlockPayload> {
  try {
    const res = await fetch(
      `${API_URL}/api/advance/stock/${encodeURIComponent(
        symbol
      )}/order-blocks?interval=${interval}&bars=96`,
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as OrderBlockPayload;
  } catch {
    return buildFallbackOrderBlocks(symbol, interval, meta);
  }
}

export async function askNseMcpAnalyst(
  message: string,
  symbol?: string | null
): Promise<AnalystResponse> {
  try {
    const res = await fetch(`${API_URL}/api/advance/analyst/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, symbol: symbol || null }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as AnalystResponse;
  } catch {
    const label = symbol || "NSE F&O Universe";
    return {
      symbol: symbol ?? null,
      source: "fallback",
      answer:
        `**${label} — Offline 5Y Preview**\n\n` +
        `Backend API (\`${API_URL}/api/advance/analyst/chat\`) is currently unreachable. ` +
        `Start FastAPI on port 8000 (or set \`NSE_MCP_URL\` in \`backend/.env\`) to query live 5-year historical data, volume percentiles, and delivery conviction.`,
      metrics: [
        { label: "Status", value: "Offline", tone: "warn" },
        { label: "Horizon", value: "5Y Daily", tone: "accent" },
        { label: "Scope", value: symbol || "212 F&O", tone: "neutral" },
      ],
      follow_ups: [
        "Retry 5Y volume trend scan",
        "Summarize institutional flow",
      ],
      ts: Math.floor(Date.now() / 1000),
    };
  }
}
