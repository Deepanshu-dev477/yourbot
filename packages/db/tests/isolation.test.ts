import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createApiKey,
  createDocument,
  createTenantWithOwner,
  deleteDocument,
  findMembershipsByEmail,
  getDocument,
  getDb,
  getTenant,
  getWidgetSettings,
  listApiKeys,
  listDocuments,
  listDocumentChunks,
  publishBranding,
  replaceDocumentChunks,
  setDocumentAudience,
  setDocumentStatus,
  resolvePublicKey,
  revokeApiKey,
  setAllowedOrigins,
  withTenant,
} from "../src";
import { chunks, TENANT_TABLES, tenants } from "../src/schema";

/**
 * Rule 8 / SECURITY.md §3: two tenants, zero cross-tenant reads or writes, for every repository
 * and for raw SQL (RLS). Runs as the least-privilege app role from DATABASE_URL.
 */
const hasDb = !!process.env.DATABASE_URL;
const rand = () => randomBytes(4).toString("hex");
const pk = () => `pk_live_${randomBytes(12).toString("hex")}`;

describe.skipIf(!hasDb)("tenant isolation", () => {
  let a: { id: string; email: string; keyId: string; publicKey: string; docId: string };
  let b: typeof a;

  async function seed(label: string) {
    const email = `${label}-${rand()}@test.local`;
    const t = await createTenantWithOwner({ name: `Tenant ${label}`, slug: `${label}-${rand()}`, ownerEmail: email });
    const publicKey = pk();
    const key = await createApiKey(t.id, {
      publicKey,
      secretKeyHash: "h".repeat(64),
      allowedOrigins: [`https://${label}.example`],
    });
    const doc = await createDocument(t.id, { title: `${label} syllabus`, sourceType: "faq", audience: "admin" });
    return { id: t.id, email, keyId: key.id, publicKey, docId: doc.id };
  }

  beforeAll(async () => {
    a = await seed("a");
    b = await seed("b");
  });

  afterAll(async () => {
    for (const t of [a, b]) if (t) await withTenant(t.id, (tx) => tx.delete(tenants).where(sql`id = ${t.id}`));
  });

  it("tenants: each sees only itself", async () => {
    expect((await getTenant(a.id))?.id).toBe(a.id);
    const visible = await withTenant(a.id, (tx) => tx.select({ id: tenants.id }).from(tenants));
    expect(visible.map((r) => r.id)).toEqual([a.id]);
  });

  it("api keys: list, revoke and update never cross tenants", async () => {
    expect((await listApiKeys(a.id)).map((k) => k.id)).toEqual([a.keyId]);
    expect(await revokeApiKey(a.id, b.keyId)).toBeNull();
    expect(await setAllowedOrigins(a.id, b.keyId, ["https://evil.example"])).toBeNull();
    const bKey = (await listApiKeys(b.id))[0]!;
    expect(bKey.revokedAt).toBeNull();
    expect(bKey.allowedOrigins).toEqual(["https://b.example"]);
  });

  it("api keys: list never exposes the secret hash", async () => {
    expect(Object.keys((await listApiKeys(a.id))[0]!)).not.toContain("secretKeyHash");
  });

  it("resolvePublicKey maps a key to exactly its tenant", async () => {
    expect((await resolvePublicKey(a.publicKey))?.tenantId).toBe(a.id);
    expect((await resolvePublicKey(b.publicKey))?.tenantId).toBe(b.id);
    expect(await resolvePublicKey(pk())).toBeNull();
  });

  it("memberships resolve by email to the right tenant only", async () => {
    expect((await findMembershipsByEmail(a.email)).map((m) => m.tenantId)).toEqual([a.id]);
    expect((await findMembershipsByEmail(a.email.toUpperCase())).map((m) => m.role)).toEqual(["owner"]);
  });

  it("widget settings: publishing for A leaves B untouched", async () => {
    const before = await getWidgetSettings(b.id);
    const published = await publishBranding(a.id, { primaryColor: "#123456" });
    expect(published.version).toBe(2);
    const after = await getWidgetSettings(b.id);
    expect(after?.branding.primaryColor).toBe(before?.branding.primaryColor);
    expect(after?.version).toBe(1);
  });

  it("documents: list, get and delete never cross tenants", async () => {
    expect((await listDocuments(a.id)).map((d) => d.id)).toEqual([a.docId]);
    expect(await getDocument(a.id, b.docId)).toBeNull();
    expect(await deleteDocument(a.id, b.docId)).toBeNull();
    expect(await setDocumentAudience(a.id, b.docId, "public")).toBeNull();
    expect(await setDocumentStatus(a.id, b.docId, "failed", "x")).toBeNull();
    expect(await replaceDocumentChunks(a.id, b.docId, [], "h")).toBe(false);
    expect(await listDocumentChunks(a.id, b.docId)).toEqual([]);
    expect(await getDocument(b.id, b.docId)).not.toBeNull();
  });

  it("RLS: raw SQL in A's context cannot see B's rows in any tenant table", async () => {
    for (const table of TENANT_TABLES) {
      const rows = await withTenant(a.id, (tx) =>
        tx.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(table)} where tenant_id = ${b.id}`),
      );
      expect(rows[0]?.n, table).toBe(0);
    }
  });

  it("RLS: A cannot insert rows for B", async () => {
    await expect(
      withTenant(a.id, (tx) =>
        tx.execute(sql`insert into documents (tenant_id, title, source_type) values (${b.id}, 'x', 'faq')`),
      ),
    ).rejects.toThrow();
  });

  it("RLS: without a tenant context nothing is visible", async () => {
    const rows = await getDb().execute<{ n: number }>(sql`select count(*)::int as n from documents`);
    expect(rows[0]?.n).toBe(0);
  });

  it("deleting a document deletes its chunks", async () => {
    const doc = await createDocument(a.id, { title: "temp", sourceType: "faq" });
    await withTenant(a.id, (tx) =>
      tx.insert(chunks).values({
        tenantId: a.id,
        documentId: doc.id,
        audience: "public",
        content: "Semester 3: Data Structures",
        tokenCount: 5,
        embedding: Array.from({ length: 1024 }, () => 0.01),
      }),
    );
    expect(await deleteDocument(a.id, doc.id)).not.toBeNull();
    const left = await withTenant(a.id, (tx) =>
      tx.execute<{ n: number }>(sql`select count(*)::int as n from chunks where document_id = ${doc.id}`),
    );
    expect(left[0]?.n).toBe(0);
  });
});
