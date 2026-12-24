/**
 * Every extractor turns its input into a flat list of blocks. The chunker only knows blocks, so
 * PDF, DOCX, HTML, CSV and FAQ all share one heading-aware chunking path.
 */
export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "text"; text: string }
  /** Atomic unit that becomes its own chunk: a CSV/table row or an FAQ pair. */
  | { kind: "row"; text: string }
  /** Start of a crawled page: resets headings and sets the chunk source URL. */
  | { kind: "page"; url: string; title: string };

export interface ExtractedDoc {
  title: string | null;
  blocks: Block[];
}

/** A failure with a message the client admin can act on. */
export class IngestError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "IngestError";
  }
}

export const clean = (s: string) => s.replace(/\u00a0/g, " ").replace(/[ \t\f\v]+/g, " ").trim();
