import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiKey, createTenantWithOwner, listApiKeys, revokeExpiringKeyNow, rotateApiKey, withTenant } from "../src";
import { tenants } from "../src/schema";

const hasDb = !!process.env.DATABASE_URL;
const rand = () => randomBytes(4).toString("hex");
const pk = () => `pk_live_${randomBytes(18).toString("base64url").replace(/[-_]/g, "a").slice(0, 24)}`;
const keyInput = () => ({ publicKey: pk(), secretKeyHash: randomBytes(32).toString("hex") });

describe.skipIf(!hasDb)("api key rotation", () => {
  let t: string;
  const live = async () => (await listApiKeys(t)).filter((k) => !k.revokedAt);

  beforeAll(async () => {
    t = (await createTenantWithOwner({ name: "keys", slug: `keys-${rand()}`, ownerEmail: `keys-${rand()}@t.local` })).id;
    await createApiKey(t, { ...keyInput(), allowedOrigins: ["https://college.test"] });
  });
  afterAll(async () => {
    if (t) await withTenant(t, (tx) => tx.delete(tenants).where(sql`id = ${t}`));
  });

  it("creates a key with the old origins and gives the old key a grace period", async () => {
    const grace = new Date(Date.now() + 86_400_000);
    const created = await rotateApiKey(t, keyInput(), grace);
    expect(created.allowedOrigins).toEqual(["https://college.test"]);
    expect((await live()).map((k) => k.id)).toEqual([created.id]);
    const old = (await listApiKeys(t)).find((k) => k.id !== created.id)!;
    expect(old.revokedAt?.getTime()).toBe(grace.getTime());
  });

  it("leaves exactly one live key after concurrent rotations", async () => {
    const grace = new Date(Date.now() + 86_400_000);
    await Promise.all([rotateApiKey(t, keyInput(), grace), rotateApiKey(t, keyInput(), grace), rotateApiKey(t, keyInput(), grace)]);
    expect(await live()).toHaveLength(1);
  });

  it("stops an expiring key now, but never the current key", async () => {
    const [current] = await live();
    expect(await revokeExpiringKeyNow(t, current!.id)).toBeNull();
    const expiring = (await listApiKeys(t)).find((k) => k.revokedAt && k.revokedAt > new Date())!;
    const stopped = await revokeExpiringKeyNow(t, expiring.id);
    expect(stopped!.revokedAt!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(await revokeExpiringKeyNow(t, expiring.id)).toBeNull();
  });
});
