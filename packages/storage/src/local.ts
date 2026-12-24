import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import type { ObjectInfo, Storage, UploadTarget } from "./types";

/**
 * Development storage on the local disk. Upload URLs point at the web app's dev-only route
 * `/api/dev/storage`, signed with an HMAC so they can't be forged or reused for another key.
 */
export class LocalStorage implements Storage {
  constructor(
    private readonly root: string,
    private readonly appUrl: string,
    private readonly secret: string,
  ) {}

  private path(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(resolve(this.root) + sep)) throw new Error("Invalid storage key");
    return p;
  }

  sign(key: string, contentType: string, expires: number): string {
    return createHmac("sha256", this.secret).update(`${key}\n${contentType}\n${expires}`).digest("hex");
  }

  verify(key: string, contentType: string, expires: number, sig: string): boolean {
    if (!Number.isFinite(expires) || expires < Date.now() / 1000) return false;
    const a = Buffer.from(this.sign(key, contentType, expires), "hex");
    const b = Buffer.from(sig, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async createUploadUrl(key: string, contentType: string, expiresInSec = 600): Promise<UploadTarget> {
    const expires = Math.floor(Date.now() / 1000) + expiresInSec;
    const qs = new URLSearchParams({ key, expires: String(expires), sig: this.sign(key, contentType, expires) });
    return {
      url: `${this.appUrl}/api/dev/storage?${qs}`,
      headers: { "Content-Type": contentType },
      expiresAt: new Date(expires * 1000),
    };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    try {
      const s = await stat(this.path(key));
      return { size: s.size, contentType: null };
    } catch {
      return null;
    }
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async put(key: string, body: Buffer | string, _contentType?: string): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
