import type { ResolvedKey } from "@yourbot/db";
import { describe, expect, it } from "vitest";
import { authenticatePublicKey, isOriginAllowed } from "./authenticate";
import { AppError } from "./errors";

const PK = "pk_live_" + "a".repeat(24);
const key: ResolvedKey = {
  keyId: "k1",
  tenantId: "t1",
  secretKeyHash: "x",
  allowedOrigins: ["https://college.edu", "https://*.college.edu"],
  revokedAt: null,
};
const deps = (k: ResolvedKey | null = key, now = new Date("2026-12-16T00:00:00Z")) => ({
  resolvePublicKey: async (pk: string) => (pk === PK ? k : null),
  now: () => now,
});

async function code(p: Promise<unknown>) {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof AppError ? `${e.status}:${e.code}` : "other";
  }
}

describe("isOriginAllowed", () => {
  it("matches exact origins and wildcard subdomains only", () => {
    expect(isOriginAllowed("https://college.edu", key.allowedOrigins)).toBe(true);
    expect(isOriginAllowed("https://apply.college.edu", key.allowedOrigins)).toBe(true);
    expect(isOriginAllowed("http://college.edu", key.allowedOrigins)).toBe(false);
    expect(isOriginAllowed("https://evilcollege.edu", key.allowedOrigins)).toBe(false);
    expect(isOriginAllowed("https://college.edu.evil.com", key.allowedOrigins)).toBe(false);
    expect(isOriginAllowed("not a url", key.allowedOrigins)).toBe(false);
  });

  it("matches a wildcard on its own port only", () => {
    expect(isOriginAllowed("https://apply.college.edu:8443", key.allowedOrigins)).toBe(false);
    expect(isOriginAllowed("https://apply.college.edu:8443", ["https://*.college.edu:8443"])).toBe(true);
    expect(isOriginAllowed("https://apply.college.edu", ["https://*.college.edu:8443"])).toBe(false);
    expect(isOriginAllowed("null", key.allowedOrigins)).toBe(false);
  });
});

describe("authenticatePublicKey", () => {
  it("accepts a valid key from an allowed origin", async () => {
    const ctx = await authenticatePublicKey(PK, "https://college.edu", deps());
    expect(ctx).toEqual({ tenantId: "t1", keyId: "k1", origin: "https://college.edu" });
  });

  it("rejects missing, unknown and revoked keys with 401", async () => {
    expect(await code(authenticatePublicKey(null, "https://college.edu", deps()))).toBe("401:invalid_key");
    expect(await code(authenticatePublicKey("pk_live_nope", "https://college.edu", deps()))).toBe("401:invalid_key");
    const revoked = { ...key, revokedAt: new Date("2026-12-15T00:00:00Z") };
    expect(await code(authenticatePublicKey(PK, "https://college.edu", deps(revoked)))).toBe("401:invalid_key");
  });

  it("keeps a rotated key working during its grace period", async () => {
    const grace = { ...key, revokedAt: new Date("2026-12-16T12:00:00Z") };
    expect(await code(authenticatePublicKey(PK, "https://college.edu", deps(grace)))).toBe("ok");
  });

  it("rejects a wrong origin with 403", async () => {
    expect(await code(authenticatePublicKey(PK, "https://evil.com", deps()))).toBe("403:origin_not_allowed");
  });

  it("rejects a missing origin unless the caller allows it", async () => {
    expect(await code(authenticatePublicKey(PK, null, deps()))).toBe("403:origin_not_allowed");
    expect(await code(authenticatePublicKey(PK, null, deps(), { allowNoOrigin: true }))).toBe("ok");
  });

  it("accepts our own embed origin only when it is passed as trusted", async () => {
    const app = "https://app.yourbot.com";
    expect(await code(authenticatePublicKey(PK, app, deps()))).toBe("403:origin_not_allowed");
    expect(await code(authenticatePublicKey(PK, app, deps(), { trustedOrigins: [app] }))).toBe("ok");
  });
});
