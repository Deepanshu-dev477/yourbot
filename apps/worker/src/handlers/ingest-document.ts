import { EmbeddingError } from "@yourbot/ai";
import { setDocumentStatus } from "@yourbot/db";
import { IngestDocumentJob, INGEST_JOB_OPTIONS } from "@yourbot/jobs";
import { UnrecoverableError, type Job } from "bullmq";
import { processDocument, type PipelineDeps, type PipelineResult } from "../ingest/pipeline";
import { IngestError } from "../ingest/types";

/** Message shown to the client admin for an error, and whether retrying could help. */
export function describeError(err: unknown): { message: string; retryable: boolean } {
  if (err instanceof IngestError) return { message: err.message, retryable: err.retryable };
  if (err instanceof EmbeddingError) {
    return { message: "The embedding service is unavailable right now. Re-sync later.", retryable: err.retryable };
  }
  return { message: "Processing failed unexpectedly. Try re-syncing; contact support if it keeps failing.", retryable: true };
}

export function createIngestHandler(deps: PipelineDeps) {
  return async function ingestDocument(job: Job): Promise<PipelineResult> {
    const { tenantId, documentId, force } = IngestDocumentJob.parse(job.data);
    const started = Date.now();
    try {
      const result = await processDocument(tenantId, documentId, deps, { force });
      console.info(`[ingest] ${documentId} ${result.status} in ${Date.now() - started}ms`, result);
      return result;
    } catch (err) {
      const { message, retryable } = describeError(err);
      const attempts = job.opts.attempts ?? INGEST_JOB_OPTIONS.attempts;
      const final = !retryable || job.attemptsMade + 1 >= attempts;
      console.warn(`[ingest] ${documentId} attempt ${job.attemptsMade + 1}/${attempts} failed: ${(err as Error).message}`);
      if (final) {
        await setDocumentStatus(tenantId, documentId, "failed", message);
        if (!retryable) throw new UnrecoverableError(message);
      }
      throw err;
    }
  };
}
