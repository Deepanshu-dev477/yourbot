import "server-only";
import Redis from "ioredis";
import type { RateStore } from "./rate-limit";

const g = globalThis as unknown as { __ybRateRedis?: Redis };

/** Redis store: INCR + PEXPIRE in one MULTI. Fails fast (no offline queue) so chat isn't blocked. */
export class RedisRateStore implements RateStore {
  constructor(private readonly redis: Redis) {}

  async hit(key: string, windowMs: number) {
    const res = await this.redis.multi().incr(key).pexpire(key, windowMs, "NX").pttl(key).exec();
    if (!res) throw new Error("rate limit transaction aborted");
    for (const [err] of res) if (err) throw err;
    return { count: Number(res[0]![1]), resetMs: Math.max(0, Number(res[2]![1])) };
  }
}

/** Shared fail-fast Redis client for request-path work (rate limits, alert de-duplication). */
export function getRedis(): Redis {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set");
  g.__ybRateRedis ??= new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000 });
  return g.__ybRateRedis;
}

/**
 * The client refuses commands until its first connection is up (no offline queue), so callers that
 * must not see a false failure right after a restart (the health check) wait for it here.
 */
export async function getReadyRedis(): Promise<Redis> {
  const redis = getRedis();
  if (redis.status !== "ready") {
    await new Promise<void>((resolve, reject) => {
      redis.once("ready", resolve);
      redis.once("error", reject);
    });
  }
  return redis;
}

export function getRateStore(): RateStore {
  return new RedisRateStore(getRedis());
}
