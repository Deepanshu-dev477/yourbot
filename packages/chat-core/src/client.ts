import { SseParser } from "./sse";

export interface Source {
  documentId: string;
  title: string;
  url: string | null;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  /** assistant only: false when the bot had no information to answer with. */
  answered?: boolean;
  status: "pending" | "streaming" | "done" | "error" | "stopped";
  /** The user's thumbs up (1) or down (-1), if any. */
  rating?: 1 | -1;
  error?: { code: string; message: string };
}

export interface ChatState {
  conversationId: string | null;
  messages: ChatMessage[];
  busy: boolean;
}

export interface ChatClientOptions {
  /** e.g. https://api.yourbot.com/api/v1/chat or /api/dashboard/playground */
  endpoint: string;
  publicKey?: string;
  /** Signed user JWT for role-based answers (Phase 5). */
  userToken?: () => string | null | undefined;
  surface?: "web" | "react" | "mobile" | "admin";
  /** e.g. /api/v1/feedback. Without it, rate() is a no-op and UIs hide the buttons. */
  feedbackEndpoint?: string;
  /** Extra JSON merged into each request body (e.g. the playground's role). */
  extraBody?: () => Record<string, unknown>;
  credentials?: RequestCredentials;
  conversationId?: string | null;
  fetch?: typeof fetch;
  /** Retries for network failures and 5xx before any answer text arrives. */
  retries?: number;
  retryDelayMs?: number;
}

type Listener = (state: ChatState) => void;

const MESSAGES: Record<string, string> = {
  rate_limited: "You're sending messages too quickly. Please wait a moment.",
  quota_exceeded: "This assistant isn't available right now. Please try again later.",
  network: "Can't reach the assistant. Check your connection and try again.",
};

let seq = 0;
const localId = (p: string) => `${p}_${Date.now().toString(36)}_${(seq++).toString(36)}`;

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Headless chat client shared by every surface (widget, React package, playground).
 * Framework-free: subscribe() for state updates, send() to ask, stop() to cancel.
 */
export class ChatClient {
  private state: ChatState;
  private readonly listeners = new Set<Listener>();
  private controller: AbortController | null = null;

  constructor(private readonly opts: ChatClientOptions) {
    this.state = { conversationId: opts.conversationId ?? null, messages: [], busy: false };
  }

  getState(): ChatState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Forget the conversation and start a new one on the next send. */
  reset(): void {
    this.stop();
    this.set({ conversationId: null, messages: [], busy: false });
  }

  stop(): void {
    this.controller?.abort();
  }

  get canRate(): boolean {
    return !!this.opts.feedbackEndpoint;
  }

  /** Thumbs up/down on a finished answer. Optimistic; reverts if the server refuses. */
  async rate(messageId: string, rating: 1 | -1): Promise<void> {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!this.opts.feedbackEndpoint || !msg || msg.role !== "assistant" || msg.status !== "done") return;
    const previous = msg.rating;
    const setRating = (r: 1 | -1 | undefined) =>
      this.set({ messages: this.state.messages.map((m) => (m.id === messageId ? { ...m, rating: r } : m)) });
    setRating(rating);
    try {
      const res = await (this.opts.fetch ?? globalThis.fetch.bind(globalThis))(this.opts.feedbackEndpoint, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ messageId, rating }),
        credentials: this.opts.credentials,
      });
      if (!res.ok) setRating(previous);
    } catch {
      setRating(previous);
    }
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.opts.publicKey) headers["X-YourBot-Key"] = this.opts.publicKey;
    const token = this.opts.userToken?.();
    if (token) headers["X-YourBot-User"] = token;
    return headers;
  }

  async send(text: string): Promise<void> {
    const message = text.trim();
    if (!message || this.state.busy) return;
    const user: ChatMessage = { id: localId("u"), role: "user", content: message, sources: [], status: "done" };
    const assistantId = localId("a");
    this.set({
      busy: true,
      messages: [
        ...this.state.messages,
        user,
        { id: assistantId, role: "assistant", content: "", sources: [], status: "pending" },
      ],
    });
    const controller = new AbortController();
    this.controller = controller;
    let currentId = assistantId;
    const patch = (p: Partial<ChatMessage>) => {
      this.set({ messages: this.state.messages.map((m) => (m.id === currentId ? { ...m, ...p } : m)) });
    };
    const current = () => this.state.messages.find((m) => m.id === currentId)!;

    try {
      const res = await this.post(message, controller.signal);
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      const parser = new SseParser();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const ev of parser.push(value)) {
          const data = JSON.parse(ev.data) as unknown;
          switch (ev.event) {
            case "meta": {
              const meta = data as { conversationId: string; messageId: string };
              this.set({ conversationId: meta.conversationId });
              patch({ id: meta.messageId, status: "streaming" });
              currentId = meta.messageId;
              break;
            }
            case "delta":
              patch({ content: current().content + (data as { text: string }).text, status: "streaming" });
              break;
            case "sources":
              patch({ sources: data as Source[] });
              break;
            case "done":
              patch({ answered: (data as { answered: boolean }).answered, status: "done" });
              break;
            case "error":
              patch({ status: "error", error: data as { code: string; message: string } });
              break;
          }
        }
      }
      if (current().status === "streaming" || current().status === "pending") {
        patch({ status: "error", error: { code: "network", message: MESSAGES.network! } });
      }
    } catch (err) {
      if (controller.signal.aborted) patch({ status: "stopped" });
      else if (err instanceof HttpError) {
        patch({ status: "error", error: { code: err.code, message: MESSAGES[err.code] ?? err.message } });
      } else patch({ status: "error", error: { code: "network", message: MESSAGES.network! } });
    } finally {
      if (this.controller === controller) this.controller = null;
      this.set({ busy: false });
    }
  }

  private async post(message: string, signal: AbortSignal): Promise<Response> {
    const doFetch = this.opts.fetch ?? globalThis.fetch.bind(globalThis);
    const retries = this.opts.retries ?? 2;
    const headers = { ...this.headers(), Accept: "text/event-stream" };
    const body = JSON.stringify({
      message,
      surface: this.opts.surface ?? "web",
      ...(this.state.conversationId ? { conversationId: this.state.conversationId } : {}),
      ...this.opts.extraBody?.(),
    });

    for (let attempt = 0; ; attempt++) {
      try {
        const res = await doFetch(this.opts.endpoint, {
          method: "POST",
          headers,
          body,
          signal,
          credentials: this.opts.credentials,
        });
        if (res.ok && res.body) return res;
        const err = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
        const httpErr = new HttpError(
          res.status,
          err?.error?.code ?? "internal_error",
          err?.error?.message ?? "Something went wrong. Please try again.",
        );
        if (res.status < 500 || attempt >= retries) throw httpErr;
      } catch (err) {
        if (signal.aborted || err instanceof HttpError) throw err;
        if (attempt >= retries) throw err;
      }
      await new Promise((r) => setTimeout(r, (this.opts.retryDelayMs ?? 500) * 2 ** attempt));
    }
  }

  private set(p: Partial<ChatState>) {
    this.state = { ...this.state, ...p };
    for (const l of this.listeners) l(this.state);
  }
}
