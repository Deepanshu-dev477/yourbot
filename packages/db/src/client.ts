import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __ybDb?: { db: Db; client: postgres.Sql } };

/** Create a database handle. `prepare: false` keeps it compatible with Neon's pooled (PgBouncer) URL. */
export function createDb(url: string): { db: Db; client: postgres.Sql } {
  const client = postgres(url, { prepare: false, max: 10 });
  return { db: drizzle(client, { schema }), client };
}

/** Shared app connection from DATABASE_URL (least-privilege role, subject to RLS). */
export function getDb(): Db {
  if (!globalForDb.__ybDb) {
    const url = z.string().min(1, "DATABASE_URL is not set").parse(process.env.DATABASE_URL);
    globalForDb.__ybDb = createDb(url);
  }
  return globalForDb.__ybDb.db;
}

const TenantId = z.uuid();

/**
 * Run `fn` in a transaction scoped to one tenant. Sets `app.tenant_id` so Row-Level Security
 * only exposes that tenant's rows. Repositories must also filter by tenantId explicitly.
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, db: Db = getDb()) {
  const id = TenantId.parse(tenantId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${id}, true)`);
    return fn(tx);
  });
}

/** Liveness check for /api/health. Touches no tenant data. */
export async function pingDb(db: Db = getDb()): Promise<void> {
  await db.execute(sql`select 1`);
}
