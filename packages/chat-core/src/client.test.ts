import { describe, expect, it } from "vitest";
import { ChatClient } from "./client";
import { SseParser } from "./sse";

const enc = new TextEncoder();

function sseBody(text: string, chunkSize = 7): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      for (let i = 0; i < text.length; i += chunkSize) c.enqueue(enc.encode(text.slice(i, i + chunkSize)));
      c.close();
    },
  });
}

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const answer =
  frame("meta", { conversationId: "conv-1", messageId: "m-1" }) +
  frame("delta", { text: "The fee " }) +
  frame("delta", { text: "is 45000 [1]." }) +
  frame("sources", [{ documentId: "d1", title: "Fees", url: null, snippet: "…" }]) +
  frame("done", { answered: true });

describe("SseParser", () => {
  it("handles any chunk split, CRLF and comments", () => {
    const text = ": ping\r\nevent: a\r\ndata: 1\r\n\r\nevent: b\ndata: x\ndata: y\n\n";
    for (const size of [1, 3, 100]) {
      const p = new SseParser();
      const out = [];
      for (let i = 0; i < text.length; i += size) out.push(...p.push(text.slice(i, i + size)));
      expect(out).toEqual([
        { event: "a", data: "1" },
        { event: "b", data: "x\ny" },
      ]);
    }
  });
});

describe("ChatClient", () => {
  it("streams an answer into state and keeps the conversation id", async () => {
    const bodies: unknown[] = [];
    const client = new ChatClient({
      endpoint: "/chat",
      publicKey: "pk_live_x",
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init!.body)));
        expect((init!.headers as Record<string, string>)["X-YourBot-Key"]).toBe("pk_live_x");
        return new Response(sseBody(answer), { headers: { "Content-Type": "text/event-stream" } });
      },
    });
    const seen: string[] = [];
    client.subscribe((s) => seen.push(s.messages.at(-1)?.content ?? ""));
    await client.send("What is the fee?");
    const s = client.getState();
    expect(s.conversationId).toBe("conv-1");
    expect(s.busy).toBe(false);
    expect(s.messages[1]).toMatchObject({ id: "m-1", content: "The fee is 45000 [1].", status: "done", answered: true });
    expect(s.messages[1]!.sources).toHaveLength(1);
    expect(seen).toContain("The fee ");
    await client.send("And hostel?");
    expect(bodies[1]).toMatchObject({ message: "And hostel?", conversationId: "conv-1", surface: "web" });
  });

  it("shows a friendly message for 429 without retrying", async () => {
    let calls = 0;
    const client = new ChatClient({
      endpoint: "/chat",
      fetch: async () => {
        calls++;
        return Response.json({ error: { code: "rate_limited", message: "x" } }, { status: 429 });
      },
    });
    await client.send("hi");
    expect(calls).toBe(1);
    expect(client.getState().messages[1]).toMatchObject({ status: "error", error: { code: "rate_limited" } });
  });

  it("retries 5xx and network errors, then succeeds", async () => {
    let calls = 0;
    const client = new ChatClient({
      endpoint: "/chat",
      retryDelayMs: 1,
      fetch: async () => {
        calls++;
        if (calls === 1) throw new TypeError("network");
        if (calls === 2) return Response.json({}, { status: 503 });
        return new Response(sseBody(answer));
      },
    });
    await client.send("hi");
    expect(calls).toBe(3);
    expect(client.getState().messages[1]!.status).toBe("done");
  });

  it("marks a server-side error event", async () => {
    const client = new ChatClient({
      endpoint: "/chat",
      fetch: async () =>
        new Response(sseBody(frame("meta", { conversationId: "c", messageId: "m" }) + frame("error", { code: "internal_error", message: "x" }))),
    });
    await client.send("hi");
    expect(client.getState().messages[1]).toMatchObject({ status: "error", error: { code: "internal_error" } });
  });

  it("stop() aborts and marks the message stopped", async () => {
    const client = new ChatClient({
      endpoint: "/chat",
      fetch: (_u, init) =>
        new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
    });
    const p = client.send("hi");
    client.stop();
    await p;
    expect(client.getState().messages[1]!.status).toBe("stopped");
    expect(client.getState().busy).toBe(false);
  });

  it("ignores empty messages and sends while busy", async () => {
    let calls = 0;
    const client = new ChatClient({ endpoint: "/chat", fetch: async () => (calls++, new Response(sseBody(answer))) });
    await client.send("   ");
    const a = client.send("one");
    await client.send("two");
    await a;
    expect(calls).toBe(1);
  });

  it("rates a finished answer and reverts if the server refuses", async () => {
    const calls: { url: string; body: unknown }[] = [];
    let accept = true;
    const client = new ChatClient({
      endpoint: "/chat",
      feedbackEndpoint: "/feedback",
      fetch: async (url, init) => {
        if (url === "/chat") return new Response(sseBody(answer));
        calls.push({ url: String(url), body: JSON.parse(String(init!.body)) });
        return new Response(null, { status: accept ? 204 : 404 });
      },
    });
    await client.send("fee?");
    await client.rate("m-1", 1);
    expect(calls[0]).toEqual({ url: "/feedback", body: { messageId: "m-1", rating: 1 } });
    expect(client.getState().messages[1]!.rating).toBe(1);
    accept = false;
    await client.rate("m-1", -1);
    expect(client.getState().messages[1]!.rating).toBe(1);
  });
});
