import { createDocument, deleteDocument, listDocuments } from "@yourbot/db";
import { enqueueIngest } from "@yourbot/jobs";
import { getStorage, isTenantKey, tenantPrefix } from "@yourbot/storage";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Audience, MAX_DOCUMENT_BYTES, toDocumentDto } from "@/server/documents";
import { AppError, toErrorResponse } from "@/server/errors";
import { requireTenantApi } from "@/server/session";

/** GET /api/dashboard/documents — the tenant's documents, newest first. */
export async function GET() {
  try {
    const { tenant } = await requireTenantApi();
    return Response.json({ documents: (await listDocuments(tenant.id)).map(toDocumentDto) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

const Body = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("file"),
    storageKey: z.string().max(500),
    title: z.string().trim().min(1).max(200),
    audience: Audience.default("public"),
  }),
  z.object({
    type: z.literal("faq"),
    title: z.string().trim().min(1).max(200),
    audience: Audience.default("public"),
    items: z
      .array(z.object({ q: z.string().trim().min(1).max(500), a: z.string().trim().min(1).max(5000) }))
      .min(1, "Add at least one question.")
      .max(500),
  }),
]);

/** POST /api/dashboard/documents — register an uploaded file or an FAQ list, then queue it. */
export async function POST(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    const body = Body.parse(await req.json());
    const storage = getStorage();
    let storageKey: string;

    if (body.type === "file") {
      if (!isTenantKey(tenant.id, body.storageKey)) throw new AppError("invalid_request", "Unknown upload.");
      const info = await storage.head(body.storageKey);
      if (!info) throw new AppError("invalid_request", "The upload did not finish. Try again.");
      if (info.size > MAX_DOCUMENT_BYTES) {
        await storage.delete(body.storageKey);
        throw new AppError("file_too_large", "Files must be 20 MB or smaller.");
      }
      storageKey = body.storageKey;
    } else {
      storageKey = `${tenantPrefix(tenant.id)}faqs/${randomUUID()}.json`;
      await storage.put(storageKey, JSON.stringify(body.items), "application/json");
    }

    const doc = await createDocument(tenant.id, {
      title: body.title,
      sourceType: body.type,
      storageKey,
      audience: body.audience,
    });
    try {
      await enqueueIngest({ tenantId: tenant.id, documentId: doc.id });
    } catch (err) {
      // Never leave a "queued" document that no job will ever pick up.
      await deleteDocument(tenant.id, doc.id);
      throw err;
    }
    return Response.json({ document: toDocumentDto(doc) }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
