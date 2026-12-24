import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { z } from "zod";

export const QUEUE_INGEST = "ingest";
export const JOB_INGEST_DOCUMENT = "ingest-document";

/** Payload of the `ingest-document` job (docs/RAG_PIPELINE.md §1). */
export const IngestDocumentJob = z.object({
  tenantId: z.uuid(),
  documentId: z.uuid(),
  /** Re-embed even when the extracted content is unchanged. */
  force: z.boolean().default(false),
});
export type IngestDocumentJob = z.infer<typeof IngestDocumentJob>;

/** 3 attempts with exponential backoff, then the document is marked failed. */
export const INGEST_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
} as const;

export function createRedis(url: string): Redis {
  // maxRetriesPerRequest: null is required by BullMQ workers; rediss:// enables TLS.
  return new Redis(url, { maxRetriesPerRequest: null });
}

const globalForQueue = globalThis as unknown as { __ybIngestQueue?: Queue };

function ingestQueue(): Queue {
  if (!globalForQueue.__ybIngestQueue) {
    const url = z.string().min(1, "REDIS_URL is not set").parse(process.env.REDIS_URL);
    globalForQueue.__ybIngestQueue = new Queue(QUEUE_INGEST, { connection: createRedis(url) });
  }
  return globalForQueue.__ybIngestQueue;
}

/**
 * Queue a document for ingestion. The job id is unique per request so a re-sync while a previous
 * run is still queued isn't silently dropped; the worker is idempotent per document.
 */
export async function enqueueIngest(input: z.input<typeof IngestDocumentJob>): Promise<void> {
  const data = IngestDocumentJob.parse(input);
  await ingestQueue().add(JOB_INGEST_DOCUMENT, data, INGEST_JOB_OPTIONS);
}

/** Ingest queue counts for /api/health: a growing backlog or zero workers means ingestion is stuck. */
export async function ingestQueueStats() {
  const q = ingestQueue();
  const [counts, workers] = await Promise.all([q.getJobCounts("waiting", "active", "delayed", "failed"), q.getWorkersCount()]);
  return { waiting: counts.waiting ?? 0, active: counts.active ?? 0, delayed: counts.delayed ?? 0, failed: counts.failed ?? 0, workers };
}
