"use client";

import { useEffect, useState } from "react";
import {
  connectMcp,
  disconnectMcp,
  testMcpConnection,
} from "@/lib/mcp/api";
import type {
  McpLiveState,
  McpPublicConfig,
  McpStatus,
  McpTool,
  McpTransport,
} from "@/types/mcp";

interface Props {
  open: boolean;
  isDark: boolean;
  activeSymbol: string;
  config: McpPublicConfig;
  liveState: McpLiveState;
  onClose: () => void;
  onUpdated: (config: McpPublicConfig, state: McpLiveState) => void;
}

const STATUS_META: Record<McpStatus, { label: string; dot: string; pill: string }> = {
  connected: {
    label: "Connected",
    dot: "bg-emerald-400 shadow-[0_0_8px_#34d399]",
    pill: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  connecting: {
    label: "Connecting",
    dot: "bg-amber-400 animate-pulse",
    pill: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  disconnected: {
    label: "Disconnected",
    dot: "bg-slate-400",
    pill: "border-white/15 bg-white/[0.06] text-slate-300",
  },
  error: {
    label: "Error",
    dot: "bg-rose-400 shadow-[0_0_8px_#fb7185]",
    pill: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
};

export default function McpSettingsModal({
  open,
  isDark,
  activeSymbol,
  config,
  liveState,
  onClose,
  onUpdated,
}: Props) {
  const [serverUrl, setServerUrl] = useState(config.server_url || "");
  const [transport, setTransport] = useState<McpTransport>(config.transport || "auto");
  const [authToken, setAuthToken] = useState("");
  const [showAuth, setShowAuth] = useState(false);
  const [customHeadersText, setCustomHeadersText] = useState("");
  const [pollInterval, setPollInterval] = useState(config.poll_interval_sec || 5);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    tools: McpTool[];
    latency?: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setServerUrl(config.server_url || "");
    setTransport(config.transport || "auto");
    setPollInterval(config.poll_interval_sec || 5);
    setAuthToken("");
    setErrorMsg(null);
  }, [open, config]);

  if (!open) return null;

  const parseHeadersInput = (): Record<string, string> | undefined => {
    const trimmed = customHeadersText.trim();
    if (!trimmed) return undefined;
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Custom headers must be a JSON object, e.g. {\"X-API-Key\": \"...\"}.");
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (k.trim()) out[k.trim()] = String(v ?? "").trim();
    }
    return out;
  };

  const handleTest = async () => {
    setTesting(true);
    setErrorMsg(null);
    setTestResult(null);
    try {
      const headers = parseHeadersInput();
      const res = await testMcpConnection({
        server_url: serverUrl.trim(),
        transport,
        auth_token: authToken.trim() || undefined,
        custom_headers: headers,
      });
      setTestResult({
        ok: true,
        latency: res.latency_ms,
        tools: res.tools,
        message: `Handshake OK with ${res.server_name} (${res.transport} · ${res.latency_ms}ms · ${res.tools.length} tool(s))`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Test connection failed";
      setErrorMsg(msg);
      setTestResult({ ok: false, message: msg, tools: [] });
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const headers = parseHeadersInput();
      const res = await connectMcp({
        server_url: serverUrl.trim(),
        transport,
        auth_token: authToken.trim() || undefined,
        custom_headers: headers,
        poll_interval_sec: pollInterval,
        symbol: activeSymbol,
      });
      onUpdated(res.config, res.state);
      if (!res.ok) {
        setErrorMsg(res.error || "Saved configuration, but connection failed.");
      } else {
        setAuthToken("");
        setTestResult({
          ok: true,
          latency: res.state.last_latency_ms ?? undefined,
          tools: res.state.tools,
          message: `Connected & streaming ${activeSymbol} every ${pollInterval}s`,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save & connect MCP");
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await disconnectMcp();
      onUpdated(res.config, res.state);
      setTestResult(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to disconnect MCP");
    } finally {
      setSaving(false);
    }
  };

  const badge = STATUS_META[liveState.status];
  const discoveredTools = testResult?.tools.length ? testResult.tools : liveState.tools;

  const surfaceCls = isDark
    ? "border-[#3B82F6]/30 bg-[#080f22]/[0.96] text-white"
    : "border-slate-200 bg-white text-slate-900";
  const inputCls = isDark
    ? "border-white/[0.12] bg-[#040814] text-white placeholder:text-slate-500 focus:border-[#3B82F6]"
    : "border-slate-300 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-blue-600";
  const mutedCls = isDark ? "text-slate-400" : "text-slate-500";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mcp-settings-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-2xl overflow-hidden rounded-2xl border shadow-[0_28px_80px_rgba(0,0,0,0.75)] ${surfaceCls}`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b px-6 py-4 ${
            isDark ? "border-white/[0.08]" : "border-slate-200"
          }`}
        >
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
              Settings · MCP Data Connection
            </p>
            <h2 id="mcp-settings-title" className="mt-1 text-lg font-bold tracking-tight">
              NSE Live Data MCP Client
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${
                isDark ? badge.pill : "border-slate-300 bg-slate-100 text-slate-800"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
              {badge.label}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className={`rounded-lg px-2.5 py-1.5 text-sm transition ${
                isDark ? "text-slate-400 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="max-h-[76vh] space-y-4 overflow-y-auto px-6 py-5 text-xs">
          {/* Server URL + Transport */}
          <div className="grid gap-3 sm:grid-cols-[1fr_170px]">
            <label className="block">
              <span className={`mb-1.5 block font-semibold ${mutedCls}`}>
                MCP Server URL (SSE / Streamable HTTP)
              </span>
              <input
                type="url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://your-nse-mcp.example.com/mcp"
                className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-xs outline-none transition ${inputCls}`}
              />
            </label>
            <label className="block">
              <span className={`mb-1.5 block font-semibold ${mutedCls}`}>Transport</span>
              <select
                value={transport}
                onChange={(e) => setTransport(e.target.value as McpTransport)}
                className={`w-full rounded-xl border px-3 py-2.5 text-xs outline-none transition ${inputCls}`}
              >
                <option value="auto">Auto-detect</option>
                <option value="streamable_http">Streamable HTTP</option>
                <option value="sse">SSE</option>
              </select>
            </label>
          </div>

          {/* Auth Token / API Key + Poll Interval */}
          <div className="grid gap-3 sm:grid-cols-[1fr_170px]">
            <label className="block">
              <div className="mb-1.5 flex items-center justify-between">
                <span className={`font-semibold ${mutedCls}`}>
                  API Key / Bearer Token (optional, encrypted)
                </span>
                {config.has_auth && (
                  <span className="font-mono text-[10px] text-emerald-400">
                    Saved: {config.auth_masked}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showAuth ? "text" : "password"}
                  value={authToken}
                  onChange={(e) => setAuthToken(e.target.value)}
                  placeholder={config.has_auth ? "Leave blank to keep saved token" : "Bearer token or API key"}
                  autoComplete="off"
                  className={`w-full rounded-xl border px-3.5 py-2.5 pr-16 font-mono text-xs outline-none transition ${inputCls}`}
                />
                <button
                  type="button"
                  onClick={() => setShowAuth((v) => !v)}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[10px] font-semibold ${mutedCls} hover:underline`}
                >
                  {showAuth ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            <label className="block">
              <span className={`mb-1.5 block font-semibold ${mutedCls}`}>Poll Interval</span>
              <select
                value={pollInterval}
                onChange={(e) => setPollInterval(Number(e.target.value))}
                className={`w-full rounded-xl border px-3 py-2.5 font-mono text-xs outline-none transition ${inputCls}`}
              >
                <option value={3}>3 sec</option>
                <option value={5}>5 sec (default)</option>
                <option value={10}>10 sec</option>
                <option value={15}>15 sec</option>
                <option value={30}>30 sec</option>
              </select>
            </label>
          </div>

          {/* Optional Custom Headers JSON */}
          <label className="block">
            <div className="mb-1.5 flex items-center justify-between">
              <span className={`font-semibold ${mutedCls}`}>
                Custom Headers JSON (optional, encrypted)
              </span>
              {config.has_custom_headers && (
                <span className="font-mono text-[10px] text-emerald-400">
                  Saved keys: {config.custom_header_keys.join(", ")}
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={customHeadersText}
              onChange={(e) => setCustomHeadersText(e.target.value)}
              placeholder={'{"X-API-Key": "your-key"}'}
              className={`w-full resize-none rounded-xl border px-3.5 py-2 font-mono text-[11px] outline-none transition ${inputCls}`}
            />
          </label>

          {/* Error or Success Callout */}
          {(errorMsg || liveState.last_error) && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              {errorMsg || liveState.last_error}
            </div>
          )}
          {testResult?.ok && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
              {testResult.message}
            </div>
          )}

          {/* Discovered Tools Panel */}
          <div
            className={`rounded-xl border p-3.5 ${
              isDark ? "border-white/[0.08] bg-[#040814]/80" : "border-slate-200 bg-slate-50"
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                Discovered NSE Tools ({discoveredTools.length})
              </span>
              <span className={`font-mono text-[10px] ${mutedCls}`}>
                Storage: {config.storage === "supabase" ? "Encrypted Cloud" : "Encrypted Session"}
              </span>
            </div>

            {discoveredTools.length === 0 ? (
              <p className={`text-[11px] ${mutedCls}`}>
                Click <strong>Test Connection</strong> to run the MCP handshake and inspect available Option Chain, Quote, Futures, OI, and Greeks tools.
              </p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {discoveredTools.map((tool) => (
                  <div
                    key={tool.name}
                    className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 ${
                      isDark ? "border-white/[0.06] bg-white/[0.02]" : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-semibold">{tool.name}</p>
                      {tool.description && (
                        <p className={`mt-0.5 line-clamp-1 text-[10.5px] ${mutedCls}`}>
                          {tool.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {tool.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="rounded-md bg-[#1D63FF]/20 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-[#93C5FD]"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className={`text-[10.5px] leading-relaxed ${mutedCls}`}>
            If the MCP server disconnects or errors, AMOGH automatically falls back to the primary market feed with a non-intrusive status banner so trading views stay uninterrupted.
          </p>
        </div>

        {/* Footer Actions */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4 ${
            isDark ? "border-white/[0.08] bg-[#050a18]" : "border-slate-200 bg-slate-50"
          }`}
        >
          <button
            type="button"
            disabled={testing || saving || !serverUrl.trim()}
            onClick={() => void handleTest()}
            className="btn-glass px-4 py-2 text-xs font-semibold disabled:opacity-45"
          >
            {testing ? "Testing…" : "Test Connection"}
          </button>

          <div className="flex items-center gap-2.5">
            {config.enabled && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDisconnect()}
                className="rounded-xl border border-rose-500/40 bg-rose-500/[0.12] px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-45"
              >
                Disconnect
              </button>
            )}
            <button
              type="button"
              disabled={saving || testing || !serverUrl.trim()}
              onClick={() => void handleConnect()}
              className="cta-blue px-5 py-2 text-xs font-semibold disabled:opacity-45"
            >
              {saving ? "Connecting…" : "Save & Connect"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
