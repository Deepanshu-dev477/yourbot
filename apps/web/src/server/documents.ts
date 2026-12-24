import "server-only";
import type { DocumentRow } from "@yourbot/db";
import { z } from "zod";

/** Upload limits (docs/API.md §5). The worker re-checks the bytes; these are the first gate. */
export { MAX_DOCUMENT_BYTES } from "@yourbot/storage";
export const UPLOAD_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
} as const;
export type UploadExt = keyof typeof UPLOAD_TYPES;

export function extOf(fileName: string): UploadExt | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return ext in UPLOAD_TYPES ? (ext as UploadExt) : null;
}

export const Audience = z.enum(["public", "student", "admin"]);

/** Public URL check before queueing a crawl. The worker does the full SSRF check (DNS, redirects). */
export const CrawlUrl = z
  .url({ protocol: /^https?$/, message: "Enter a full web address starting with https://" })
  .refine((u) => {
    const host = new URL(u).hostname.toLowerCase();
    return host.includes(".") && host !== "localhost" && !host.endsWith(".localhost") && !/^[\d.]+$|^\[/.test(host);
  }, "Enter a public website address.");

/** What the dashboard sees for a document (no storage internals). */
export function toDocumentDto(d: DocumentRow) {
  return {
    id: d.id,
    title: d.title,
    sourceType: d.sourceType,
    sourceUrl: d.sourceUrl,
    audience: d.audience,
    status: d.status,
    error: d.error,
    chunkCount: d.chunkCount,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}
export type DocumentDto = ReturnType<typeof toDocumentDto>;
