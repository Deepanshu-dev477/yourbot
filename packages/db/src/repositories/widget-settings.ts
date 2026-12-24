import { BrandingSchema, type Branding, type BrandingInput } from "@yourbot/theme";
import { eq, sql } from "drizzle-orm";
import { withTenant, type Db } from "../client";
import { widgetSettings } from "../schema";

export interface WidgetSettings {
  branding: Branding;
  version: number;
  updatedAt: Date;
}

export async function getWidgetSettings(tenantId: string, db?: Db): Promise<WidgetSettings | null> {
  return withTenant(
    tenantId,
    async (tx) => {
      const row = (await tx.select().from(widgetSettings).where(eq(widgetSettings.tenantId, tenantId)))[0];
      if (!row) return null;
      // Re-parse on read so older stored JSON picks up new defaults.
      return { branding: BrandingSchema.parse(row.branding), version: row.version, updatedAt: row.updatedAt };
    },
    db,
  );
}

/** Validate and publish branding; bumps `version` so caches can be invalidated. */
export async function publishBranding(tenantId: string, input: BrandingInput, db?: Db): Promise<WidgetSettings> {
  const branding = BrandingSchema.parse(input);
  return withTenant(
    tenantId,
    async (tx) => {
      const [row] = await tx
        .insert(widgetSettings)
        .values({ tenantId, branding })
        .onConflictDoUpdate({
          target: widgetSettings.tenantId,
          set: { branding, version: sql`${widgetSettings.version} + 1`, updatedAt: sql`now()` },
        })
        .returning();
      return { branding, version: row!.version, updatedAt: row!.updatedAt };
    },
    db,
  );
}
