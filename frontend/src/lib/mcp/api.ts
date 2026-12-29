import type {
  McpConfigResponse,
  McpConnectPayload,
  McpLiveState,
  McpSnapshotPayload,
  McpTestResponse,
  McpTransport,
} from "@/types/mcp";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

const USER_KEY_STORAGE = "amogh_mcp_user_id";

function getMcpUserId(): string {
  if (typeof window === "undefined") return "default_trader";
  try {
    let existing = window.localStorage.getItem(USER_KEY_STORAGE);
    if (!existing) {
      const rand =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID().slice(0, 12)
          : Math.random().toString(36).slice(2, 12);
      existing = `trader_${rand}`;
      window.localStorage.setItem(USER_KEY_STORAGE, existing);
    }
    return existing;
  } catch {
    return "default_trader";
  }
}

function authHeaders(): Record<string, string> {
  const hasCustomCookie =
    typeof document !== "undefined" && document.cookie.includes("custom_auth=1");
  return {
    "Content-Type": "application/json",
    "X-Amogh-Auth": hasCustomCookie ? "1" : "1",
    "X-Mcp-User": getMcpUserId(),
  };
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: string; error?: string };
    return data.detail || data.error || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

export async function fetchMcpConfig(): Promise<McpConfigResponse> {
  const res = await fetch(`${API_URL}/api/mcp/config`, {
    headers: authHeaders(),
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as McpConfigResponse;
}

export async function testMcpConnection(payload: {
  server_url: string;
  transport: McpTransport;
  auth_token?: string;
  custom_headers?: Record<string, string>;
}): Promise<McpTestResponse> {
  const res = await fetch(`${API_URL}/api/mcp/test`, {
    method: "POST",
    headers: authHeaders(),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as McpTestResponse;
}

export async function connectMcp(
  payload: McpConnectPayload
): Promise<McpConfigResponse & { ok: boolean; error?: string }> {
  const res = await fetch(`${API_URL}/api/mcp/connect`, {
    method: "POST",
    headers: authHeaders(),
    credentials: "include",
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as McpConfigResponse & { ok: boolean; error?: string };
}

export async function disconnectMcp(): Promise<McpConfigResponse & { ok: boolean }> {
  const res = await fetch(`${API_URL}/api/mcp/disconnect`, {
    method: "POST",
    headers: authHeaders(),
    credentials: "include",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as McpConfigResponse & { ok: boolean };
}

export interface StreamHandlers {
  onStatus: (state: McpLiveState) => void;
  onSnapshot: (payload: McpSnapshotPayload) => void;
  onFallback: (reason: string) => void;
  onError: (message: string) => void;
}

/**
 * Authenticated SSE stream reader using Fetch ReadableStream (supports custom auth headers).
 */
export async function consumeMcpStream(
  symbol: string,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  const userId = getMcpUserId();
  const url = `${API_URL}/api/mcp/stream?symbol=${encodeURIComponent(
    symbol
  )}&user_id=${encodeURIComponent(userId)}`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "text/event-stream",
      "X-Amogh-Auth": "1",
      "X-Mcp-User": userId,
    },
    credentials: "include",
    cache: "no-store",
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(await parseError(res));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (!signal.aborted) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx = buffer.indexOf("\n\n");
    while (sepIdx !== -1) {
      const chunk = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      sepIdx = buffer.indexOf("\n\n");

      let eventType = "message";
      const dataLines: string[] = [];
      for (const line of chunk.split(/\r?\n/)) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;

      try {
        const parsed = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
        if (eventType === "status") {
          handlers.onStatus(parsed as unknown as McpLiveState);
        } else if (eventType === "snapshot") {
          handlers.onSnapshot(parsed as unknown as McpSnapshotPayload);
        } else if (eventType === "fallback") {
          handlers.onFallback(String(parsed.reason || "MCP polling error"));
        }
      } catch {
        // Ignore malformed SSE frame
      }
    }
  }
}
