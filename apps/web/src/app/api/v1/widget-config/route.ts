import { getWidgetSettings, resolvePublicKey } from "@yourbot/db";
import { z } from "zod";
import { authenticatePublicKey, corsHeaders } from "@/server/authenticate";
import { AppError, toErrorResponse } from "@/server/errors";

const Query = z.object({ key: z.string().max(64) });

/** GET /api/v1/widget-config?key=pk_live_… — tenant branding for widget.js (docs/API.md §2). */
export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  try {
    const { key } = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
    // widget.js runs in the browser, so an Origin is required here.
    const ctx = await authenticatePublicKey(key, origin, { resolvePublicKey });
    const settings = await getWidgetSettings(ctx.tenantId);
    if (!settings) throw new AppError("not_found", "Widget is not configured.");
    return Response.json(
      { version: settings.version, ...settings.branding },
      {
        headers: {
          ...corsHeaders(ctx.origin),
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
        },
      },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export function OPTIONS(req: Request) {
  // Preflight carries no key; the real request is authenticated. Echo only well-formed origins.
  const origin = req.headers.get("origin");
  return new Response(null, { status: 204, headers: corsHeaders(origin && URL.canParse(origin) ? origin : null) });
}
