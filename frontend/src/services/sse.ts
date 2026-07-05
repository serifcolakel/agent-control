import type { AgentState } from "@/types";
import { getItem } from "@/utils/storage";

type SSECallback = (state: AgentState) => void;
type SSEStatusCallback = (status: "connected" | "disconnected" | "reconnecting") => void;
type StateMap = Record<string, AgentState>;

const RECONNECT_DELAY_MS = 3000;

export class SSEClient {
  private abortController: AbortController | null = null;
  private agentStateCallbacks = new Set<SSECallback>();
  private statusCallbacks = new Set<SSEStatusCallback>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connected = false;
  private apiBase: string;

  constructor(apiBase = "http://localhost:8080") {
    this.apiBase = apiBase;
  }

  setApiBaseUrl(url: string): void {
    this.apiBase = url;
  }

  onAgentState(callback: SSECallback): () => void {
    this.agentStateCallbacks.add(callback);
    return () => {
      this.agentStateCallbacks.delete(callback);
    };
  }

  onStatusChange(callback: SSEStatusCallback): () => void {
    this.statusCallbacks.add(callback);
    return () => {
      this.statusCallbacks.delete(callback);
    };
  }

  connect(): void {
    if (this.connected) return;
    this.startConnection();
  }

  disconnect(): void {
    this.teardown();
    this.notifyStatus("disconnected");
  }

  /* ─── Internal ─── */

  private async startConnection(): Promise<void> {
    this.teardown();

    const abortController = new AbortController();
    this.abortController = abortController;
    this.connected = true;
    this.notifyStatus("connected");

    try {
      const headers: Record<string, string> = { Accept: "text/event-stream" };
      const secret = getItem("server_secret_key");
      if (secret) {
        headers["X-Agent-Control-Secret-Key"] = secret;
      }

      const response = await fetch(`${this.apiBase}/api/stream`, {
        signal: abortController.signal,
        headers,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const body = response.body as ReadableStream<Uint8Array> | null;
      if (body && typeof body.getReader === "function") {
        await this.readLoop(body.getReader(), abortController.signal);
      } else {
        const text = await response.text();
        if (!abortController.signal.aborted) {
          this.dispatchEvents(text);
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      this.connected = false;
      this.notifyStatus("reconnecting");
      this.scheduleReconnect();
      return;
    }

    // Stream ended — reconnect
    if (!abortController.signal.aborted) {
      this.connected = false;
      this.notifyStatus("reconnecting");
      this.scheduleReconnect();
    }
  }

  private async readLoop(reader: ReadableStreamDefaultReader<Uint8Array>, signal: AbortSignal): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = "";

    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const part of parts) {
        if (part.trim()) {
          this.dispatchEvent(part);
        }
      }
    }

    if (buffer.trim()) {
      this.dispatchEvent(buffer);
    }
  }

  private dispatchEvents(text: string): void {
    const parts = text.split("\n\n");
    for (const part of parts) {
      if (part.trim()) {
        this.dispatchEvent(part);
      }
    }
  }

  private dispatchEvent(block: string): void {
    for (const line of block.split("\n")) {
      if (line.startsWith("data: ")) {
        const raw = line.slice(6).trim();
        if (!raw) continue;
        try {
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            const asMap = parsed as StateMap;
            // If keys look like agent IDs (not AgentState fields), treat as state map
            const keys = Object.keys(asMap);
            const hasAgentKeys =
              keys.length > 0 &&
              keys.some((k) => {
                const v = asMap[k];
                return (
                  v && typeof v === "object" && ("agent_id" in v || "active" in v || "status" in v || "task_id" in v)
                );
              });
            if (hasAgentKeys) {
              for (const key of keys) {
                const entry = asMap[key];
                if (entry && typeof entry === "object") {
                  for (const cb of this.agentStateCallbacks) {
                    cb(entry as AgentState);
                  }
                }
              }
            } else {
              for (const cb of this.agentStateCallbacks) {
                cb(parsed as AgentState);
              }
            }
          }
        } catch {
          // skip unparseable SSE data
        }
        break;
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    if (this.abortController?.signal.aborted) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.startConnection();
    }, RECONNECT_DELAY_MS);
  }

  private teardown(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.connected = false;
  }

  private notifyStatus(status: "connected" | "disconnected" | "reconnecting"): void {
    for (const cb of this.statusCallbacks) {
      cb(status);
    }
  }
}

export const sseClient = new SSEClient();
