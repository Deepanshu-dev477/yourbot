import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { LocalStorage } from "./local";
import { S3Storage } from "./s3";
import type { Storage } from "./types";

export * from "./keys";
/** Largest uploaded document, checked when the upload is issued, after it lands, and again by the worker. */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export * from "./types";
export { LocalStorage } from "./local";
export { S3Storage } from "./s3";

const Env = z.discriminatedUnion("STORAGE_DRIVER", [
  z.object({
    STORAGE_DRIVER: z.literal("local"),
    STORAGE_LOCAL_DIR: z.string().optional(),
    NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
    AUTH_SECRET: z.string().min(16),
    NODE_ENV: z.string().optional(),
  }),
  z.object({
    STORAGE_DRIVER: z.literal("s3"),
    S3_ENDPOINT: z.url(),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_REGION: z.string().default("auto"),
  }),
]);

let cached: Storage | undefined;

/**
 * `<repo>/.storage`, found by walking up to pnpm-workspace.yaml, so web (cwd apps/web) and
 * worker (cwd apps/worker) share one folder. Avoids import.meta.dirname, which bundlers rewrite.
 */
export function defaultLocalDir(start = process.cwd()): string {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return join(dir, ".storage");
    if (dirname(dir) === dir) return resolve(start, ".storage");
  }
}

/** Storage from env. `local` is refused in production. */
export function getStorage(): Storage {
  if (cached) return cached;
  const env = Env.parse({ STORAGE_DRIVER: "local", ...process.env });
  if (env.STORAGE_DRIVER === "local") {
    if (env.NODE_ENV === "production") throw new Error("STORAGE_DRIVER=local is not allowed in production");
    cached = new LocalStorage(env.STORAGE_LOCAL_DIR ?? defaultLocalDir(), env.NEXT_PUBLIC_APP_URL, env.AUTH_SECRET);
  } else {
    cached = new S3Storage({
      endpoint: env.S3_ENDPOINT,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      region: env.S3_REGION,
    });
  }
  return cached;
}
