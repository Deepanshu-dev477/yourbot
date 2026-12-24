import { AUDIENCES } from "@yourbot/db";
import { z } from "zod";
import { ChatBody, prepareChat, streamChat } from "@/server/chat/service";
import { AppError, toErrorResponse } from "@/server/errors";
import { enforceLimits } from "@/server/rate-limit";
import { getRateStore } from "@/server/redis-rate-store";
import { requireTenantApi } from "@/server/session";
import { sseResponse } from "@/server/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PlaygroundBody = ChatBody.extend({ role: z.enum(AUDIENCES).default("public") });

/** POST /api/dashboard/playground — test chat as any role, no origin check (session auth). */
export async function POST(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    await enforceLimits(getRateStore(), [{ key: `pg:${tenant.id}`, max: 30, windowMs: 60_000 }]);
    const body = PlaygroundBody.parse(await req.json().catch(() => {
      throw new AppError("invalid_request", "Body must be JSON.");
    }));
    const prepared = await prepareChat(tenant.id, body, body.role);
    return sseResponse(
      (emit, signal) => streamChat(tenant.id, prepared, body.message, body.role, emit, signal),
      {},
      req.signal,
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
