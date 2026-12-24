import "server-only";
import { brandingKey, getStorage, isBrandingKey, type BrandingAssetKind } from "@yourbot/storage";
import sharp from "sharp";
import { env } from "./env";
import { AppError } from "./errors";

export const MAX_BRANDING_BYTES = 200 * 1024;

type ImageType = "png" | "webp" | "svg";

/** Magic bytes, not the file name or the browser's claim. */
export function sniffImage(buf: Buffer): ImageType | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  const head = buf.subarray(0, 1024).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return "svg";
  return null;
}

/**
 * Every upload becomes a fresh PNG (BRANDING §5). SVGs are rasterised, so scripts, event
 * handlers and links simply don't survive; anything that could make the renderer fetch or
 * expand external content is refused before rendering.
 */
export async function processBrandingImage(buf: Buffer, kind: BrandingAssetKind): Promise<Buffer> {
  if (buf.length > MAX_BRANDING_BYTES) throw new AppError("file_too_large", "Images must be 200 KB or smaller.");
  const type = sniffImage(buf);
  if (!type) throw new AppError("invalid_request", "Use a PNG, WebP or SVG image.");
  if (type === "svg") {
    const text = buf.toString("utf8");
    if (/<!(DOCTYPE|ENTITY)/i.test(text) || /(href|src)\s*=\s*["']\s*(?!#|data:image\/(png|jpeg|webp);)/i.test(text)) {
      throw new AppError("invalid_request", "This SVG links to other files. Export it as a plain SVG or a PNG.");
    }
  }
  try {
    const img = sharp(buf, { limitInputPixels: 25_000_000, density: type === "svg" ? 288 : undefined });
    const out =
      kind === "icon"
        ? img.resize(128, 128, { fit: "cover" })
        : img.resize({ height: 256, width: 1024, fit: "inside", withoutEnlargement: true });
    return await out.png({ compressionLevel: 9 }).toBuffer();
  } catch {
    throw new AppError("invalid_request", "This image couldn't be read. Try exporting it again.");
  }
}

/** Public URL for a stored branding image (served by /assets, cached forever). */
export function assetUrl(key: string): string {
  return `${env().NEXT_PUBLIC_CDN_URL.replace(/\/$/, "")}/assets/${key}`;
}

/** Branding may only point at this tenant's own processed images — never hot-linked URLs. */
export function isOwnAssetUrl(tenantId: string, url: string): boolean {
  const prefix = `${env().NEXT_PUBLIC_CDN_URL.replace(/\/$/, "")}/assets/`;
  if (!url.startsWith(prefix)) return false;
  const key = url.slice(prefix.length);
  return isBrandingKey(key) && key.startsWith(`tenants/${tenantId}/`);
}

export async function saveBrandingImage(tenantId: string, kind: BrandingAssetKind, png: Buffer): Promise<string> {
  const key = brandingKey(tenantId, kind);
  await getStorage().put(key, png, "image/png");
  return assetUrl(key);
}
