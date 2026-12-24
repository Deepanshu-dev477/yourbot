import { createHmac, timingSafeEqual } from "node:crypto";
import { AUDIENCES, type Audience } from "@yourbot/db";

export interface EndUser {
  sub: string;
  role: Audience;
  name?: string;
}

const MAX_LIFETIME_S = 3600;
const LEEWAY_S = 60;

const b64json = (part: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/**
 * Verifies a user token (docs/API.md §1): JWT, HS256 only, signed with the key's secret,
 * `exp` required and at most 1 hour after `iat`/now. Returns null for anything else; callers
 * then treat the user as public. The role comes only from here (rule 2).
 */
export function verifyUserToken(token: string, secret: string, nowMs = Date.now()): EndUser | null {
  if (token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  const header = b64json(h);
  if (!header || header.alg !== "HS256" || (header.typ !== undefined && header.typ !== "JWT")) return null;

  const expected = createHmac("sha256", secret).update(`${h}.${p}`).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  const c = b64json(p);
  if (!c) return null;
  const now = Math.floor(nowMs / 1000);
  if (typeof c.exp !== "number" || c.exp <= now - LEEWAY_S) return null;
  if (c.exp > now + MAX_LIFETIME_S + LEEWAY_S) return null;
  if (typeof c.iat === "number" && (c.iat > now + LEEWAY_S || c.exp - c.iat > MAX_LIFETIME_S + LEEWAY_S)) return null;
  if (typeof c.nbf === "number" && c.nbf > now + LEEWAY_S) return null;
  if (typeof c.sub !== "string" || !c.sub || c.sub.length > 200) return null;
  if (!(AUDIENCES as readonly unknown[]).includes(c.role)) return null;
  return {
    sub: c.sub,
    role: c.role as Audience,
    ...(typeof c.name === "string" ? { name: c.name.slice(0, 100) } : {}),
  };
}

/**
 * Which content a role may see (docs/WIDGET_INTEGRATION.md §4):
 * public → public; student → public + student; admin → everything.
 */
export function audiencesFor(role: Audience): Audience[] {
  if (role === "admin") return ["public", "student", "admin"];
  if (role === "student") return ["public", "student"];
  return ["public"];
}
