import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { withTenant, type Db } from "../client";
import { AUDIENCES, conversations, feedback, messages, usageDaily, type Audience } from "../schema";

export type Surface = (typeof conversations.$inferSelect)["surface"];

export interface RetrievedChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  url: string | null;
  headingPath: string | null;
  content: string;
  /** Cosine distance to the query (null when the chunk only matched by keywords). */
  distance: number | null;
  score: number;
}

export interface SearchInput {
  embedding: number[];
  query: string;
  audiences: readonly Audience[];
  limit?: number;
}

/**
 * Hybrid retrieval (DATABASE.md §5): top 20 by vector, top 20 by full text, merged with
 * reciprocal rank fusion. Tenant and audience are filtered in SQL (and again by RLS).
 */
export async function searchChunks(tenantId: string, input: SearchInput, db?: Db): Promise<RetrievedChunk[]> {
  const audiences = input.audiences.filter((a) => (AUDIENCES as readonly string[]).includes(a));
  if (!audiences.length) return [];
  const vector = `[${input.embedding.join(",")}]`;
  const aud = audiences.join(",");
  const limit = input.limit ?? 6;

  return withTenant(
    tenantId,
    async (tx) => {
      const rows = await tx.execute<{
        id: string;
        document_id: string;
        title: string;
        url: string | null;
        heading_path: string | null;
        content: string;
        distance: number | null;
        score: number;
      }>(sql`
        WITH vec AS (
          SELECT id, embedding <=> ${vector}::vector AS distance,
                 ROW_NUMBER() OVER (ORDER BY embedding <=> ${vector}::vector) AS r
          FROM chunks
          WHERE tenant_id = ${tenantId} AND audience = ANY(string_to_array(${aud}, ','))
          ORDER BY embedding <=> ${vector}::vector
          LIMIT 20
        ), kw AS (
          SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank(tsv, q) DESC) AS r
          FROM chunks, plainto_tsquery('simple', ${input.query}) q
          WHERE tenant_id = ${tenantId} AND audience = ANY(string_to_array(${aud}, ',')) AND tsv @@ q
          ORDER BY ts_rank(tsv, q) DESC
          LIMIT 20
        ), fused AS (
          SELECT COALESCE(v.id, k.id) AS id, v.distance,
                 COALESCE(1.0 / (60 + v.r), 0) + COALESCE(1.0 / (60 + k.r), 0) AS score
          FROM vec v FULL JOIN kw k ON v.id = k.id
        )
        SELECT c.id, c.document_id, d.title, COALESCE(c.source_url, d.source_url) AS url,
               c.heading_path, c.content, f.distance::float8 AS distance, f.score::float8 AS score
        FROM fused f
        JOIN chunks c ON c.id = f.id
        JOIN documents d ON d.id = c.document_id AND d.tenant_id = ${tenantId}
        ORDER BY f.score DESC
        LIMIT ${limit}
      `);
      return [...rows].map((r) => ({
        id: r.id,
        documentId: r.document_id,
        documentTitle: r.title,
        url: r.url,
        headingPath: r.heading_path,
        content: r.content,
        distance: r.distance === null ? null : Number(r.distance),
        score: Number(r.score),
      }));
    },
    db,
  );
}

export async function createConversation(
  tenantId: string,
  input: { surface: Surface; role?: Audience; endUserId?: string | null },
  db?: Db,
) {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .insert(conversations)
          .values({ tenantId, surface: input.surface, role: input.role ?? "public", endUserId: input.endUserId ?? null })
          .returning()
      )[0]!,
    db,
  );
}

export async function getConversation(tenantId: string, conversationId: string, db?: Db) {
  return withTenant(
    tenantId,
    async (tx) =>
      (
        await tx
          .select()
          .from(conversations)
          .where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, conversationId)))
      )[0] ?? null,
    db,
  );
}

/** The last `limit` messages of a conversation, oldest first. */
export async function listRecentMessages(tenantId: string, conversationId: string, limit = 6, db?: Db) {
  const rows = await withTenant(
    tenantId,
    (tx) =>
      tx
        .select({ sender: messages.sender, content: messages.content, createdAt: messages.createdAt })
        .from(messages)
        .where(and(eq(messages.tenantId, tenantId), eq(messages.conversationId, conversationId)))
        .orderBy(desc(messages.createdAt))
        .limit(limit),
    db,
  );
  return rows.reverse();
}

export async function listConversationMessages(tenantId: string, conversationId: string, db?: Db) {
  return withTenant(
    tenantId,
    (tx) =>
      tx
        .select()
        .from(messages)
        .where(and(eq(messages.tenantId, tenantId), eq(messages.conversationId, conversationId)))
        .orderBy(asc(messages.createdAt)),
    db,
  );
}

export interface SourceRef {
  documentId: string;
  title: string;
  url: string | null;
  snippet: string;
}

export interface NewTurn {
  conversationId: string;
  /** Pre-generated id for the assistant message (sent to the client before the answer streams). */
  assistantMessageId?: string;
  question: string;
  answer: string;
  sources: SourceRef[];
  /** null: the visitor stopped the answer before it finished (metered, but neither answered nor not). */
  answered: boolean | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

/**
 * Saves a question/answer pair and adds it to today's usage, in one transaction.
 * Returns the assistant message id.
 */
export async function saveTurn(tenantId: string, turn: NewTurn, db?: Db): Promise<string> {
  return withTenant(
    tenantId,
    async (tx) => {
      // Foreign-key checks ignore RLS, so confirm (under RLS) that the conversation is ours.
      const [own] = await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, turn.conversationId)));
      if (!own) throw new Error("conversation not found for this tenant");
      const now = Date.now();
      await tx.insert(messages).values({
        tenantId,
        conversationId: turn.conversationId,
        sender: "user",
        content: turn.question,
        createdAt: new Date(now - 1),
      });
      const [assistant] = await tx
        .insert(messages)
        .values({
          ...(turn.assistantMessageId ? { id: turn.assistantMessageId } : {}),
          tenantId,
          conversationId: turn.conversationId,
          sender: "assistant",
          content: turn.answer,
          sources: turn.sources,
          answered: turn.answered,
          inputTokens: turn.inputTokens,
          outputTokens: turn.outputTokens,
          latencyMs: turn.latencyMs,
          createdAt: new Date(now),
        })
        .returning({ id: messages.id });
      await tx
        .insert(usageDaily)
        .values({ tenantId, day: sql`CURRENT_DATE`, questions: 1, tokensIn: turn.inputTokens, tokensOut: turn.outputTokens })
        .onConflictDoUpdate({
          target: [usageDaily.tenantId, usageDaily.day],
          set: {
            questions: sql`${usageDaily.questions} + 1`,
            tokensIn: sql`${usageDaily.tokensIn} + ${turn.inputTokens}`,
            tokensOut: sql`${usageDaily.tokensOut} + ${turn.outputTokens}`,
          },
        });
      return assistant!.id;
    },
    db,
  );
}

/** Questions asked so far in the current calendar month (UTC). */
export async function questionsThisMonth(tenantId: string, db?: Db): Promise<number> {
  return withTenant(
    tenantId,
    async (tx) => {
      const [row] = await tx
        .select({ n: sql<number>`COALESCE(SUM(${usageDaily.questions}), 0)::int` })
        .from(usageDaily)
        .where(and(eq(usageDaily.tenantId, tenantId), gte(usageDaily.day, sql`date_trunc('month', CURRENT_DATE)::date`)));
      return Number(row?.n ?? 0);
    },
    db,
  );
}

/**
 * Thumbs up (1) / down (-1) on an assistant message, one rating per message (last one wins).
 * Returns false when the message doesn't exist in this tenant or isn't an answer.
 */
export async function saveFeedback(
  tenantId: string,
  input: { messageId: string; rating: 1 | -1; comment?: string | null },
  db?: Db,
): Promise<boolean> {
  return withTenant(
    tenantId,
    async (tx) => {
      const [msg] = await tx
        .select({ sender: messages.sender })
        .from(messages)
        .where(and(eq(messages.tenantId, tenantId), eq(messages.id, input.messageId)));
      if (msg?.sender !== "assistant") return false;
      const comment = input.comment?.trim().slice(0, 1000) || null;
      await tx
        .insert(feedback)
        .values({ tenantId, messageId: input.messageId, rating: input.rating, comment })
        .onConflictDoUpdate({ target: feedback.messageId, set: { rating: input.rating, comment, createdAt: sql`now()` } });
      return true;
    },
    db,
  );
}

/** Today's token totals for one tenant (spend alerts). Today is the database's CURRENT_DATE, as in saveTurn. */
export async function tokensToday(tenantId: string, db?: Db): Promise<{ tokensIn: number; tokensOut: number }> {
  return withTenant(
    tenantId,
    async (tx) => {
      const [row] = await tx
        .select({ tokensIn: usageDaily.tokensIn, tokensOut: usageDaily.tokensOut })
        .from(usageDaily)
        .where(and(eq(usageDaily.tenantId, tenantId), sql`${usageDaily.day} = CURRENT_DATE`));
      return { tokensIn: Number(row?.tokensIn ?? 0), tokensOut: Number(row?.tokensOut ?? 0) };
    },
    db,
  );
}
