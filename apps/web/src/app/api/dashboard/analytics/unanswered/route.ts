import { listUnansweredQuestions } from "@yourbot/db";
import { toErrorResponse } from "@/server/errors";
import { parseRange, toCsv } from "@/server/insights";
import { requireTenantApi } from "@/server/session";

/** GET /api/dashboard/analytics/unanswered?days=7|30|90 — CSV of questions the bot couldn't answer. */
export async function GET(req: Request) {
  try {
    const { tenant } = await requireTenantApi();
    const range = parseRange(Object.fromEntries(new URL(req.url).searchParams));
    const rows = await listUnansweredQuestions(tenant.id, range, 5000);
    const csv = toCsv(
      ["question", "times_asked", "last_asked_utc", "conversation_id"],
      rows.map((r) => [r.question, r.count, r.lastAsked.toISOString(), r.conversationId]),
    );
    const day = new Date(range.to.getTime() - 1).toISOString().slice(0, 10);
    // Byte-order mark: Excel needs it to read UTF-8 (₹, Hindi) correctly.
    return new Response(`\uFEFF${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="unanswered-${range.days}d-${day}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
