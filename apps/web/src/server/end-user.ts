import "server-only";
import { getKeySigningSecret } from "@yourbot/db";
import { env } from "./env";
import { decryptSecretKey } from "./keys";
import { verifyUserToken, type EndUser } from "./user-token";

const cache = new Map<string, { secret: string | null; until: number }>();
const TTL_MS = 5 * 60_000;

async function signingSecret(tenantId: string, keyId: string): Promise<string | null> {
  const hit = cache.get(keyId);
  if (hit && hit.until > Date.now()) return hit.secret;
  const enc = await getKeySigningSecret(tenantId, keyId);
  const secret = enc ? decryptSecretKey(enc, env().API_KEY_PEPPER) : null;
  if (cache.size > 1000) cache.clear();
  cache.set(keyId, { secret, until: Date.now() + TTL_MS });
  return secret;
}

/** The verified end user from X-YourBot-User, or null (= public) when absent or invalid. */
export async function resolveEndUser(tenantId: string, keyId: string, token: string | null): Promise<EndUser | null> {
  if (!token) return null;
  const secret = await signingSecret(tenantId, keyId);
  return secret ? verifyUserToken(token, secret) : null;
}
