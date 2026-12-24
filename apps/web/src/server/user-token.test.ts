import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecretKey, encryptSecretKey } from "./keys";
import { audiencesFor, verifyUserToken } from "./user-token";

const SECRET = "sk_live_" + "x".repeat(32);
const NOW = Date.parse("2026-12-18T10:00:00Z");
const now = Math.floor(NOW / 1000);
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

function sign(claims: Record<string, unknown>, opts: { secret?: string; header?: Record<string, unknown> } = {}) {
  const h = b64(opts.header ?? { alg: "HS256", typ: "JWT" });
  const p = b64(claims);
  const sig = createHmac("sha256", opts.secret ?? SECRET).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${sig}`;
}

const good = { sub: "student-1042", role: "student", name: "Asha", iat: now, exp: now + 3600 };

describe("verifyUserToken", () => {
  it("accepts a valid HS256 token", () => {
    expect(verifyUserToken(sign(good), SECRET, NOW)).toEqual({ sub: "student-1042", role: "student", name: "Asha" });
  });

  it("rejects a wrong secret or a tampered payload", () => {
    expect(verifyUserToken(sign(good, { secret: "sk_live_other" }), SECRET, NOW)).toBeNull();
    const [h, , s] = sign(good).split(".");
    expect(verifyUserToken(`${h}.${b64({ ...good, role: "admin" })}.${s}`, SECRET, NOW)).toBeNull();
  });

  it("rejects alg none and other algorithms", () => {
    const none = `${b64({ alg: "none" })}.${b64({ ...good, role: "admin" })}.`;
    expect(verifyUserToken(none, SECRET, NOW)).toBeNull();
    expect(verifyUserToken(sign(good, { header: { alg: "HS512" } }), SECRET, NOW)).toBeNull();
  });

  it("requires exp, rejects expired tokens and lifetimes over 1 hour", () => {
    const { exp: _exp, ...noExp } = good;
    expect(verifyUserToken(sign(noExp), SECRET, NOW)).toBeNull();
    expect(verifyUserToken(sign({ ...good, exp: now - 120 }), SECRET, NOW)).toBeNull();
    expect(verifyUserToken(sign({ ...good, exp: now + 86400 }), SECRET, NOW)).toBeNull();
    expect(verifyUserToken(sign({ ...good, iat: now - 7200, exp: now + 60 }), SECRET, NOW)).toBeNull();
  });

  it("rejects unknown roles and missing subjects", () => {
    expect(verifyUserToken(sign({ ...good, role: "superadmin" }), SECRET, NOW)).toBeNull();
    expect(verifyUserToken(sign({ ...good, sub: "" }), SECRET, NOW)).toBeNull();
    expect(verifyUserToken("not.a.token", SECRET, NOW)).toBeNull();
  });
});

describe("audiencesFor", () => {
  it("never gives a student or public visitor admin content", () => {
    expect(audiencesFor("public")).toEqual(["public"]);
    expect(audiencesFor("student")).toEqual(["public", "student"]);
    expect(audiencesFor("student")).not.toContain("admin");
    expect(audiencesFor("admin")).toEqual(["public", "student", "admin"]);
  });
});

describe("secret key encryption", () => {
  const pepper = "p".repeat(64);
  it("round-trips and rejects tampering or the wrong pepper", () => {
    const enc = encryptSecretKey(SECRET, pepper);
    expect(enc).not.toContain(SECRET);
    expect(decryptSecretKey(enc, pepper)).toBe(SECRET);
    expect(decryptSecretKey(enc, "q".repeat(64))).toBeNull();
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(decryptSecretKey(parts.join("."), pepper)).toBeNull();
  });
});
