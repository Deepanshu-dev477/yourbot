import { randomUUID } from "node:crypto";

/** Every object lives under tenants/<tenantId>/ (SECURITY.md §3). */
export function tenantPrefix(tenantId: string): string {
  return `tenants/${tenantId}/`;
}

/** Keep file names readable but safe: ASCII letters, digits, dot, dash, underscore. */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(-100);
  return cleaned || "file";
}

export function documentKey(tenantId: string, fileName: string): string {
  return `${tenantPrefix(tenantId)}documents/${randomUUID()}/${safeFileName(fileName)}`;
}

/** True only for well-formed keys inside this tenant's prefix (no traversal). */
export function isTenantKey(tenantId: string, key: string): boolean {
  return (
    key.startsWith(tenantPrefix(tenantId)) &&
    !key.includes("..") &&
    !key.includes("\\") &&
    !key.includes("//") &&
    /^[\w./-]+$/.test(key)
  );
}

export type BrandingAssetKind = "logo" | "icon";

/** Branding images get random, immutable names so they can be cached forever. */
export function brandingKey(tenantId: string, kind: BrandingAssetKind): string {
  return `${tenantPrefix(tenantId)}branding/${kind}-${randomUUID().replace(/-/g, "")}.png`;
}

const BRANDING_KEY = /^tenants\/[0-9a-f-]{36}\/branding\/(logo|icon)-[0-9a-f]{32}\.png$/;

/** Only processed branding images may be served publicly; nothing else in storage is. */
export function isBrandingKey(key: string): boolean {
  return BRANDING_KEY.test(key);
}
