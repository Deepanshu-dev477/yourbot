export interface UploadTarget {
  /** URL the browser PUTs the file body to. */
  url: string;
  /** Headers the browser must send with the PUT. */
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface ObjectInfo {
  size: number;
  contentType: string | null;
}

/** Object storage used for original uploads (docs/ARCHITECTURE.md §2). */
export interface Storage {
  createUploadUrl(key: string, contentType: string, expiresInSec?: number): Promise<UploadTarget>;
  head(key: string): Promise<ObjectInfo | null>;
  get(key: string): Promise<Buffer>;
  put(key: string, body: Buffer | string, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}
