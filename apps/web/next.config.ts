import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

// One .env at the monorepo root serves every app (docs/DEPLOYMENT.md §3). Real env vars win.
const rootEnv = resolve(import.meta.dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const config: NextConfig = {
  // Docker builds set NEXT_OUTPUT=standalone (apps/web/Dockerfile); Vercel builds leave it unset.
  ...(process.env.NEXT_OUTPUT === "standalone"
    ? { output: "standalone" as const, outputFileTracingRoot: resolve(import.meta.dirname, "../..") }
    : {}),
  transpilePackages: ["@yourbot/theme", "@yourbot/ui", "@yourbot/ai", "@yourbot/chat-core", "@yourbot/db", "@yourbot/storage", "@yourbot/jobs"],
  // Queue clients run as plain Node modules; bundling trips on BullMQ optional backends.
  serverExternalPackages: ["bullmq", "ioredis", "@anthropic-ai/sdk"],
  poweredByHeader: false,
  async headers() {
    // Dashboard and marketing pages must never be framed. /embed and /api/v1 get their own headers later.
    return [{ source: "/((?!embed|api/v1).*)", headers: securityHeaders }];
  },
};

export default config;
