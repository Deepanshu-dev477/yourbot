import { and, desc, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, withTenant, type Db } from "../client";
import { apiKeys } from "../schema";

export const OriginSchema = z
  .string()
  .trim()
  .transform((s, ctx) => {
    try {
      const u = new URL(s);
      if (!["https:", "http:"].includes(u.protocol)) throw new Error();
      return u.origin;
    } catch {
      ctx.addIssue({ code: "custom", message: `Not a valid origin: ${s}` });
      return z.NEVER;
    }
  });
export const OriginsSchema = z.array(OriginSchema).max(50);

const CreateKeyInput = z.object({
  publicKey: z.string().regex(/^pk_live_[A-Za-z0-9]{24}$/),
  secretKeyHash: z.string().min(32),
  secretKeyEnc: z.string().min(20).optional(),
  allowedOrigins: OriginsSchema.default([]),
});

const publicColumns = {
  id: apiKeys.id,
  publicKey: apiKeys.publicKey,
  allowedOrigins: apiKeys.allowedOrigins,
  revokedAt: apiKeys.revokedAt,
  createdAt: apiKeys.createdAt,
  /** True when the key can verify user tokens (created or rotated since Phase 5). */
  canSignTokens: sql<boolean>`${apiKeys.secretKeyEnc} is not null`,
};

export async function createApiKey(tenantId: string, input: z.input<typeof CreateKeyInput>, db?: Db) {
  const data = CreateKeyInput.parse(input);
  return withTenant(
    tenantId,
    async (tx) => (await tx.insert(apiKeys).values({ tenantId, ...data }).returning(publicColumns))[0]!,
    db,
  );
}

/**
 * Create a new key pair and give every other live key until `graceEnd`, in one transaction.
 * An advisory lock per tenant serialises concurrent rotations, so exactly one key stays without an
 * expiry (two parallel rotations used to leave two). Keys already expiring sooner keep their date.
 */
export async function rotateApiKey(
  tenantId: string,
  input: Omit<z.input<typeof CreateKeyInput>, "allowedOrigins">,
  graceEnd: Date,
  db?: Db,
) {
  return withTenant(
    tenantId,
    async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"rotate:" + tenantId}, 0))`);
      const [current] = await tx
        .select({ allowedOrigins: apiKeys.allowedOrigins })
        .from(apiKeys)
        .where(and(eq(apiKeys.tenantId, tenantId), isNull(apiKeys.revokedAt)))
        .orderBy(desc(apiKeys.createdAt))
        .limit(1);
      const data = CreateKeyInput.parse({ ...input, allowedOrigins: current?.allowedOrigins ?? [] });
      const [created] = await tx.insert(apiKeys).values({ tenantId, ...data }).returning(publicColumns);
      await tx
        .update(apiKeys)
        .set({ revokedAt: graceEnd })
        .where(
          and(
            eq(apiKeys.tenantId, tenantId),
            ne(apiKeys.id, created!.id),
            or(isNull(apiKeys.revokedAt), gt(apiKeys.revokedAt, graceEnd)),
          ),
        );
      return created!;
    },
    db,
  );
}

/**
 * End a key's rotation grace period immediately (e.g. its secret leaked). Only keys that are already
 * expiring qualify, so the workspace's current key can't be switched off by accident.
 */
export async function revokeExpiringKeyNow(tenantId: string, keyId: string, db?: Db) {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .update(apiKeys)
          .set({ revokedAt: sql`now()` })
          .where(and(eq(apiKeys.tenantId, tenantId), eq(apiKeys.id, keyId), gt(apiKeys.revokedAt, sql`now()`)))
          .returning(publicColumns)
      )[0] ?? null,
    db,
  );
}

export async function listApiKeys(tenantId: string, db?: Db) {
  return withTenant(
    tenantId,
    (tx) =>
      tx.select(publicColumns).from(apiKeys).where(eq(apiKeys.tenantId, tenantId)).orderBy(desc(apiKeys.createdAt)),
    db,
  );
}

/** Revoke now, or at `at` (used for the 24 h rotation grace period). */
export async function revokeApiKey(tenantId: string, keyId: string, at: Date = new Date(), db?: Db) {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .update(apiKeys)
          .set({ revokedAt: at })
          .where(and(eq(apiKeys.tenantId, tenantId), eq(apiKeys.id, keyId), isNull(apiKeys.revokedAt)))
          .returning(publicColumns)
      )[0] ?? null,
    db,
  );
}

export async function setAllowedOrigins(tenantId: string, keyId: string, origins: string[], db?: Db) {
  const allowedOrigins = [...new Set(OriginsSchema.parse(origins))];
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .update(apiKeys)
          .set({ allowedOrigins })
          .where(and(eq(apiKeys.tenantId, tenantId), eq(apiKeys.id, keyId)))
          .returning(publicColumns)
      )[0] ?? null,
    db,
  );
}

export interface ResolvedKey {
  keyId: string;
  tenantId: string;
  secretKeyHash: string;
  allowedOrigins: string[];
  revokedAt: Date | null;
}

/**
 * Public key → tenant. Runs before the tenant is known, via the SECURITY DEFINER function
 * `yb_resolve_public_key`, which returns only the single matching row.
 */
export async function resolvePublicKey(publicKey: string, db: Db = getDb()): Promise<ResolvedKey | null> {
  if (!/^pk_live_[A-Za-z0-9]{24}$/.test(publicKey)) return null;
  const rows = await db.execute<{
    id: string;
    tenant_id: string;
    secret_key_hash: string;
    allowed_origins: string[];
    revoked_at: string | null;
  }>(sql`select * from yb_resolve_public_key(${publicKey})`);
  const r = rows[0];
  if (!r) return null;
  return {
    keyId: r.id,
    tenantId: r.tenant_id,
    secretKeyHash: r.secret_key_hash,
    allowedOrigins: r.allowed_origins,
    revokedAt: r.revoked_at ? new Date(r.revoked_at) : null,
  };
}

/** The encrypted secret of a key, for verifying user tokens. Null if missing or not this tenant's. */
export async function getKeySigningSecret(tenantId: string, keyId: string, db?: Db): Promise<string | null> {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .select({ enc: apiKeys.secretKeyEnc })
          .from(apiKeys)
          .where(and(eq(apiKeys.tenantId, tenantId), eq(apiKeys.id, keyId)))
      )[0]?.enc ?? null,
    db,
  );
}
