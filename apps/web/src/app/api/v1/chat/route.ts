import { ChatBody, prepareChat, streamChat } from "@/server/chat/service";
import { toErrorResponse } from "@/server/errors";
import { authenticatePublicRequest, preflight, readJson } from "@/server/public-request";
import { CHAT_LIMITS, clientIp, enforceLimits } from "@/server/rate-limit";
import { getRateStore } from "@/server/redis-rate-store";
import { sseResponse } from "@/server/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/v1/chat — ask a question, answer streamed as SSE (docs/API.md §2). */
export async function POST(req: Request) {
  let cors: Record<string, string> = {};
  try {
    const ctx = await authenticatePublicRequest(req, (h) => (cors = h));
    await enforceLimits(getRateStore(), [
      { key: `key:${ctx.keyId}`, ...CHAT_LIMITS.perKey },
      { key: `ip:${clientIp(req)}`, ...CHAT_LIMITS.perIp },
    ]);
    const body = ChatBody.parse(await readJson(req));
    // Role and identity come only from the verified token; otherwise a public visitor.
    const role = ctx.user?.role ?? "public";
    const prepared = await prepareChat(ctx.tenantId, body, role, ctx.user?.sub ?? null);
    return sseResponse((emit, signal) => streamChat(ctx.tenantId, prepared, body.message, role, emit, signal), cors, req.signal);
  } catch (err) {
    return toErrorResponse(err, cors);
  }
}

export const OPTIONS = preflight;
