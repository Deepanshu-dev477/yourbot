import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { brandingKey, defaultLocalDir, documentKey, isBrandingKey, isTenantKey, LocalStorage, S3Storage, safeFileName } from "./index";

const T = "3f1c4b52-7e2a-4c55-9a3b-1d2e3f4a5b6c";

describe("keys", () => {
  it("builds tenant-prefixed keys with safe names", () => {
    const key = documentKey(T, "../../BSc CS Syllabus (2026).pdf");
    expect(key).toMatch(new RegExp(`^tenants/${T}/documents/[0-9a-f-]{36}/BSc-CS-Syllabus-2026-.pdf$`));
    expect(isTenantKey(T, key)).toBe(true);
    expect(safeFileName("..")).toBe("file");
  });

  it("rejects keys outside the tenant or with traversal", () => {
    expect(isTenantKey(T, `tenants/other/documents/x/a.pdf`)).toBe(false);
    expect(isTenantKey(T, `tenants/${T}/../other/a.pdf`)).toBe(false);
    expect(isTenantKey(T, `tenants/${T}//a.pdf`)).toBe(false);
  });
});

describe("branding keys", () => {
  it("are tenant-scoped, random and the only public ones", () => {
    const k = brandingKey(T, "logo");
    expect(k).toMatch(new RegExp(`^tenants/${T}/branding/logo-[0-9a-f]{32}\\.png$`));
    expect(isBrandingKey(k)).toBe(true);
    expect(isTenantKey(T, k)).toBe(true);
    expect(isBrandingKey(documentKey(T, "a.pdf"))).toBe(false);
    expect(isBrandingKey(`tenants/${T}/branding/../documents/x.png`)).toBe(false);
  });
});

describe("LocalStorage", async () => {
  const dir = await mkdtemp(join(tmpdir(), "yb-storage-"));
  const s = new LocalStorage(dir, "http://localhost:3000", "s".repeat(32));
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("puts, heads, gets and deletes", async () => {
    await s.put(`tenants/${T}/a.txt`, "hello", "text/plain");
    expect((await s.head(`tenants/${T}/a.txt`))?.size).toBe(5);
    expect((await s.get(`tenants/${T}/a.txt`)).toString()).toBe("hello");
    await s.delete(`tenants/${T}/a.txt`);
    expect(await s.head(`tenants/${T}/a.txt`)).toBeNull();
  });

  it("refuses paths that escape the root", async () => {
    await expect(s.put("../escape.txt", "x", "text/plain")).rejects.toThrow();
  });

  it("signs upload URLs bound to key, type and expiry", async () => {
    const { url } = await s.createUploadUrl(`tenants/${T}/b.pdf`, "application/pdf");
    const q = new URL(url).searchParams;
    const exp = Number(q.get("expires"));
    expect(s.verify(q.get("key")!, "application/pdf", exp, q.get("sig")!)).toBe(true);
    expect(s.verify(q.get("key")!, "text/html", exp, q.get("sig")!)).toBe(false);
    expect(s.verify(`tenants/${T}/c.pdf`, "application/pdf", exp, q.get("sig")!)).toBe(false);
    expect(s.verify(q.get("key")!, "application/pdf", exp - 10_000, q.get("sig")!)).toBe(false);
  });
});

describe("S3Storage", () => {
  it("presigns a PUT with an expiry and signature", async () => {
    const s = new S3Storage({ endpoint: "https://acc.r2.cloudflarestorage.com", bucket: "yb", accessKeyId: "AK", secretAccessKey: "SK" });
    const { url } = await s.createUploadUrl(`tenants/${T}/x y.pdf`, "application/pdf", 300);
    const u = new URL(url);
    expect(u.pathname).toBe(`/yb/tenants/${T}/x%20y.pdf`);
    expect(u.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(u.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("defaultLocalDir", () => {
  it("resolves to <repo>/.storage from any app folder", () => {
    const repo = join(import.meta.dirname, "../../..");
    expect(defaultLocalDir(join(repo, "apps/web"))).toBe(join(repo, ".storage"));
    expect(defaultLocalDir(join(repo, "apps/worker/src"))).toBe(join(repo, ".storage"));
  });
});
