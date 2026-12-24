import { createHash } from "node:crypto";
import { z } from "zod";

export const EMBEDDING_DIMENSIONS = 1024;
export const EMBED_BATCH_SIZE = 128;

export type InputType = "document" | "query";

export interface EmbedResult {
  vectors: number[][];
  tokens: number;
}

export interface Embedder {
  readonly model: string;
  /**
   * Cosine distance above which the best match counts as "no relevant context"
   * (RAG_PIPELINE.md §2: 0.55 for Voyage, tune per eval). Model-specific.
   */
  readonly maxDistance: number;
  embed(texts: string[], inputType: InputType): Promise<EmbedResult>;
}

const VoyageResponse = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()), index: z.number() })),
  usage: z.object({ total_tokens: z.number() }),
});

export class EmbeddingError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EmbeddingError";
  }
}

/** Voyage AI embeddings, batched (RAG_PIPELINE.md §1 step 8). */
export class VoyageEmbedder implements Embedder {
  readonly maxDistance = 0.55;

  constructor(
    private readonly apiKey: string,
    readonly model = "voyage-4-lite",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async embed(texts: string[], inputType: InputType): Promise<EmbedResult> {
    const vectors: number[][] = [];
    let tokens = 0;
    for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
      const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
      const res = await this.fetchImpl("https://api.voyageai.com/v1/embeddings", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          input: batch,
          model: this.model,
          input_type: inputType,
          output_dimension: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        // 429 and 5xx are worth retrying; 4xx (bad key, bad input) are not.
        const retryable = res.status === 429 || res.status >= 500;
        throw new EmbeddingError(`Embedding service returned ${res.status}`, retryable);
      }
      const body = VoyageResponse.parse(await res.json());
      const ordered = body.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
      if (ordered.length !== batch.length || ordered.some((v) => v.length !== EMBEDDING_DIMENSIONS)) {
        throw new EmbeddingError("Embedding service returned an unexpected shape", false);
      }
      vectors.push(...ordered);
      tokens += body.usage.total_tokens;
    }
    return { vectors, tokens };
  }
}

/**
 * Offline embedder for local development and tests: hashed bag of words, L2-normalised, so
 * texts sharing words land close together. Not semantically meaningful; never used in production.
 */
export class HashEmbedder implements Embedder {
  readonly model = "hash-dev";
  // Bag-of-words vectors: a few shared words already land around 0.6–0.8.
  readonly maxDistance = 0.9;

  async embed(texts: string[], _inputType?: InputType): Promise<EmbedResult> {
    const vectors = texts.map((t) => {
      const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
      for (const word of t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
        const h = createHash("sha1").update(word).digest();
        v[h.readUInt16BE(0) % EMBEDDING_DIMENSIONS]! += h[2]! & 1 ? 1 : -1;
      }
      const norm = Math.hypot(...v) || 1;
      return v.map((x) => x / norm);
    });
    return { vectors, tokens: 0 };
  }
}

/** Voyage when VOYAGE_API_KEY is set; the hash embedder only outside production. */
export function embedderFromEnv(env: NodeJS.ProcessEnv = process.env): Embedder {
  if (env.VOYAGE_API_KEY) return new VoyageEmbedder(env.VOYAGE_API_KEY, env.EMBEDDING_MODEL || "voyage-4-lite");
  if (env.NODE_ENV === "production") throw new Error("VOYAGE_API_KEY is required in production");
  console.warn("[ai] VOYAGE_API_KEY not set: using the offline hash embedder (development only)");
  return new HashEmbedder();
}
