import { embedderFromEnv } from "@yourbot/ai";
import { createRedis, JOB_INGEST_DOCUMENT, QUEUE_INGEST } from "@yourbot/jobs";
import { getStorage } from "@yourbot/storage";
import { Worker } from "bullmq";
import { z } from "zod";
import { createIngestHandler } from "./handlers/ingest-document";
import { TesseractOcr } from "./ingest/ocr";

const env = z
  .object({
    REDIS_URL: z.string().min(1, "REDIS_URL is not set"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is not set"),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
    OCR_ENABLED: z.enum(["true", "false"]).default("true"),
  })
  .parse(process.env);

const ocr = env.OCR_ENABLED === "true" ? new TesseractOcr() : null;
const ingest = createIngestHandler({ storage: getStorage(), embedder: embedderFromEnv(), ocr });
const connection = createRedis(env.REDIS_URL);

const worker = new Worker(
  QUEUE_INGEST,
  async (job) => {
    if (job.name === JOB_INGEST_DOCUMENT) return ingest(job);
    throw new Error(`Unknown job: ${job.name}`);
  },
  { connection, concurrency: env.WORKER_CONCURRENCY },
);

worker.on("ready", () => console.info(`[worker] listening on "${QUEUE_INGEST}"`));
worker.on("failed", (job, err) => console.error(`[worker] job ${job?.id} failed: ${err.message}`));

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await worker.close();
    await connection.quit();
    await ocr?.close();
    process.exit(0);
  });
}
