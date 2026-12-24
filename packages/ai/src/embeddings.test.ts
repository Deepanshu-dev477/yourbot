import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, EmbeddingError, HashEmbedder, VoyageEmbedder, embedderFromEnv } from "./embeddings";

function fakeFetch(status = 200) {
  const calls: { input: string[]; input_type: string; output_dimension: number }[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    calls.push(body);
    if (status !== 200) return new Response("{}", { status });
    // Return out of order to check re-sorting by index.
    const data = body.input.map((_: string, i: number) => ({ index: i, embedding: new Array(EMBEDDING_DIMENSIONS).fill(i) })).reverse();
    return Response.json({ data, usage: { total_tokens: body.input.length * 10 } });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("VoyageEmbedder", () => {
  it("batches by 128, keeps order and counts tokens", async () => {
    const { impl, calls } = fakeFetch();
    const e = new VoyageEmbedder("key", "voyage-4-lite", impl);
    const texts = Array.from({ length: 300 }, (_, i) => `t${i}`);
    const { vectors, tokens } = await e.embed(texts, "document");
    expect(calls.map((c) => c.input.length)).toEqual([128, 128, 44]);
    expect(calls[0]).toMatchObject({ input_type: "document", output_dimension: 1024 });
    expect(vectors).toHaveLength(300);
    expect(vectors[129]![0]).toBe(1); // second item of the second batch
    expect(tokens).toBe(3000);
  });

  it("marks 429/5xx retryable and 401 not", async () => {
    for (const [status, retryable] of [[429, true], [503, true], [401, false]] as const) {
      const err = await new VoyageEmbedder("k", "m", fakeFetch(status).impl).embed(["x"], "query").catch((e) => e);
      expect(err).toBeInstanceOf(EmbeddingError);
      expect(err.retryable).toBe(retryable);
    }
  });
});

describe("HashEmbedder", () => {
  it("is deterministic, normalised and puts similar texts closer", async () => {
    const e = new HashEmbedder();
    const { vectors } = await e.embed(["fees for bsc", "bsc fees", "hostel timings"], "document");
    const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
    expect(dot(vectors[0]!, vectors[0]!)).toBeCloseTo(1);
    expect(dot(vectors[0]!, vectors[1]!)).toBeGreaterThan(dot(vectors[0]!, vectors[2]!));
  });

  it("is refused in production without a key", () => {
    expect(() => embedderFromEnv({ NODE_ENV: "production" })).toThrow();
  });
});
