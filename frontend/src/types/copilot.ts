export interface CopilotCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CopilotOiBar {
  strike: number;
  ce_oi_chg_pct: number;
  pe_oi_chg_pct: number;
  is_atm: boolean;
}

export interface CopilotScoreBreakdown {
  price_action: number;
  oi_buildup: number;
  volume_spike: number;
  greeks_vix: number;
}

export interface CopilotSetup {
  symbol: string;
  name: string;
  sector: string;
  direction: "BULLISH" | "BEARISH";
  option_type: "CE" | "PE";
  strike: number;
  option_symbol: string;
  instrument_key: string;
  underlying_key: string;
  spot: number;
  vwap: number;
  entry_price: number;
  stop_loss: number;
  target_price: number;
  sl_points: number;
  target_points: number;
  rr_ratio: number;
  lot_size: number;
  delta: number;
  theta: number;
  pcr: number;
  oi_change_pct: number;
  oi_trend: string;
  vol_ratio: number;
  price_change_pct: number;
  score: number;
  score_breakdown: CopilotScoreBreakdown;
  candles: CopilotCandle[];
  oi_bars: CopilotOiBar[];
}

export interface CopilotRegime {
  india_vix: number;
  nifty_pcr: number;
  fii_net_cr: number;
  dii_net_cr: number;
  bias: "BULLISH" | "BEARISH";
  vix_status: "NORMAL" | "ELEVATED" | "SPIKE";
}

export interface CopilotScanResponse {
  ts: number;
  source: "upstox_live" | "fallback_snapshot";
  min_score: number;
  count: number;
  regime: CopilotRegime;
  setups: CopilotSetup[];
  integrations?: {
    upstox: boolean;
    supabase: boolean;
    gemini: boolean;
  };
}

export interface CopilotSizing {
  total_capital: number;
  max_risk_pct: number;
  max_risk_inr: number;
  risk_per_lot_inr: number;
  lots: number;
  qty: number;
}

export interface CopilotTimeMachine {
  target_hit_prob: number;
  sl_hit_prob: number;
  timeout_prob: number;
  expected_value_inr: number;
  median_pnl_inr: number;
  p10_pnl_inr: number;
  p90_pnl_inr: number;
  paths: number;
  horizon_candles: number;
  theta_cost_inr: number;
  slippage_brokerage_inr: number;
  lots_simulated: number;
  qty_simulated: number;
}

export interface CopilotThesis {
  source: "gemini_live" | "deterministic_fallback";
  model: string;
  bullets: string[];
  raw_text: string;
}

export interface CopilotAnalyzeResponse {
  symbol: string;
  option_symbol: string;
  returns_source: string;
  rr_ratio: number;
  sizing: CopilotSizing;
  time_machine: CopilotTimeMachine;
  ai_thesis: CopilotThesis;
}

export interface CopilotKillSwitch {
  status: "ACTIVE" | "LOCKED";
  locked: boolean;
  today_pnl_inr: number;
  daily_max_loss_inr: number;
  remaining_risk_inr: number;
  persistence: "supabase" | "memory_dev";
  trade_date: string;
}

export interface CopilotPaperTrade {
  id?: string;
  created_at?: string;
  closed_at?: string | null;
  trade_date?: string;
  symbol: string;
  option_symbol: string;
  option_type: "CE" | "PE";
  strike: number;
  side: "BUY" | "SELL";
  lot_size: number;
  lots: number;
  qty: number;
  entry_price: number;
  stop_loss: number;
  target_price: number;
  exit_price?: number | null;
  current_ltp?: number | null;
  net_pnl: number;
  mtm_pnl?: number;
  status: "OPEN" | "CLOSED_TP" | "CLOSED_SL" | "CLOSED_MANUAL";
  score?: number | null;
  tm_target_prob?: number | null;
  tm_expected_value?: number | null;
  thesis?: string | null;
}

export interface CopilotPortfolioResponse {
  persistence: "supabase" | "memory_dev";
  trade_date: string;
  realized_pnl_inr: number;
  unrealized_pnl_inr: number;
  total_mtm_pnl_inr: number;
  open_count: number;
  closed_count: number;
  kill_switch: CopilotKillSwitch;
  open_trades: CopilotPaperTrade[];
  closed_trades: CopilotPaperTrade[];
}

export type TradePlanSegment = "EQUITY" | "FNO";

export interface TradePlanRequest {
  symbol: string;
  capital: number;
  risk_percent: number;
  segment: TradePlanSegment;
}

export interface TradePlanResponse {
  symbol: string;
  segment: TradePlanSegment;
  data_source?: "mcp_live" | "upstox_live" | "fallback_snapshot";
  skills_used?: string[];
  ltp: number;
  action: "BUY" | "SELL" | "WAIT";
  entry_price: number;
  stop_loss: number;
  target_price: number;
  lot_size: number;
  recommended_qty: number;
  recommended_lots: number;
  max_risk_inr: number;
  risk_budget_inr?: number;
  risk_reward: string;
  rationale: string;
  rationale_source?: "gemini_live" | "deterministic_fallback";
  model?: string;
  source?: "mcp_live" | "upstox_live" | "fallback_snapshot";
  atr?: number;
  rsi?: number;
  support?: number;
  resistance?: number;
  vwap?: number;
}
