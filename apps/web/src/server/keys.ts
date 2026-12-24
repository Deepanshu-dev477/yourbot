import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Unbiased random string from a 62-char alphabet (rejection sampling). */
export function randomToken(length: number): string {
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < 248 && out.length < length) out += ALPHABET[byte % 62];
    }
  }
  return out;
}

export function generateKeyPair() {
  return { publicKey: `pk_live_${randomToken(24)}`, secretKey: `sk_live_${randomToken(32)}` };
}

/** SHA-256 HMAC with a server-side pepper, so a leaked DB alone can't verify guesses. */
export function hashSecretKey(secretKey: string, pepper: string): string {
  return createHmac("sha256", pepper).update(secretKey).digest("hex");
}

export function verifySecretKey(secretKey: string, hash: string, pepper: string): boolean {
  const a = Buffer.from(hashSecretKey(secretKey, pepper), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/*
 * Secret keys are also kept encrypted, because verifying HS256 user tokens needs the key itself
 * (docs/SECURITY.md §2). AES-256-GCM with a key derived from API_KEY_PEPPER via HKDF.
 */
function encryptionKey(pepper: string): Buffer {
  return Buffer.from(hkdfSync("sha256", pepper, "yourbot", "secret-key-encryption:v1", 32));
}

export function encryptSecretKey(secretKey: string, pepper: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(pepper), iv);
  const ct = Buffer.concat([cipher.update(secretKey, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptSecretKey(enc: string, pepper: string): string | null {
  const [v, iv, tag, ct] = enc.split(".");
  if (v !== "v1" || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", encryptionKey(pepper), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
