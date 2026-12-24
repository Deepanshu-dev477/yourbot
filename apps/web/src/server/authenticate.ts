import type { ResolvedKey } from "@yourbot/db";
import { isOriginAllowed } from "@/lib/origins";
import { AppError } from "./errors";

export { isOriginAllowed };

export interface KeyContext {
  tenantId: string;
  keyId: string;
  /** The verified request origin, or null for no-Origin clients (mobile WebView, server). */
  origin: string | null;
}

export interface AuthenticateDeps {
  resolvePublicKey: (publicKey: string) => Promise<ResolvedKey | null>;
  now?: () => Date;
}

/**
 * Public API auth (docs/API.md §1): key → tenant, revocation, origin allowlist.
 * `trustedOrigins` are our own pages (the /embed iframe, which only the key's allowed domains may
 * frame — see middleware.ts). Requests without an Origin are allowed through here only when `allowNoOrigin` is set — callers
 * must then require a verified user token (mobile WebView) per docs/SECURITY.md §2.
 */
export async function authenticatePublicKey(
  publicKey: string | null,
  origin: string | null,
  deps: AuthenticateDeps,
  opts: { allowNoOrigin?: boolean; trustedOrigins?: readonly string[] } = {},
): Promise<KeyContext> {
  if (!publicKey) throw new AppError("invalid_key", "Missing API key.");
  const key = await deps.resolvePublicKey(publicKey);
  const now = deps.now?.() ?? new Date();
  if (!key || (key.revokedAt && key.revokedAt <= now)) {
    throw new AppError("invalid_key", "Unknown or revoked API key.");
  }
  if (origin === null) {
    if (!opts.allowNoOrigin) throw new AppError("origin_not_allowed", "This domain is not allowed for this key.");
  } else if (!opts.trustedOrigins?.includes(origin) && !isOriginAllowed(origin, key.allowedOrigins)) {
    throw new AppError("origin_not_allowed", "This domain is not allowed for this key.");
  }
  return { tenantId: key.tenantId, keyId: key.keyId, origin };
}

/** CORS headers for a verified origin only — never `*`. */
export function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Content-Type, X-YourBot-Key, X-YourBot-User",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}
