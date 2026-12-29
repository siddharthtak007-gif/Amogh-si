import type {
  CopilotAnalyzeResponse,
  CopilotPortfolioResponse,
  CopilotScanResponse,
  CopilotSetup,
  TradePlanRequest,
  TradePlanResponse,
} from "@/types/copilot";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

export async function fetchCopilotScan(minScore = 75): Promise<CopilotScanResponse> {
  const res = await fetch(`${API_URL}/api/copilot/scan?min_score=${minScore}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Scan failed (HTTP ${res.status})`);
  }
  return (await res.json()) as CopilotScanResponse;
}

export async function analyzeCopilotSetup(
  setup: CopilotSetup,
  options: {
    indiaVix: number;
    totalCapital: number;
    maxRiskPct: number;
    horizonCandles?: number;
  }
): Promise<CopilotAnalyzeResponse> {
  const res = await fetch(`${API_URL}/api/copilot/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      symbol: setup.symbol,
      option_symbol: setup.option_symbol,
      direction: setup.direction,
      option_type: setup.option_type,
      spot: setup.spot,
      entry_price: setup.entry_price,
      stop_loss: setup.stop_loss,
      target_price: setup.target_price,
      lot_size: setup.lot_size,
      delta: setup.delta,
      theta: setup.theta,
      score: setup.score,
      oi_trend: setup.oi_trend,
      oi_change_pct: setup.oi_change_pct,
      pcr: setup.pcr,
      india_vix: options.indiaVix,
      horizon_candles: options.horizonCandles ?? 18,
      total_capital: options.totalCapital,
      max_risk_pct: options.maxRiskPct,
      underlying_key: setup.underlying_key,
    }),
  });
  if (!res.ok) {
    throw new Error(`Analyze failed (HTTP ${res.status})`);
  }
  return (await res.json()) as CopilotAnalyzeResponse;
}

export async function submitPaperTrade(payload: {
  setup: CopilotSetup;
  analysis: CopilotAnalyzeResponse;
  totalCapital: number;
  maxRiskPct: number;
  dailyMaxLoss: number;
}): Promise<{ ok: boolean; persistence: string; message?: string }> {
  const { setup, analysis, totalCapital, maxRiskPct, dailyMaxLoss } = payload;
  const res = await fetch(`${API_URL}/api/copilot/paper-trade`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      symbol: setup.symbol,
      option_symbol: setup.option_symbol,
      option_type: setup.option_type,
      strike: setup.strike,
      lot_size: setup.lot_size,
      entry_price: setup.entry_price,
      stop_loss: setup.stop_loss,
      target_price: setup.target_price,
      total_capital: totalCapital,
      max_risk_pct: maxRiskPct,
      daily_max_loss: dailyMaxLoss,
      score: setup.score,
      tm_target_prob: analysis.time_machine.target_hit_prob,
      tm_expected_value: analysis.time_machine.expected_value_inr,
      thesis: analysis.ai_thesis.raw_text,
      instrument_key: setup.instrument_key,
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.detail || `Trade blocked (HTTP ${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return { ok: true, persistence: body.persistence || "supabase" };
}

export async function fetchCopilotPortfolio(
  dailyMaxLoss: number
): Promise<CopilotPortfolioResponse> {
  const res = await fetch(
    `${API_URL}/api/copilot/portfolio?daily_max_loss=${encodeURIComponent(dailyMaxLoss)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`Portfolio fetch failed (HTTP ${res.status})`);
  }
  return (await res.json()) as CopilotPortfolioResponse;
}

export async function generateTradePlan(
  payload: TradePlanRequest
): Promise<TradePlanResponse> {
  const res = await fetch(`${API_URL}/api/copilot/trade-plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { detail?: string }).detail || `Trade plan failed (HTTP ${res.status})`
    );
  }
  return (await res.json()) as TradePlanResponse;
}
