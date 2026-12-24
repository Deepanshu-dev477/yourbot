import { getTenant, getWidgetSettings, publishBranding } from "@yourbot/db";
import { BrandingSchema, DEFAULT_BRANDING } from "@yourbot/theme";
import { isOwnAssetUrl } from "@/server/branding";
import { AppError, toErrorResponse } from "@/server/errors";
import { requireTenantApi } from "@/server/session";

/** GET /api/dashboard/branding — the published branding (defaults if never published). */
export async function GET() {
  try {
    const { tenant } = await requireTenantApi();
    const s = await getWidgetSettings(tenant.id);
    return Response.json({ branding: s?.branding ?? DEFAULT_BRANDING, version: s?.version ?? 0 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** PUT /api/dashboard/branding — validate and publish. Widgets pick it up within ~1 minute (CDN s-maxage=60). */
export async function PUT(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    const branding = BrandingSchema.parse(await req.json().catch(() => {
      throw new AppError("invalid_request", "Body must be JSON.");
    }));
    for (const url of [branding.header.logoUrl, branding.launcher.customIconUrl]) {
      if (url && !isOwnAssetUrl(tenant.id, url)) throw new AppError("invalid_request", "Upload images here instead of linking to them.");
    }
    if (branding.launcher.iconType === "custom" && !branding.launcher.customIconUrl) {
      throw new AppError("invalid_request", "Upload a launcher icon or pick a preset.");
    }
    // Removing "Powered by YourBot" is a paid-plan feature (BRANDING §1).
    const t = await getTenant(tenant.id);
    if (t?.plan !== "pro") branding.showPoweredBy = true;
    const saved = await publishBranding(tenant.id, branding);
    return Response.json({ branding: saved.branding, version: saved.version });
  } catch (err) {
    return toErrorResponse(err);
  }
}
