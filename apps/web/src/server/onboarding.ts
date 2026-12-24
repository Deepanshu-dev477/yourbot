import "server-only";
import { createApiKey, createTenantWithOwner, findMembershipsByEmail, type Membership } from "@yourbot/db";
import { env } from "./env";
import { encryptSecretKey, generateKeyPair, hashSecretKey } from "./keys";
import { randomToken } from "./keys";

/** Slug from an email's local part plus a short random suffix: "asha-k3x9". */
export function slugFromEmail(email: string): string {
  const base = (email.split("@")[0] ?? "team")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  return `${base || "team"}-${randomToken(4).toLowerCase()}`;
}

/**
 * Called on every sign-in. Returns the user's first tenant, creating one (with a public key) on
 * their first visit — that is signup (ROADMAP Phase 1). The secret key is NOT kept here: the user
 * generates one from the Install page, where it is shown once.
 */
export async function ensureTenantForUser(email: string, displayName?: string | null): Promise<Membership> {
  const existing = await findMembershipsByEmail(email);
  if (existing[0]) return existing[0];

  const name = displayName?.trim() || email.split("@")[0] || "My workspace";
  const tenant = await createTenantWithOwner({ name, slug: slugFromEmail(email), ownerEmail: email });
  const { publicKey, secretKey } = generateKeyPair();
  await createApiKey(tenant.id, { publicKey, secretKeyHash: hashSecretKey(secretKey, env().API_KEY_PEPPER),
    secretKeyEnc: encryptSecretKey(secretKey, env().API_KEY_PEPPER) });
  return { tenantId: tenant.id, tenantName: tenant.name, role: "owner" };
}
