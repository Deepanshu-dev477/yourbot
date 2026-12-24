import { getStorage, LocalStorage } from "@yourbot/storage";
import { MAX_DOCUMENT_BYTES } from "@/server/documents";
import { AppError, toErrorResponse } from "@/server/errors";

/**
 * PUT /api/dev/storage — development stand-in for presigned R2 uploads. Only exists with the
 * local storage driver outside production; the HMAC-signed URL binds key, content type and expiry.
 */
export async function PUT(req: Request) {
  try {
    const storage = getStorage();
    if (process.env.NODE_ENV === "production" || !(storage instanceof LocalStorage)) {
      throw new AppError("not_found", "Not found.");
    }
    const q = new URL(req.url).searchParams;
    const key = q.get("key") ?? "";
    const contentType = req.headers.get("content-type") ?? "";
    if (!storage.verify(key, contentType, Number(q.get("expires")), q.get("sig") ?? "")) {
      throw new AppError("forbidden", "Upload link is invalid or expired.");
    }
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_DOCUMENT_BYTES) throw new AppError("file_too_large", "Files must be 20 MB or smaller.");
    const body = Buffer.from(await req.arrayBuffer());
    if (body.length > MAX_DOCUMENT_BYTES) throw new AppError("file_too_large", "Files must be 20 MB or smaller.");
    await storage.put(key, body, contentType);
    return new Response(null, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
