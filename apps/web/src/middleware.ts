import { resolvePublicKey } from "@yourbot/db";
import { NextResponse, type NextRequest } from "next/server";

/**
 * /embed may be framed only by the key's allowed domains (CSP frame-ancestors). Unknown or
 * revoked keys get 'self' only, so the page can't be framed anywhere else.
 */
export async function middleware(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("key");
  let ancestors = ["'self'"];
  if (key && /^pk_(live|test)_[A-Za-z0-9]{8,64}$/.test(key)) {
    try {
      const resolved = await resolvePublicKey(key);
      if (resolved && (!resolved.revokedAt || resolved.revokedAt > new Date())) {
        ancestors = ancestors.concat(resolved.allowedOrigins.filter((o) => /^https?:\/\/[^\s;,'"]+$/.test(o)));
      }
    } catch (err) {
      console.error("[embed] key lookup failed", err);
    }
  }
  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", `frame-ancestors ${ancestors.join(" ")}`);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = { matcher: ["/embed"], runtime: "nodejs" };
