import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createConversation,
  createTenantWithOwner,
  getAnalytics,
  getTranscript,
  getUsageSummary,
  listConversations,
  listUnansweredQuestions,
  saveFeedback,
  saveTurn,
  withTenant,
} from "../src";
import { tenants } from "../src/schema";

const hasDb = !!process.env.DATABASE_URL;
const rand = () => randomBytes(4).toString("hex");

describe.skipIf(!hasDb)("insights repository", () => {
  let a: string;
  let b: string;
  let firstAnswer: string;
  const range = () => ({ from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 60_000) });

  const turn = (tenantId: string, conversationId: string, question: string, answered: boolean) =>
    saveTurn(tenantId, {
      conversationId,
      question,
      answer: answered ? "Yes [1]" : "I don't know that yet.",
      sources: [],
      answered,
      inputTokens: 100,
      outputTokens: 10,
      latencyMs: 5,
    });

  beforeAll(async () => {
    a = (await createTenantWithOwner({ name: "ins-a", slug: `ins-a-${rand()}`, ownerEmail: `ins-a-${rand()}@t.local` })).id;
    b = (await createTenantWithOwner({ name: "ins-b", slug: `ins-b-${rand()}`, ownerEmail: `ins-b-${rand()}@t.local` })).id;

    const c1 = await createConversation(a, { surface: "web", role: "public", endUserId: null });
    firstAnswer = await turn(a, c1.id, "What are the fees?", true);
    await turn(a, c1.id, "Is there a girls hostel?", false);
    const c2 = await createConversation(a, { surface: "admin", role: "student", endUserId: "s-1" });
    await turn(a, c2.id, "what are  the FEES", true);
    await turn(a, c2.id, "Is there a girls  hostel", false);
    const c3 = await createConversation(a, { surface: "web", role: "public", endUserId: null });
    await turn(a, c3.id, "Bus timings?", false);
    await saveFeedback(a, { messageId: firstAnswer, rating: 1 });

    const other = await createConversation(b, { surface: "web", role: "public", endUserId: null });
    await turn(b, other.id, "Secret of tenant B?", false);
  });

  afterAll(async () => {
    for (const id of [a, b]) if (id) await withTenant(id, (tx) => tx.delete(tenants).where(sql`id = ${id}`));
  });

  it("lists conversations newest first with their first question and counts", async () => {
    const { rows } = await listConversations(a);
    expect(rows.map((r) => r.firstQuestion)).toEqual(["Bus timings?", "what are  the FEES", "What are the fees?"]);
    expect(rows[2]).toMatchObject({ messageCount: 4, unanswered: 1, thumbsUp: 1, thumbsDown: 0 });
  });

  it("filters by search text, role, unanswered and rating", async () => {
    expect((await listConversations(a, { q: "BUS" })).rows).toHaveLength(1);
    expect((await listConversations(a, { q: "%" })).rows).toHaveLength(0);
    expect((await listConversations(a, { role: "student" })).rows.map((r) => r.endUserId)).toEqual(["s-1"]);
    expect((await listConversations(a, { unanswered: true })).rows).toHaveLength(3);
    expect((await listConversations(a, { rating: "up" })).rows).toHaveLength(1);
    expect((await listConversations(a, { rating: "down" })).rows).toHaveLength(0);
  });

  it("pages with a cursor without skipping or repeating rows", async () => {
    const p1 = await listConversations(a, { limit: 2 });
    expect(p1.rows).toHaveLength(2);
    const p2 = await listConversations(a, { limit: 2, before: p1.nextCursor! });
    expect(p2.rows).toHaveLength(1);
    expect(p2.nextCursor).toBeNull();
    expect(new Set([...p1.rows, ...p2.rows].map((r) => r.id)).size).toBe(3);
  });

  it("shows a transcript with ratings, and never another tenant's", async () => {
    const [conv] = (await listConversations(a, { rating: "up" })).rows;
    const t = await getTranscript(a, conv!.id);
    expect(t?.messages.map((m) => m.sender)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(t?.messages[1]?.rating).toBe(1);
    expect(await getTranscript(b, conv!.id)).toBeNull();
  });

  it("groups unanswered questions by wording, most asked first", async () => {
    const list = await listUnansweredQuestions(a, range());
    expect(list.map((q) => q.count)).toEqual([2, 1]);
    expect(list[0]!.question.toLowerCase()).toContain("girls");
    expect(list[1]!.question).toBe("Bus timings?");
    expect(list.some((q) => q.question.includes("tenant B"))).toBe(false);
  });

  it("computes daily counts, answer rate and top questions", async () => {
    const r = await getAnalytics(a, range());
    expect(r.totals).toMatchObject({ conversations: 3, questions: 5, answered: 2, unanswered: 3, thumbsUp: 1, thumbsDown: 0 });
    expect(r.totals.answerRate).toBeCloseTo(0.4);
    expect(r.daily.reduce((n, d) => n + d.questions, 0)).toBe(5);
    expect(r.daily.length).toBeGreaterThanOrEqual(2);
    expect(r.topQuestions[0]?.count).toBe(2);
  });

  it("usage matches the message log", async () => {
    const usage = await getUsageSummary(a);
    const logged = await withTenant(a, (tx) =>
      tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM messages WHERE tenant_id = ${a} AND sender = 'user'
        AND created_at >= date_trunc('month', now())`),
    );
    expect(usage.questions).toBe(Number([...logged][0]!.n));
    expect(usage).toMatchObject({ questions: 5, quota: 5000, tokensIn: 500, tokensOut: 50 });
    expect(usage.resetsOn).toMatch(/^\d{4}-\d{2}-01$/);
  });
});
