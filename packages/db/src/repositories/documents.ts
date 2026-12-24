import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant, type Db } from "../client";
import { AUDIENCES, chunks, documents } from "../schema";

export type DocumentRow = typeof documents.$inferSelect;
export type DocumentStatus = DocumentRow["status"];

export const CreateDocumentInput = z.object({
  title: z.string().trim().min(1).max(200),
  sourceType: z.enum(["file", "url", "faq"]),
  sourceUrl: z.url({ protocol: /^https?$/ }).optional(),
  storageKey: z.string().max(500).optional(),
  audience: z.enum(AUDIENCES).default("public"),
});

export async function createDocument(tenantId: string, input: z.input<typeof CreateDocumentInput>, db?: Db) {
  const data = CreateDocumentInput.parse(input);
  return withTenant(tenantId, async (tx) => (await tx.insert(documents).values({ tenantId, ...data }).returning())[0]!, db);
}

export async function listDocuments(tenantId: string, db?: Db) {
  return withTenant(
    tenantId,
    (tx) => tx.select().from(documents).where(eq(documents.tenantId, tenantId)).orderBy(desc(documents.createdAt)),
    db,
  );
}

export async function getDocument(tenantId: string, documentId: string, db?: Db) {
  return withTenant(
    tenantId,
    async (tx) =>
      (await tx.select().from(documents).where(and(eq(documents.tenantId, tenantId), eq(documents.id, documentId))))[0] ??
      null,
    db,
  );
}

/** Deletes the document and returns it; its chunks go with it (ON DELETE CASCADE). */
export async function deleteDocument(tenantId: string, documentId: string, db?: Db): Promise<DocumentRow | null> {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .delete(documents)
          .where(and(eq(documents.tenantId, tenantId), eq(documents.id, documentId)))
          .returning()
      )[0] ?? null,
    db,
  );
}

/** Change who may see a document. Chunks are updated in the same transaction; no re-embedding. */
export async function setDocumentAudience(
  tenantId: string,
  documentId: string,
  audience: (typeof AUDIENCES)[number],
  db?: Db,
): Promise<DocumentRow | null> {
  const aud = z.enum(AUDIENCES).parse(audience);
  return withTenant(
    tenantId,
    async (tx) => {
      const [doc] = await tx
        .update(documents)
        .set({ audience: aud, updatedAt: sql`now()` })
        .where(and(eq(documents.tenantId, tenantId), eq(documents.id, documentId)))
        .returning();
      if (!doc) return null;
      await tx
        .update(chunks)
        .set({ audience: aud })
        .where(and(eq(chunks.tenantId, tenantId), eq(chunks.documentId, documentId)));
      return doc;
    },
    db,
  );
}

/** Move a document to a new status. `error` is cleared unless given. */
export async function setDocumentStatus(
  tenantId: string,
  documentId: string,
  status: DocumentStatus,
  error: string | null = null,
  db?: Db,
): Promise<DocumentRow | null> {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .update(documents)
          .set({ status, error: error?.slice(0, 500) ?? null, updatedAt: sql`now()` })
          .where(and(eq(documents.tenantId, tenantId), eq(documents.id, documentId)))
          .returning()
      )[0] ?? null,
    db,
  );
}

export interface NewChunk {
  headingPath: string | null;
  sourceUrl: string | null;
  content: string;
  tokenCount: number;
  embedding: number[];
}

/**
 * Atomically swap a document's chunks and mark it ready. Returns false if the document was
 * deleted meanwhile (the worker then discards its work).
 */
export async function replaceDocumentChunks(
  tenantId: string,
  documentId: string,
  newChunks: NewChunk[],
  contentHash: string,
  db?: Db,
): Promise<boolean> {
  return withTenant(
    tenantId,
    async (tx) => {
      // Lock the row so a concurrent audience change or delete can't interleave.
      const [doc] = await tx
        .select({ audience: documents.audience })
        .from(documents)
        .where(and(eq(documents.tenantId, tenantId), eq(documents.id, documentId)))
        .for("update");
      if (!doc) return false;
      await tx.delete(chunks).where(and(eq(chunks.tenantId, tenantId), eq(chunks.documentId, documentId)));
      for (let i = 0; i < newChunks.length; i += 200) {
        await tx.insert(chunks).values(
          newChunks.slice(i, i + 200).map((c) => ({ tenantId, documentId, audience: doc.audience, ...c })),
        );
      }
      await tx
        .update(documents)
        .set({ status: "ready", error: null, chunkCount: newChunks.length, contentHash, updatedAt: sql`now()` })
        .where(and(eq(documents.tenantId, tenantId), eq(documents.id, documentId)));
      return true;
    },
    db,
  );
}

/** Chunks of a document, for tests and the dashboard preview. */
export async function listDocumentChunks(tenantId: string, documentId: string, db?: Db) {
  return withTenant(
    tenantId,
    (tx) =>
      tx
        .select({
          id: chunks.id,
          audience: chunks.audience,
          headingPath: chunks.headingPath,
          sourceUrl: chunks.sourceUrl,
          content: chunks.content,
          tokenCount: chunks.tokenCount,
        })
        .from(chunks)
        .where(and(eq(chunks.tenantId, tenantId), eq(chunks.documentId, documentId)))
        .orderBy(chunks.createdAt),
    db,
  );
}
