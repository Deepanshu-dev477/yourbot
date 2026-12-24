import "server-only";
import { resolvePublicKey } from "@yourbot/db";
import { authenticatePublicKey, corsHeaders, type KeyContext } from "./authenticate";
import { resolveEndUser } from "./end-user";
import { env } from "./env";
import { AppError } from "./errors";
import type { EndUser } from "./user-token";

export interface PublicRequest extends KeyContext {
  user: EndUser | null;
  cors: Record<string, string>;
}

/**
 * Auth for browser/app-facing /api/v1 endpoints (docs/API.md §1): public key, allowed Origin
 * (our own /embed origin is trusted — middleware.ts limits who can frame it), optional signed
 * user token. Requests without an Origin are accepted only with a valid token (SECURITY.md §2).
 * `onCors` receives the CORS headers as soon as the origin is verified, for error responses.
 */
export async function authenticatePublicRequest(req: Request, onCors?: (h: Record<string, string>) => void): Promise<PublicRequest> {
  const ctx = await authenticatePublicKey(
    req.headers.get("x-yourbot-key"),
    req.headers.get("origin"),
    { resolvePublicKey },
    { trustedOrigins: [new URL(env().NEXT_PUBLIC_APP_URL).origin], allowNoOrigin: true },
  );
  const cors = corsHeaders(ctx.origin);
  onCors?.(cors);
  const user = await resolveEndUser(ctx.tenantId, ctx.keyId, req.headers.get("x-yourbot-user"));
  if (ctx.origin === null && !user) {
    throw new AppError("origin_not_allowed", "Requests without a browser origin need a signed user token.");
  }
  return { ...ctx, user, cors };
}

export function preflight(req: Request): Response {
  // Preflight carries no key; the real request is authenticated. Echo only well-formed origins.
  const origin = req.headers.get("origin");
  return new Response(null, { status: 204, headers: corsHeaders(origin && URL.canParse(origin) ? origin : null) });
}

export async function readJson(req: Request): Promise<unknown> {
  return req.json().catch(() => {
    throw new AppError("invalid_request", "Body must be JSON.");
  });
}
