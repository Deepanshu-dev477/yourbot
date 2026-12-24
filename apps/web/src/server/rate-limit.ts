import { AppError } from "./errors";

/** Atomic counter for a fixed window: returns the count after increment and ms left in the window. */
export interface RateStore {
  hit(key: string, windowMs: number): Promise<{ count: number; resetMs: number }>;
}

export interface Limit {
  key: string;
  max: number;
  windowMs: number;
}

/** docs/API.md §6. */
const perMinute = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 && n <= 100_000 ? n : fallback;
};

/**
 * Chat limits per minute. Override with RATE_LIMIT_CHAT_PER_KEY / RATE_LIMIT_CHAT_PER_IP (e.g. on a
 * staging deployment for the load test in loadtest/); invalid values fall back to the defaults.
 */
export const CHAT_LIMITS = {
  perKey: { max: perMinute("RATE_LIMIT_CHAT_PER_KEY", 60), windowMs: 60_000 },
  perIp: { max: perMinute("RATE_LIMIT_CHAT_PER_IP", 15), windowMs: 60_000 },
} as const;

/**
 * Throws `rate_limited` (with Retry-After) when any limit is exceeded. If the store is down the
 * request is allowed and the error logged: a Redis outage must not take chat offline.
 */
export async function enforceLimits(store: RateStore, limits: Limit[]): Promise<void> {
  for (const l of limits) {
    let res: { count: number; resetMs: number };
    try {
      res = await store.hit(`rl:${l.key}:${Math.floor(Date.now() / l.windowMs)}`, l.windowMs);
    } catch (err) {
      console.error("[rate-limit] store unavailable, allowing request", err);
      return;
    }
    if (res.count > l.max) {
      throw new AppError("rate_limited", "Too many requests. Please wait a moment and try again.", {
        "Retry-After": String(Math.max(1, Math.ceil(res.resetMs / 1000))),
      });
    }
  }
}

/** In-process store for tests and single-instance development without Redis. */
export class MemoryRateStore implements RateStore {
  private readonly counts = new Map<string, { count: number; expires: number }>();
  constructor(private readonly now: () => number = Date.now) {}

  async hit(key: string, windowMs: number) {
    const t = this.now();
    const cur = this.counts.get(key);
    const entry = cur && cur.expires > t ? cur : { count: 0, expires: t + windowMs };
    entry.count += 1;
    this.counts.set(key, entry);
    return { count: entry.count, resetMs: entry.expires - t };
  }
}

/** Client IP from the proxy headers (Vercel sets x-forwarded-for; first entry is the client). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "unknown";
}
