import type {
  Candle,
  ChainMetrics,
  OptionContract,
  PredictionOverlay,
} from "@/types/market";

export type McpStatus = "connected" | "connecting" | "disconnected" | "error";
export type McpTransport = "auto" | "streamable_http" | "sse";

export interface McpTool {
  name: string;
  description: string;
  capabilities: string[];
  input_schema?: Record<string, unknown>;
}

export interface McpPublicConfig {
  configured: boolean;
  server_url: string;
  transport: McpTransport;
  has_auth: boolean;
  auth_masked: string;
  has_custom_headers: boolean;
  custom_header_keys: string[];
  poll_interval_sec: number;
  enabled: boolean;
  storage: string;
  updated_at: string | null;
}

export interface McpLiveState {
  status: McpStatus;
  server_url: string;
  server_name: string;
  transport: string;
  sdk: string;
  poll_interval_sec: number;
  symbol: string;
  tool_count: number;
  tools: McpTool[];
  last_error: string | null;
  last_sync_ts: number | null;
  last_latency_ms: number | null;
}

export interface McpConfigResponse {
  config: McpPublicConfig;
  state: McpLiveState;
}

export interface McpTestResponse {
  ok: boolean;
  transport: string;
  sdk: string;
  server_name: string;
  latency_ms: number;
  tools: McpTool[];
}

export interface McpConnectPayload {
  server_url: string;
  transport: McpTransport;
  auth_token?: string;
  custom_headers?: Record<string, string>;
  poll_interval_sec: number;
  symbol: string;
}

export interface McpSnapshotPayload {
  source: "mcp_live";
  server_name?: string;
  ts: number;
  underlying: string;
  spot: number;
  candles: Candle[];
  chain: OptionContract[];
  metrics: ChainMetrics | null;
  prediction: PredictionOverlay | null;
  latency_ms?: number | null;
  instrument?: {
    symbol: string;
    name: string;
    segment?: string;
    lot_size?: number;
  } | null;
}
