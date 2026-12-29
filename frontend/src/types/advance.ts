export type FlowBias = "BULLISH" | "BEARISH" | "NEUTRAL";

export interface BreadthSummary {
  total_scanned: number;
  bullish_count: number;
  bearish_count: number;
  neutral_count: number;
  bullish_pct: number;
  bearish_pct: number;
  ad_ratio: number;
  bull_flow_cr: number;
  bear_flow_cr: number;
  net_flow_cr: number;
}

export interface FlowStock {
  symbol: string;
  name: string;
  sector: string;
  ltp: number;
  prev_close: number;
  pct_change: number;
  flow_cr: number;
  signed_flow_cr: number;
  volume_ratio: number;
  oi_change_pct: number;
  conviction: number;
  bias: FlowBias;
  setup_label: string;
  ob_status: "AT OB" | "NEAR OB" | "TRENDING";
  ob_distance_pct: number;
  lot_size: number;
  is_top_setup: boolean;
  rank: number;
  build_up?: string;
  pack_label?: string;
  sparkline?: number[];
  support_zone?: [number, number];
  resistance_1?: number;
  risk_pct?: number;
  rr_ratio?: number;
  vwap?: number;
  oi_display?: string;
  signed_oi_pct?: number;
  time_slot?: string;
}

export type SankeyCategory =
  | "root"
  | "bull_pool"
  | "bear_pool"
  | "bull_sector"
  | "bear_sector"
  | "bull_stock"
  | "bear_stock";

export interface SankeyNode {
  name: string;
  category: SankeyCategory;
  depth: number;
  flow_cr: number;
  sector?: string;
  symbol?: string;
  pct_change?: number;
  is_top_setup?: boolean;
  rank?: number;
}

export interface SankeyLink {
  source: string;
  target: string;
  value: number;
  direction: "BULLISH" | "BEARISH";
}

export interface SankeyGraph {
  nodes: SankeyNode[];
  links: SankeyLink[];
}

export interface AdvanceSnapshot {
  ts: number;
  source: "live_engine" | "fallback";
  gap_rate_pct?: number;
  hero_symbols?: string[];
  breadth: BreadthSummary;
  sankey: SankeyGraph;
  top_bullish: FlowStock[];
  top_bearish: FlowStock[];
  all_stocks?: FlowStock[];
}

export interface OrderBlockCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OrderBlockZone {
  id: string;
  type: "DEMAND" | "SUPPLY";
  label: string;
  start_time: number;
  end_time: number;
  top: number;
  bottom: number;
  strength: number;
  volume_ratio: number;
  mitigated: boolean;
}

export interface VwapPoint {
  time: number;
  value: number;
}

export interface OrderBlockPayload {
  symbol: string;
  name: string;
  sector: string;
  interval: "5m" | "15m";
  ltp: number;
  pct_change: number;
  bias: "BULLISH" | "BEARISH";
  setup_label: string;
  flow_cr: number;
  signed_flow_cr: number;
  volume_ratio: number;
  conviction: number;
  candles: OrderBlockCandle[];
  order_blocks: OrderBlockZone[];
  primary_zone: OrderBlockZone | null;
  vwap?: number;
  vwap_delta_pct?: number;
  vwap_status?: string;
  vwap_series?: VwapPoint[];
  support_zone?: [number, number];
  resistance_1?: number;
  risk_pct?: number;
  rr_ratio?: number;
  oi_display?: string;
  chg_display?: string;
  conv_label?: string;
  pack_label?: string;
  build_up?: string;
}

export interface AnalystMetricCard {
  label: string;
  value: string;
  tone: "bull" | "bear" | "accent" | "warn" | "neutral";
}

export interface AnalystResponse {
  symbol: string | null;
  source: "nse_mcp" | "local_5y_engine" | "fallback";
  answer: string;
  metrics: AnalystMetricCard[];
  follow_ups: string[];
  ts: number;
}

export interface AnalystMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  symbol?: string | null;
  source?: "nse_mcp" | "local_5y_engine" | "fallback";
  metrics?: AnalystMetricCard[];
  follow_ups?: string[];
}
