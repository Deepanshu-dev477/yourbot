import { createDocument, deleteDocument } from "@yourbot/db";
import { enqueueIngest } from "@yourbot/jobs";
import { z } from "zod";
import { Audience, CrawlUrl, toDocumentDto } from "@/server/documents";
import { toErrorResponse } from "@/server/errors";
import { requireTenantApi } from "@/server/session";

const Body = z.object({
  url: CrawlUrl,
  title: z.string().trim().max(200).optional(),
  audience: Audience.default("public"),
});

/** POST /api/dashboard/crawl — crawl a website (same site, depth 2, ≤ 200 pages). */
export async function POST(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    const body = Body.parse(await req.json());
    const url = new URL(body.url);
    const doc = await createDocument(tenant.id, {
      title: body.title || url.hostname + (url.pathname === "/" ? "" : url.pathname),
      sourceType: "url",
      sourceUrl: url.toString(),
      audience: body.audience,
    });
    try {
      await enqueueIngest({ tenantId: tenant.id, documentId: doc.id });
    } catch (err) {
      await deleteDocument(tenant.id, doc.id);
      throw err;
    }
    return Response.json({ document: toDocumentDto(doc) }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
