import { describe, expect, it } from "vitest";
import { sseFrame, sseResponse } from "./sse";

describe("sse", () => {
  it("formats frames", () => {
    expect(sseFrame("delta", { text: "hi\nthere" })).toBe('event: delta\ndata: {"text":"hi\\nthere"}\n\n');
  });

  it("streams events and turns a thrown error into an error event", async () => {
    const orig = console.error;
    console.error = () => {};
    const res = sseResponse(async (emit) => {
      emit("meta", { a: 1 });
      throw new Error("db down");
    });
    const body = await res.text();
    console.error = orig;
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(body).toContain("event: meta");
    expect(body).toContain('event: error\ndata: {"code":"internal_error"');
    expect(body).not.toContain("db down");
  });
});
