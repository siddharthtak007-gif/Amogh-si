"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { consumeMcpStream, fetchMcpConfig } from "@/lib/mcp/api";
import type {
  McpLiveState,
  McpPublicConfig,
  McpSnapshotPayload,
  McpStatus,
} from "@/types/mcp";

const DEFAULT_CONFIG: McpPublicConfig = {
  configured: false,
  server_url: "",
  transport: "auto",
  has_auth: false,
  auth_masked: "",
  has_custom_headers: false,
  custom_header_keys: [],
  poll_interval_sec: 5,
  enabled: false,
  storage: "memory_dev",
  updated_at: null,
};

const DEFAULT_STATE: McpLiveState = {
  status: "disconnected",
  server_url: "",
  server_name: "",
  transport: "auto",
  sdk: "",
  poll_interval_sec: 5,
  symbol: "NIFTY",
  tool_count: 0,
  tools: [],
  last_error: null,
  last_sync_ts: null,
  last_latency_ms: null,
};

export function useMcpStream(symbol: string) {
  const [config, setConfig] = useState<McpPublicConfig>(DEFAULT_CONFIG);
  const [liveState, setLiveState] = useState<McpLiveState>(DEFAULT_STATE);
  const [snapshot, setSnapshot] = useState<McpSnapshotPayload | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  const refreshConfig = useCallback(async () => {
    try {
      const data = await fetchMcpConfig();
      setConfig(data.config);
      setLiveState(data.state);
      if (!data.config.enabled || data.state.status === "disconnected") {
        setSnapshot(null);
        setFallbackActive(false);
        setFallbackReason(null);
      }
    } catch {
      // Backend unreachable; stay gracefully on primary data feed
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const applyConfigUpdate = useCallback(
    (nextConfig: McpPublicConfig, nextState: McpLiveState) => {
      setConfig(nextConfig);
      setLiveState(nextState);
      if (!nextConfig.enabled || nextState.status === "disconnected") {
        setSnapshot(null);
        setFallbackActive(false);
        setFallbackReason(null);
      } else if (nextState.status === "connected") {
        setFallbackActive(false);
        setFallbackReason(null);
      } else if (nextState.status === "error") {
        setFallbackActive(true);
        setFallbackReason(nextState.last_error || "MCP connection failed");
      }
    },
    []
  );

  // Connect authenticated SSE stream whenever MCP is enabled
  useEffect(() => {
    if (!config.enabled || !config.configured) {
      return;
    }

    let cancelled = false;
    let attempt = 0;
    const controller = new AbortController();

    const startStream = async () => {
      if (cancelled) return;
      try {
        await consumeMcpStream(symbol, controller.signal, {
          onStatus: (nextState) => {
            if (cancelled) return;
            setLiveState(nextState);
            if (nextState.status === "connected") {
              attempt = 0;
              setFallbackActive(false);
              setFallbackReason(null);
            } else if (nextState.status === "error") {
              setFallbackActive(true);
              setFallbackReason(nextState.last_error || "MCP server error");
            }
          },
          onSnapshot: (payload) => {
            if (cancelled) return;
            setSnapshot(payload);
            setFallbackActive(false);
            setFallbackReason(null);
          },
          onFallback: (reason) => {
            if (cancelled) return;
            setFallbackActive(true);
            setFallbackReason(reason);
          },
          onError: (msg) => {
            if (cancelled) return;
            setFallbackActive(true);
            setFallbackReason(msg);
          },
        });
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : "MCP stream disconnected";
        setFallbackActive(true);
        setFallbackReason(msg);
        setLiveState((prev) => ({ ...prev, status: "error", last_error: msg }));
        const delay = Math.min(20_000, 2500 * 2 ** Math.min(attempt, 3));
        attempt += 1;
        retryTimerRef.current = window.setTimeout(() => {
          void startStream();
        }, delay);
      }
    };

    void startStream();

    return () => {
      cancelled = true;
      controller.abort();
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [config.enabled, config.configured, symbol]);

  const status: McpStatus = liveState.status;
  const isStreamingLive =
    config.enabled &&
    status === "connected" &&
    snapshot !== null &&
    snapshot.underlying === symbol.toUpperCase();

  return {
    config,
    liveState,
    status,
    snapshot,
    isStreamingLive,
    fallbackActive,
    fallbackReason,
    refreshConfig,
    applyConfigUpdate,
  };
}
