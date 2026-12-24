import { pingDb } from "@yourbot/db";
import { ingestQueueStats } from "@yourbot/jobs";
import { getReadyRedis } from "@/server/redis-rate-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKLOG_ALERT = 100;

async function within<T>(fn: () => Promise<T>, ms = 3000): Promise<{ ok: true; value: T } | { ok: false }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), ms);
    });
    return { ok: true, value: await Promise.race([fn(), timeout]) };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET /api/health — for the uptime monitor. 200 when the database and Redis answer; 503 otherwise.
 * `degraded` flags a stuck ingest queue (no worker, or a backlog over 100) without failing the check,
 * because chat still works. Reveals no tenant data or configuration.
 */
export async function GET() {
  const [db, redis, queue] = await Promise.all([
    within(() => pingDb()),
    within(async () => (await getReadyRedis()).ping()),
    within(() => ingestQueueStats()),
  ]);
  const q = queue.ok ? queue.value : null;
  const ok = db.ok && redis.ok;
  const degraded = !q || q.workers === 0 || q.waiting > BACKLOG_ALERT;
  return Response.json(
    {
      status: ok ? (degraded ? "degraded" : "ok") : "down",
      database: db.ok,
      redis: redis.ok,
      worker: q ? { connected: q.workers, waiting: q.waiting, active: q.active, failed: q.failed } : null,
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
