import { describe, expect, it } from "vitest";
import { generateKeyPair, hashSecretKey, randomToken, verifySecretKey } from "./keys";

const PEPPER = "p".repeat(32);

describe("keys", () => {
  it("generates keys in the documented format", () => {
    const { publicKey, secretKey } = generateKeyPair();
    expect(publicKey).toMatch(/^pk_live_[A-Za-z0-9]{24}$/);
    expect(secretKey).toMatch(/^sk_live_[A-Za-z0-9]{32}$/);
  });

  it("does not repeat", () => {
    const set = new Set(Array.from({ length: 1000 }, () => randomToken(24)));
    expect(set.size).toBe(1000);
  });

  it("verifies only the matching secret and pepper", () => {
    const { secretKey } = generateKeyPair();
    const hash = hashSecretKey(secretKey, PEPPER);
    expect(hash).not.toContain(secretKey);
    expect(verifySecretKey(secretKey, hash, PEPPER)).toBe(true);
    expect(verifySecretKey(secretKey + "x", hash, PEPPER)).toBe(false);
    expect(verifySecretKey(secretKey, hash, "q".repeat(32))).toBe(false);
  });
});
