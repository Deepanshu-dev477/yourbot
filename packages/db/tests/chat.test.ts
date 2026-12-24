import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createConversation,
  createDocument,
  createTenantWithOwner,
  getConversation,
  listConversationMessages,
  listRecentMessages,
  saveFeedback,
  questionsThisMonth,
  saveTurn,
  searchChunks,
  withTenant,
} from "../src";
import { chunks, tenants } from "../src/schema";

const hasDb = !!process.env.DATABASE_URL;
const rand = () => randomBytes(4).toString("hex");

/** One-hot-ish unit vectors: distance 0 to itself, 1 to the others. */
const axis = (i: number) => Array.from({ length: 1024 }, (_, j) => (j === i ? 1 : 0));

describe.skipIf(!hasDb)("chat repository", () => {
  let a: string;
  let b: string;

  async function seed(label: string, rows: { content: string; audience: "public" | "admin"; axis: number }[]) {
    const t = await createTenantWithOwner({ name: label, slug: `${label}-${rand()}`, ownerEmail: `${label}-${rand()}@t.local` });
    const doc = await createDocument(t.id, { title: `${label} handbook`, sourceType: "faq" });
    await withTenant(t.id, (tx) =>
      tx.insert(chunks).values(
        rows.map((r) => ({
          tenantId: t.id,
          documentId: doc.id,
          audience: r.audience,
          headingPath: "Fees",
          content: r.content,
          tokenCount: 10,
          embedding: axis(r.axis),
        })),
      ),
    );
    return t.id;
  }

  beforeAll(async () => {
    a = await seed("chat-a", [
      { content: "The B.Sc fee is 45000 per year.", audience: "public", axis: 1 },
      { content: "Hostel warden phone is internal only.", audience: "admin", axis: 2 },
      { content: "Library opens at 9 am.", audience: "public", axis: 3 },
    ]);
    b = await seed("chat-b", [{ content: "The B.Sc fee is 99999 at tenant B.", audience: "public", axis: 1 }]);
  });

  afterAll(async () => {
    for (const id of [a, b]) if (id) await withTenant(id, (tx) => tx.delete(tenants).where(sql`id = ${id}`));
  });

  it("finds the nearest chunk with its distance, document title and heading", async () => {
    const hits = await searchChunks(a, { embedding: axis(1), query: "fee", audiences: ["public"] });
    expect(hits[0]).toMatchObject({ content: "The B.Sc fee is 45000 per year.", documentTitle: "chat-a handbook", headingPath: "Fees" });
    expect(hits[0]!.distance).toBeCloseTo(0, 5);
  });

  it("never returns another tenant's chunks", async () => {
    const hits = await searchChunks(a, { embedding: axis(1), query: "fee", audiences: ["public", "admin"] });
    expect(hits.some((h) => h.content.includes("99999"))).toBe(false);
  });

  it("filters audiences in SQL", async () => {
    const pub = await searchChunks(a, { embedding: axis(2), query: "warden", audiences: ["public"] });
    expect(pub.some((h) => h.content.includes("warden"))).toBe(false);
    const admin = await searchChunks(a, { embedding: axis(2), query: "warden", audiences: ["public", "admin"] });
    expect(admin[0]!.content).toContain("warden");
  });

  it("a student (public + student) never gets admin chunks", async () => {
    const hits = await searchChunks(a, { embedding: axis(2), query: "warden internal", audiences: ["public", "student"], limit: 20 });
    expect(hits.some((h) => h.content.includes("warden"))).toBe(false);
  });

  it("returns nothing for an empty or unknown audience list", async () => {
    expect(await searchChunks(a, { embedding: axis(1), query: "fee", audiences: [] })).toEqual([]);
  });

  it("keyword-only matches are fused in with a null distance", async () => {
    const hits = await searchChunks(a, { embedding: axis(500), query: "library", audiences: ["public"], limit: 6 });
    const lib = hits.find((h) => h.content.startsWith("Library"));
    expect(lib).toBeDefined();
    expect(hits[0]!.content.startsWith("Library")).toBe(true);
  });

  it("saves turns, keeps history in order and counts usage", async () => {
    const before = await questionsThisMonth(a);
    const conv = await createConversation(a, { surface: "web" });
    const id1 = await saveTurn(a, {
      conversationId: conv.id,
      question: "fees?",
      answer: "45000 [1]",
      sources: [],
      answered: true,
      inputTokens: 100,
      outputTokens: 10,
      latencyMs: 5,
    });
    await saveTurn(a, {
      conversationId: conv.id,
      question: "and hostel?",
      answer: "I don't know",
      sources: [],
      answered: false,
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: 5,
    });
    expect(id1).toMatch(/[0-9a-f-]{36}/);
    expect((await listRecentMessages(a, conv.id, 6)).map((m) => m.content)).toEqual([
      "fees?",
      "45000 [1]",
      "and hostel?",
      "I don't know",
    ]);
    expect((await listRecentMessages(a, conv.id, 2)).map((m) => m.sender)).toEqual(["user", "assistant"]);
    expect(await questionsThisMonth(a)).toBe(before + 2);
  });

  it("conversations and messages are invisible to another tenant", async () => {
    const conv = await createConversation(a, { surface: "web" });
    expect(await getConversation(b, conv.id)).toBeNull();
    expect(await listConversationMessages(b, conv.id)).toEqual([]);
    await expect(
      saveTurn(b, {
        conversationId: conv.id,
        question: "x",
        answer: "y",
        sources: [],
        answered: true,
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: 0,
      }),
    ).rejects.toThrow();
  });

  it("feedback: only on this tenant's answers, one rating per message", async () => {
    const conv = await createConversation(a, { surface: "web" });
    const answerId = await saveTurn(a, { conversationId: conv.id, question: "q", answer: "a [1]", sources: [], answered: true, inputTokens: 0, outputTokens: 0, latencyMs: 1 });
    expect(await saveFeedback(a, { messageId: answerId, rating: 1 })).toBe(true);
    expect(await saveFeedback(a, { messageId: answerId, rating: -1, comment: "wrong fee" })).toBe(true);
    expect(await saveFeedback(b, { messageId: answerId, rating: 1 })).toBe(false);
    const [userMsg] = await listConversationMessages(a, conv.id);
    expect(await saveFeedback(a, { messageId: userMsg!.id, rating: 1 })).toBe(false);
    const rows = await withTenant(a, (tx) => tx.execute<{ rating: number; comment: string }>(sql`select rating, comment from feedback where message_id = ${answerId}`));
    expect([...rows]).toEqual([{ rating: -1, comment: "wrong fee" }]);
  });
});
