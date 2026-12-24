import { AwsClient } from "aws4fetch";
import type { ObjectInfo, Storage, UploadTarget } from "./types";

export interface S3Config {
  endpoint: string; // e.g. https://<account>.r2.cloudflarestorage.com
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string; // "auto" for R2
}

/** S3-compatible storage (Cloudflare R2 by default) using presigned URLs for browser uploads. */
export class S3Storage implements Storage {
  private readonly client: AwsClient;

  constructor(private readonly cfg: S3Config) {
    this.client = new AwsClient({
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      service: "s3",
      region: cfg.region ?? "auto",
    });
  }

  private url(key: string): string {
    const path = key.split("/").map(encodeURIComponent).join("/");
    return `${this.cfg.endpoint.replace(/\/$/, "")}/${this.cfg.bucket}/${path}`;
  }

  async createUploadUrl(key: string, contentType: string, expiresInSec = 600): Promise<UploadTarget> {
    const url = new URL(this.url(key));
    url.searchParams.set("X-Amz-Expires", String(expiresInSec));
    const signed = await this.client.sign(new Request(url, { method: "PUT", headers: { "Content-Type": contentType } }), {
      aws: { signQuery: true },
    });
    return {
      url: signed.url,
      headers: { "Content-Type": contentType },
      expiresAt: new Date(Date.now() + expiresInSec * 1000),
    };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const res = await this.client.fetch(this.url(key), { method: "HEAD" });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Storage HEAD failed: ${res.status}`);
    return { size: Number(res.headers.get("content-length") ?? 0), contentType: res.headers.get("content-type") };
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.client.fetch(this.url(key));
    if (!res.ok) throw new Error(`Storage GET failed: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async put(key: string, body: Buffer | string, contentType: string): Promise<void> {
    const res = await this.client.fetch(this.url(key), {
      method: "PUT",
      body: typeof body === "string" ? body : new Uint8Array(body),
      headers: { "Content-Type": contentType },
    });
    if (!res.ok) throw new Error(`Storage PUT failed: ${res.status}`);
  }

  async delete(key: string): Promise<void> {
    const res = await this.client.fetch(this.url(key), { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(`Storage DELETE failed: ${res.status}`);
  }
}
