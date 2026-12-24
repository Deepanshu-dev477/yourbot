/** Server-sent events: `event: <name>\ndata: <json>\n\n`. */
export function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

/**
 * Runs `work` and streams what it emits. Errors after the stream has started become an
 * `error` event (the HTTP status is already 200 by then). Client disconnects abort `signal`.
 */
export function sseResponse(
  work: (emit: (event: string, data: unknown) => void, signal: AbortSignal) => Promise<void>,
  headers: HeadersInit = {},
  requestSignal?: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  requestSignal?.addEventListener("abort", () => abort.abort());
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: string, data: unknown) => {
        if (abort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(sseFrame(event, data)));
        } catch {
          abort.abort();
        }
      };
      try {
        await work(emit, abort.signal);
      } catch (err) {
        if (!abort.signal.aborted) {
          console.error("[chat] stream failed", err);
          emit("error", { code: "internal_error", message: "Something went wrong. Please try again." });
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, { headers: { ...SSE_HEADERS, ...Object.fromEntries(new Headers(headers)) } });
}
