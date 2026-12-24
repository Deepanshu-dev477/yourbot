import { DEFAULT_BRANDING } from "@yourbot/theme";
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb, withTenant, type Db } from "../client";
import { tenants, users, widgetSettings } from "../schema";

export const CreateTenantInput = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/),
  ownerEmail: z.email().toLowerCase(),
});

/** Signup: create the tenant, its owner membership and default branding in one transaction. */
export async function createTenantWithOwner(input: z.input<typeof CreateTenantInput>, db?: Db) {
  const data = CreateTenantInput.parse(input);
  const tenantId = randomUUID();
  return withTenant(
    tenantId,
    async (tx) => {
      const [tenant] = await tx
        .insert(tenants)
        .values({ id: tenantId, name: data.name, slug: data.slug })
        .returning();
      await tx.insert(users).values({ tenantId, email: data.ownerEmail, role: "owner" });
      await tx.insert(widgetSettings).values({ tenantId, branding: DEFAULT_BRANDING });
      return tenant!;
    },
    db,
  );
}

export async function getTenant(tenantId: string, db?: Db) {
  return withTenant(
    tenantId,
    async (tx) => (await tx.select().from(tenants).where(eq(tenants.id, tenantId)))[0] ?? null,
    db,
  );
}

export interface Membership {
  tenantId: string;
  tenantName: string;
  role: "owner" | "editor";
}

/**
 * Tenants a dashboard user belongs to. This lookup happens before a tenant is known, so it goes
 * through the SECURITY DEFINER function `yb_memberships_for_email` (see migrations).
 */
export async function findMembershipsByEmail(email: string, db: Db = getDb()): Promise<Membership[]> {
  const addr = z.email().toLowerCase().parse(email);
  const rows = await db.execute<{ tenant_id: string; tenant_name: string; role: Membership["role"] }>(
    sql`select tenant_id, tenant_name, role from yb_memberships_for_email(${addr})`,
  );
  return rows.map((r) => ({ tenantId: r.tenant_id, tenantName: r.tenant_name, role: r.role }));
}

/** Delete a tenant and, by cascade, all its data (SECURITY.md §7). Storage cleanup is separate. */
export async function deleteTenant(tenantId: string, db?: Db): Promise<boolean> {
  return withTenant(
    tenantId,
    async (tx) => (await tx.delete(tenants).where(eq(tenants.id, tenantId)).returning({ id: tenants.id })).length > 0,
    db,
  );
}
