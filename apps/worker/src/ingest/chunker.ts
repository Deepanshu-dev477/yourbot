import type { Block, ExtractedDoc } from "./types";

/** Chunking parameters from docs/RAG_PIPELINE.md §1 step 6. */
export const CHUNK = { target: 650, max: 800, overlapRatio: 0.15 } as const;

export interface Chunk {
  headingPath: string | null;
  sourceUrl: string | null;
  content: string;
  tokenCount: number;
}

/** ~4 characters per token for English; a cheap, stable estimate (no tokenizer download). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Split into sentences, falling back to hard cuts for very long sentences. */
export function splitSentences(text: string, maxTokens: number = CHUNK.max): string[] {
  const parts = text.match(/[^.!?\n]+(?:[.!?]+["')\]]*|\n|$)\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  const maxChars = maxTokens * 4;
  return parts.flatMap((s) => {
    if (s.length <= maxChars) return [s];
    const out: string[] = [];
    for (let i = 0; i < s.length; i += maxChars) out.push(s.slice(i, i + maxChars));
    return out;
  });
}

/**
 * Heading-aware chunking: a new heading always starts a new chunk; paragraphs are packed up to
 * the target size, split by sentence when needed, with ~15% sentence overlap inside a section.
 * Rows (CSV/table/FAQ) are kept whole, one per chunk.
 */
export function chunkDocument(doc: ExtractedDoc): Chunk[] {
  const out: Chunk[] = [];
  // Heading stack with levels: a new heading pops everything at its level or deeper.
  // Page titles (crawls) sit at level 0 so page headings nest under them.
  let headings: { level: number; text: string }[] = [];
  let sourceUrl: string | null = null;
  let units: string[] = []; // sentences/paragraphs in the current chunk
  let tokens = 0;

  const path = () => (headings.length ? headings.map((h) => h.text).filter(Boolean).join(" > ") : null);
  const emit = (content: string) => {
    const text = content.trim();
    if (text) out.push({ headingPath: path(), sourceUrl, content: text, tokenCount: estimateTokens(text) });
  };
  const flush = (keepOverlap: boolean) => {
    if (!units.length) return;
    emit(units.join("\n\n"));
    if (!keepOverlap) {
      units = [];
      tokens = 0;
      return;
    }
    // Carry the last sentences (≤ 15% of max) into the next chunk of the same section.
    const carry: string[] = [];
    let carryTokens = 0;
    for (let i = units.length - 1; i >= 0; i--) {
      const t = estimateTokens(units[i]!);
      if (carryTokens + t > CHUNK.max * CHUNK.overlapRatio) break;
      carry.unshift(units[i]!);
      carryTokens += t;
    }
    units = carry;
    tokens = carryTokens;
  };
  const add = (piece: string) => {
    const t = estimateTokens(piece);
    if (tokens + t > CHUNK.max || (tokens >= CHUNK.target && units.length)) flush(true);
    units.push(piece);
    tokens += t;
  };

  for (const block of doc.blocks as Block[]) {
    switch (block.kind) {
      case "page":
        flush(false);
        sourceUrl = block.url;
        headings = [{ level: 0, text: block.title }];
        break;
      case "heading":
        flush(false);
        headings = [...headings.filter((h) => h.level < block.level), { level: block.level, text: block.text }];
        break;
      case "row":
        flush(false);
        if (estimateTokens(block.text) <= CHUNK.max) emit(block.text);
        else for (const s of splitSentences(block.text)) emit(s);
        break;
      case "text":
        if (tokens + estimateTokens(block.text) <= CHUNK.max) add(block.text);
        else for (const s of splitSentences(block.text)) add(s);
        break;
    }
  }
  flush(false);
  return out;
}
