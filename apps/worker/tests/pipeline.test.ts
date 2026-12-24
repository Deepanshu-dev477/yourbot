import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { HashEmbedder, type Embedder } from "@yourbot/ai";
import {
  createDocument,
  createTenantWithOwner,
  deleteDocument,
  getDocument,
  listDocumentChunks,
  deleteTenant,
  setDocumentAudience,
} from "@yourbot/db";
import { documentKey, LocalStorage } from "@yourbot/storage";
import type { Job } from "bullmq";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIngestHandler } from "../src/handlers/ingest-document";
import { processDocument } from "../src/ingest/pipeline";
import { makePdf } from "./fixtures";

const hasDb = !!process.env.DATABASE_URL;

/** Counts embed calls so we can prove unchanged content is not re-embedded. */
class CountingEmbedder implements Embedder {
  readonly model = "count";
  readonly maxDistance = 0.9;
  calls = 0;
  private inner = new HashEmbedder();
  embed(texts: string[]) {
    this.calls++;
    return this.inner.embed(texts);
  }
}

describe.skipIf(!hasDb)("ingestion pipeline", () => {
  let dir: string;
  let storage: LocalStorage;
  let tenantId: string;
  const embedder = new CountingEmbedder();

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "yb-ingest-"));
    storage = new LocalStorage(dir, "http://localhost:3000", "s".repeat(32));
    const t = await createTenantWithOwner({
      name: "Pipeline",
      slug: `pipe-${randomBytes(4).toString("hex")}`,
      ownerEmail: `pipe-${randomBytes(4).toString("hex")}@test.local`,
    });
    tenantId = t.id;
  });

  afterAll(async () => {
    if (tenantId) await deleteTenant(tenantId);
    await rm(dir, { recursive: true, force: true });
  });

  async function upload(name: string, body: Buffer | string, audience: "public" | "admin" = "public") {
    const key = documentKey(tenantId, name);
    await storage.put(key, body, "application/octet-stream");
    return createDocument(tenantId, { title: name, sourceType: "file", storageKey: key, audience });
  }

  it("turns a PDF into ready chunks with heading paths and embeddings", async () => {
    const line = "Students study Data Structures, Database Systems and Operating Systems in this semester.";
    const doc = await upload("syllabus.pdf", makePdf([["BSC COMPUTER SCIENCE", "1. Semester Three", line, line, line]]));
    const result = await processDocument(tenantId, doc.id, { storage, embedder });
    expect(result).toMatchObject({ status: "ready", chunks: 1 });

    const after = await getDocument(tenantId, doc.id);
    expect(after).toMatchObject({ status: "ready", chunkCount: 1, error: null });
    expect(after?.contentHash).toMatch(/^[0-9a-f]{64}$/);
    const chunks = await listDocumentChunks(tenantId, doc.id);
    expect(chunks[0]).toMatchObject({ headingPath: "BSC COMPUTER SCIENCE > 1. Semester Three", audience: "public" });
  });

  it("skips re-embedding when content is unchanged, unless forced", async () => {
    const doc = await upload("faq.md", "# Hostel\nThe hostel is open to all students.");
    await processDocument(tenantId, doc.id, { storage, embedder });
    const calls = embedder.calls;
    expect(await processDocument(tenantId, doc.id, { storage, embedder })).toMatchObject({ status: "unchanged" });
    expect(embedder.calls).toBe(calls);
    expect(await processDocument(tenantId, doc.id, { storage, embedder }, { force: true })).toMatchObject({ status: "ready" });
    expect(embedder.calls).toBe(calls + 1);
  });

  it("re-embeds unchanged content when the embedding model changes", async () => {
    const doc = await upload("model.md", "# Fees\nThe fee is 45000.");
    await processDocument(tenantId, doc.id, { storage, embedder });
    const other = Object.assign(new CountingEmbedder(), { model: "count-v2" });
    expect(await processDocument(tenantId, doc.id, { storage, embedder: other })).toMatchObject({ status: "ready" });
    expect(other.calls).toBe(1);
  });

  it("changing the audience updates every chunk without re-embedding", async () => {
    const doc = await upload("guide.csv", "Task,Steps\nPublish results,Open Results then Publish\nAdd user,Settings then Users\n");
    await processDocument(tenantId, doc.id, { storage, embedder });
    await setDocumentAudience(tenantId, doc.id, "admin");
    const chunks = await listDocumentChunks(tenantId, doc.id);
    expect(chunks).toHaveLength(2);
    expect(chunks.every((c) => c.audience === "admin")).toBe(true);
  });

  it("marks a bad file failed with a readable reason and does not retry it", async () => {
    const doc = await upload("fake.pdf", "this is not a pdf");
    const handler = createIngestHandler({ storage, embedder });
    const job = { data: { tenantId, documentId: doc.id }, opts: { attempts: 3 }, attemptsMade: 0 } as unknown as Job;
    await expect(handler(job)).rejects.toMatchObject({ name: "UnrecoverableError" });
    expect(await getDocument(tenantId, doc.id)).toMatchObject({ status: "failed", error: "This file is named .pdf but is not a PDF." });
  });

  it("keeps a transient failure in processing until the last attempt", async () => {
    const doc = await createDocument(tenantId, { title: "gone", sourceType: "file", storageKey: documentKey(tenantId, "missing.txt") });
    const handler = createIngestHandler({ storage, embedder });
    const job = (attemptsMade: number) =>
      ({ data: { tenantId, documentId: doc.id }, opts: { attempts: 3 }, attemptsMade }) as unknown as Job;
    await expect(handler(job(0))).rejects.toThrow();
    expect((await getDocument(tenantId, doc.id))?.status).toBe("processing");
    await expect(handler(job(2))).rejects.toThrow();
    expect(await getDocument(tenantId, doc.id)).toMatchObject({ status: "failed", error: expect.stringContaining("storage") });
  });

  it("a document deleted before processing is skipped, and deleting removes chunks", async () => {
    const doc = await upload("temp.txt", "Temporary content about admissions.");
    await processDocument(tenantId, doc.id, { storage, embedder });
    expect(await deleteDocument(tenantId, doc.id)).not.toBeNull();
    expect(await listDocumentChunks(tenantId, doc.id)).toEqual([]);
    expect(await processDocument(tenantId, doc.id, { storage, embedder })).toEqual({ status: "deleted" });
  });
});
