import { documentKey, getStorage } from "@yourbot/storage";
import { z } from "zod";
import { MAX_DOCUMENT_BYTES, UPLOAD_TYPES, extOf } from "@/server/documents";
import { AppError, toErrorResponse } from "@/server/errors";
import { requireTenantApi } from "@/server/session";

const Body = z.object({
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
});

/** POST /api/dashboard/uploads — issue a short-lived upload URL for one document. */
export async function POST(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    const { fileName, size } = Body.parse(await req.json());
    const ext = extOf(fileName);
    if (!ext) throw new AppError("invalid_request", "Use PDF, DOCX, CSV or TXT files.");
    if (size > MAX_DOCUMENT_BYTES) throw new AppError("file_too_large", "Files must be 20 MB or smaller.");
    const storageKey = documentKey(tenant.id, fileName);
    const contentType = UPLOAD_TYPES[ext];
    const target = await getStorage().createUploadUrl(storageKey, contentType);
    return Response.json({ storageKey, upload: { ...target, method: "PUT" } }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
