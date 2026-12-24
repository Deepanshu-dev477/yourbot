import { saveFeedback } from "@yourbot/db";
import { z } from "zod";
import { AppError, toErrorResponse } from "@/server/errors";
import { authenticatePublicRequest, preflight, readJson } from "@/server/public-request";
import { clientIp, enforceLimits } from "@/server/rate-limit";
import { getRateStore } from "@/server/redis-rate-store";

export const runtime = "nodejs";

const Body = z.object({
  messageId: z.uuid(),
  rating: z.union([z.literal(1), z.literal(-1)]),
  comment: z.string().max(1000).optional(),
});

/** POST /api/v1/feedback — thumbs up/down on an answer → 204 (docs/API.md §2). */
export async function POST(req: Request) {
  let cors: Record<string, string> = {};
  try {
    const ctx = await authenticatePublicRequest(req, (h) => (cors = h));
    await enforceLimits(getRateStore(), [{ key: `fb:${clientIp(req)}`, max: 30, windowMs: 60_000 }]);
    const body = Body.parse(await readJson(req));
    if (!(await saveFeedback(ctx.tenantId, body))) throw new AppError("not_found", "Message not found.");
    return new Response(null, { status: 204, headers: cors });
  } catch (err) {
    return toErrorResponse(err, cors);
  }
}

export const OPTIONS = preflight;
