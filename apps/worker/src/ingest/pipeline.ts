import { createHash } from "node:crypto";
import type { Embedder } from "@yourbot/ai";
import { getDocument, replaceDocumentChunks, setDocumentStatus } from "@yourbot/db";
import { MAX_DOCUMENT_BYTES, type Storage } from "@yourbot/storage";
import { chunkDocument } from "./chunker";
import { crawlSite, type CrawlOptions } from "./crawl";
import { extractFile } from "./extract";
import { extractFaq } from "./extract/faq";
import type { Ocr } from "./ocr";
import { IngestError, type ExtractedDoc } from "./types";

export const MAX_CHUNKS_PER_DOCUMENT = 5000;

export interface PipelineDeps {
  storage: Storage;
  embedder: Embedder;
  crawl?: CrawlOptions;
  /** OCR for scanned PDF pages; omit to fail scanned PDFs with a clear message. */
  ocr?: Ocr | null;
}

export type PipelineResult =
  | { status: "ready"; chunks: number; tokens: number }
  | { status: "unchanged"; chunks: number }
  | { status: "deleted" };

/** Text given to the embedder: the document title and heading path give each chunk context. */
export function embeddingText(title: string, headingPath: string | null, content: string): string {
  return [headingPath ? `${title} > ${headingPath}` : title, content].join("\n");
}

async function extract(
  doc: { sourceType: string; storageKey: string | null; sourceUrl: string | null },
  deps: PipelineDeps,
): Promise<ExtractedDoc> {
  if (doc.sourceType === "url") {
    if (!doc.sourceUrl) throw new IngestError("This document has no URL.");
    return crawlSite(doc.sourceUrl, deps.crawl);
  }
  if (!doc.storageKey) throw new IngestError("The uploaded file is missing. Upload it again.");
  // The upload URL stays valid for a while after the size check, so a bigger object may have replaced
  // the file since: check again before loading it into memory.
  const info = await deps.storage.head(doc.storageKey).catch(() => {
    throw new IngestError("The uploaded file could not be read from storage.", true);
  });
  if (!info) throw new IngestError("The uploaded file could not be read from storage.", true);
  if (info.size > MAX_DOCUMENT_BYTES) throw new IngestError("Files must be 20 MB or smaller.");
  let data: Buffer;
  try {
    data = await deps.storage.get(doc.storageKey);
  } catch {
    throw new IngestError("The uploaded file could not be read from storage.", true);
  }
  if (data.length > MAX_DOCUMENT_BYTES) throw new IngestError("Files must be 20 MB or smaller.");
  return doc.sourceType === "faq"
    ? extractFaq(data.toString("utf8"))
    : extractFile(data, doc.storageKey, { ocr: deps.ocr ?? null });
}

/** Extract → chunk → embed → store one document (docs/RAG_PIPELINE.md §1). Idempotent. */
export async function processDocument(
  tenantId: string,
  documentId: string,
  deps: PipelineDeps,
  { force = false } = {},
): Promise<PipelineResult> {
  const doc = await getDocument(tenantId, documentId);
  if (!doc) return { status: "deleted" };
  await setDocumentStatus(tenantId, documentId, "processing");

  const extracted = await extract(doc, deps);
  const chunks = chunkDocument(extracted);
  if (!chunks.length) throw new IngestError("No readable text was found in this document.");
  if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
    throw new IngestError(`This document is too large (${chunks.length} sections). Split it into smaller files.`);
  }

  // The embedding model is part of the hash: switching models must re-embed unchanged documents.
  const hash = createHash("sha256")
    .update(JSON.stringify([deps.embedder.model, chunks.map((c) => [c.headingPath, c.sourceUrl, c.content])]))
    .digest("hex");
  if (!force && hash === doc.contentHash && doc.chunkCount > 0) {
    // Content unchanged since the last sync: skip re-embedding (RAG_PIPELINE.md §1 step 10).
    await setDocumentStatus(tenantId, documentId, "ready");
    return { status: "unchanged", chunks: doc.chunkCount };
  }

  const { vectors, tokens } = await deps.embedder.embed(
    chunks.map((c) => embeddingText(doc.title, c.headingPath, c.content)),
    "document",
  );
  const stored = await replaceDocumentChunks(
    tenantId,
    documentId,
    chunks.map((c, i) => ({ ...c, embedding: vectors[i]! })),
    hash,
  );
  return stored ? { status: "ready", chunks: chunks.length, tokens } : { status: "deleted" };
}
