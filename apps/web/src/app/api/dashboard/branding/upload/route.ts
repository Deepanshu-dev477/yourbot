import { z } from "zod";
import { MAX_BRANDING_BYTES, processBrandingImage, saveBrandingImage } from "@/server/branding";
import { AppError, toErrorResponse } from "@/server/errors";
import { requireTenantApi } from "@/server/session";

export const runtime = "nodejs";

const Kind = z.enum(["logo", "icon"]);

/** POST /api/dashboard/branding/upload (multipart: file, kind) → { url } of a processed PNG. */
export async function POST(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BRANDING_BYTES + 16_384) {
      throw new AppError("file_too_large", "Images must be 200 KB or smaller.");
    }
    const form = await req.formData().catch(() => {
      throw new AppError("invalid_request", "Send the image as form data.");
    });
    const kind = Kind.parse(form.get("kind"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("invalid_request", "Choose an image to upload.");
    const png = await processBrandingImage(Buffer.from(await file.arrayBuffer()), kind);
    return Response.json({ url: await saveBrandingImage(tenant.id, kind, png) }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
