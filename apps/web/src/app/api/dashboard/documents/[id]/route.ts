import { deleteDocument, getDocument, setDocumentAudience, setDocumentStatus } from "@yourbot/db";
import { enqueueIngest } from "@yourbot/jobs";
import { getStorage } from "@yourbot/storage";
import { z } from "zod";
import { Audience, toDocumentDto } from "@/server/documents";
import { AppError, toErrorResponse } from "@/server/errors";
import { requireTenantApi } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

const Id = z.uuid();
const Patch = z.union([
  z.object({ audience: Audience }).strict(),
  z.object({ action: z.literal("resync") }).strict(),
]);

/** PATCH /api/dashboard/documents/:id — change audience, or re-sync (re-read and re-index). */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { tenant } = await requireTenantApi();
    const id = Id.parse((await params).id);
    const body = Patch.parse(await req.json());

    if ("audience" in body) {
      const doc = await setDocumentAudience(tenant.id, id, body.audience);
      if (!doc) throw new AppError("not_found", "Document not found.");
      return Response.json({ document: toDocumentDto(doc) });
    }

    const current = await getDocument(tenant.id, id);
    if (!current) throw new AppError("not_found", "Document not found.");
    if (current.status === "queued" || current.status === "processing") {
      return Response.json({ document: toDocumentDto(current) }); // already in progress
    }
    const doc = await setDocumentStatus(tenant.id, id, "queued");
    try {
      await enqueueIngest({ tenantId: tenant.id, documentId: id });
    } catch (err) {
      await setDocumentStatus(tenant.id, id, current.status, "Could not start the re-sync. Try again.");
      throw err;
    }
    return Response.json({ document: toDocumentDto(doc!) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** DELETE /api/dashboard/documents/:id — remove the document, its chunks and its original file. */
export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { tenant } = await requireTenantApi();
    const id = Id.parse((await params).id);
    const doc = await deleteDocument(tenant.id, id);
    if (!doc) throw new AppError("not_found", "Document not found.");
    if (doc.storageKey) {
      await getStorage()
        .delete(doc.storageKey)
        .catch((e) => console.error("[documents] storage delete failed", doc.id, e));
    }
    return new Response(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
