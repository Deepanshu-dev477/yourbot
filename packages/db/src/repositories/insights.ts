import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { withTenant, type Db } from "../client";
import { AUDIENCES, conversations, feedback, messages, tenants, usageDaily, type Audience } from "../schema";
import type { Surface } from "./chat";

/*
 * Read-only queries behind the dashboard's Conversations and Analytics pages.
 * Every query runs inside withTenant (RLS) and also filters tenant_id explicitly.
 */

/** Escapes LIKE wildcards so a search for "50%" matches literally. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Same question typed differently ("B.Sc fees?", " bsc  fees") counts once: no punctuation, case or extra spaces. */
const normalised = (col: SQL) =>
  sql`lower(btrim(regexp_replace(regexp_replace(${col}, '[[:punct:]]+', '', 'g'), '[[:space:]]+', ' ', 'g')))`;

export interface ConversationFilters {
  q?: string;
  role?: Audience;
  surface?: Surface;
  /** Only conversations with at least one answer the bot couldn't give. */
  unanswered?: boolean;
  rating?: "up" | "down";
  from?: Date;
  to?: Date;
  /** Cursor: created_at of the last row of the previous page (ISO string). */
  before?: string;
  limit?: number;
}

export interface ConversationRow {
  id: string;
  role: Audience;
  surface: Surface;
  endUserId: string | null;
  createdAt: Date;
  firstQuestion: string | null;
  messageCount: number;
  unanswered: number;
  thumbsUp: number;
  thumbsDown: number;
}

export async function listConversations(
  tenantId: string,
  filters: ConversationFilters = {},
  db?: Db,
): Promise<{ rows: ConversationRow[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(filters.limit ?? 25, 1), 100);
  const where: SQL[] = [sql`c.tenant_id = ${tenantId}`];
  if (filters.role && (AUDIENCES as readonly string[]).includes(filters.role)) where.push(sql`c.role = ${filters.role}`);
  if (filters.surface) where.push(sql`c.surface = ${filters.surface}`);
  if (filters.from) where.push(sql`c.created_at >= ${filters.from.toISOString()}`);
  if (filters.to) where.push(sql`c.created_at < ${filters.to.toISOString()}`);
  if (filters.before) where.push(sql`c.created_at < ${filters.before}`);
  const q = filters.q?.trim();
  if (q) {
    where.push(sql`EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.content ILIKE ${likePattern(q.slice(0, 200))})`);
  }
  if (filters.unanswered) {
    where.push(sql`EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.sender = 'assistant' AND m.answered = false)`);
  }
  if (filters.rating) {
    where.push(sql`EXISTS (SELECT 1 FROM feedback f JOIN messages m ON m.id = f.message_id
      WHERE m.conversation_id = c.id AND f.rating = ${filters.rating === "up" ? 1 : -1})`);
  }

  return withTenant(
    tenantId,
    async (tx) => {
      const rows = await tx.execute<{
        id: string;
        role: Audience;
        surface: Surface;
        end_user_id: string | null;
        created_at: string;
        cursor: string;
        first_question: string | null;
        message_count: number;
        unanswered: number;
        up: number;
        down: number;
      }>(sql`
        SELECT c.id, c.role, c.surface, c.end_user_id, c.created_at, c.created_at::text AS cursor,
          (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.sender = 'user'
             ORDER BY m.created_at LIMIT 1) AS first_question,
          (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id)::int AS message_count,
          (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id
             AND m.sender = 'assistant' AND m.answered = false)::int AS unanswered,
          (SELECT count(*) FROM feedback f JOIN messages m ON m.id = f.message_id
             WHERE m.conversation_id = c.id AND f.rating = 1)::int AS up,
          (SELECT count(*) FROM feedback f JOIN messages m ON m.id = f.message_id
             WHERE m.conversation_id = c.id AND f.rating = -1)::int AS down
        FROM conversations c
        WHERE ${sql.join(where, sql` AND `)}
        ORDER BY c.created_at DESC
        LIMIT ${limit + 1}
      `);
      const list = [...rows];
      const more = list.length > limit;
      const page = list.slice(0, limit).map((r) => ({
        id: r.id,
        role: r.role,
        surface: r.surface,
        endUserId: r.end_user_id,
        createdAt: new Date(r.created_at),
        firstQuestion: r.first_question,
        messageCount: Number(r.message_count),
        unanswered: Number(r.unanswered),
        thumbsUp: Number(r.up),
        thumbsDown: Number(r.down),
      }));
      // Raw timestamp text keeps microseconds, so the cursor never skips or repeats a row.
      return { rows: page, nextCursor: more ? list[limit - 1]!.cursor : null };
    },
    db,
  );
}

export async function getTranscript(tenantId: string, conversationId: string, db?: Db) {
  return withTenant(
    tenantId,
    async (tx) => {
      const [conversation] = await tx
        .select()
        .from(conversations)
        .where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, conversationId)));
      if (!conversation) return null;
      const rows = await tx
        .select({
          id: messages.id,
          sender: messages.sender,
          content: messages.content,
          sources: messages.sources,
          answered: messages.answered,
          latencyMs: messages.latencyMs,
          createdAt: messages.createdAt,
          rating: feedback.rating,
          comment: feedback.comment,
        })
        .from(messages)
        .leftJoin(feedback, eq(feedback.messageId, messages.id))
        .where(and(eq(messages.tenantId, tenantId), eq(messages.conversationId, conversationId)))
        .orderBy(asc(messages.createdAt));
      return { conversation, messages: rows };
    },
    db,
  );
}

export interface AnalyticsRange {
  from: Date;
  to: Date;
}

export interface Analytics {
  daily: { day: string; questions: number; answered: number; unanswered: number }[];
  totals: {
    conversations: number;
    questions: number;
    answered: number;
    unanswered: number;
    /** answered / (answered + unanswered); null when there were no answers. */
    answerRate: number | null;
    thumbsUp: number;
    thumbsDown: number;
  };
  topQuestions: { question: string; count: number }[];
}

/** Dashboard analytics for [from, to). Days are UTC. */
export async function getAnalytics(tenantId: string, range: AnalyticsRange, db?: Db): Promise<Analytics> {
  const from = range.from.toISOString();
  const to = range.to.toISOString();
  return withTenant(
    tenantId,
    async (tx) => {
      const daily = await tx.execute<{ day: string; questions: number; answered: number; unanswered: number }>(sql`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
          count(m.id) FILTER (WHERE m.sender = 'user')::int AS questions,
          count(m.id) FILTER (WHERE m.sender = 'assistant' AND m.answered = true)::int AS answered,
          count(m.id) FILTER (WHERE m.sender = 'assistant' AND m.answered = false)::int AS unanswered
        FROM generate_series(
          date_trunc('day', ${from}::timestamptz AT TIME ZONE 'UTC'),
          date_trunc('day', (${to}::timestamptz - interval '1 microsecond') AT TIME ZONE 'UTC'),
          interval '1 day') AS d(day)
        LEFT JOIN messages m ON m.tenant_id = ${tenantId}
          AND m.created_at >= ${from}::timestamptz AND m.created_at < ${to}::timestamptz
          AND date_trunc('day', m.created_at AT TIME ZONE 'UTC') = d.day
        GROUP BY d.day ORDER BY d.day
      `);
      const [totals] = await tx.execute<{
        conversations: number;
        thumbs_up: number;
        thumbs_down: number;
      }>(sql`
        SELECT
          (SELECT count(*) FROM conversations c WHERE c.tenant_id = ${tenantId}
             AND c.created_at >= ${from}::timestamptz AND c.created_at < ${to}::timestamptz)::int AS conversations,
          (SELECT count(*) FROM feedback f JOIN messages m ON m.id = f.message_id WHERE f.tenant_id = ${tenantId}
             AND f.rating = 1 AND m.created_at >= ${from}::timestamptz AND m.created_at < ${to}::timestamptz)::int AS thumbs_up,
          (SELECT count(*) FROM feedback f JOIN messages m ON m.id = f.message_id WHERE f.tenant_id = ${tenantId}
             AND f.rating = -1 AND m.created_at >= ${from}::timestamptz AND m.created_at < ${to}::timestamptz)::int AS thumbs_down
      `);
      const top = await tx.execute<{ question: string; count: number }>(sql`
        SELECT min(m.content) AS question, count(*)::int AS count
        FROM messages m
        WHERE m.tenant_id = ${tenantId} AND m.sender = 'user'
          AND m.created_at >= ${from}::timestamptz AND m.created_at < ${to}::timestamptz
        GROUP BY ${normalised(sql`m.content`)}
        ORDER BY count DESC, max(m.created_at) DESC
        LIMIT 10
      `);

      const days = [...daily].map((d) => ({
        day: d.day,
        questions: Number(d.questions),
        answered: Number(d.answered),
        unanswered: Number(d.unanswered),
      }));
      const sum = (k: "questions" | "answered" | "unanswered") => days.reduce((n, d) => n + d[k], 0);
      const answered = sum("answered");
      const unanswered = sum("unanswered");
      return {
        daily: days,
        totals: {
          conversations: Number(totals?.conversations ?? 0),
          questions: sum("questions"),
          answered,
          unanswered,
          answerRate: answered + unanswered ? answered / (answered + unanswered) : null,
          thumbsUp: Number(totals?.thumbs_up ?? 0),
          thumbsDown: Number(totals?.thumbs_down ?? 0),
        },
        topQuestions: [...top].map((r) => ({ question: r.question, count: Number(r.count) })),
      };
    },
    db,
  );
}

export interface UnansweredQuestion {
  question: string;
  count: number;
  lastAsked: Date;
  conversationId: string;
}

/**
 * Questions the bot couldn't answer from the knowledge base, grouped by wording, most asked
 * first. This is the list a client works through to add missing content (exported as CSV).
 */
export async function listUnansweredQuestions(
  tenantId: string,
  range: AnalyticsRange,
  limit = 50,
  db?: Db,
): Promise<UnansweredQuestion[]> {
  const cap = Math.min(Math.max(limit, 1), 5000);
  return withTenant(
    tenantId,
    async (tx) => {
      const rows = await tx.execute<{ question: string; count: number; last_asked: string; conversation_id: string }>(sql`
        WITH asked AS (
          SELECT q.content, a.created_at, a.conversation_id
          FROM messages a
          CROSS JOIN LATERAL (
            SELECT u.content FROM messages u
            WHERE u.conversation_id = a.conversation_id AND u.sender = 'user' AND u.created_at <= a.created_at
            ORDER BY u.created_at DESC LIMIT 1
          ) q
          WHERE a.tenant_id = ${tenantId} AND a.sender = 'assistant' AND a.answered = false
            AND a.created_at >= ${range.from.toISOString()}::timestamptz AND a.created_at < ${range.to.toISOString()}::timestamptz
        )
        SELECT min(content) AS question, count(*)::int AS count, max(created_at) AS last_asked,
          (array_agg(conversation_id ORDER BY created_at DESC))[1] AS conversation_id
        FROM asked
        GROUP BY ${normalised(sql`content`)}
        ORDER BY count DESC, last_asked DESC
        LIMIT ${cap}
      `);
      return [...rows].map((r) => ({
        question: r.question,
        count: Number(r.count),
        lastAsked: new Date(r.last_asked),
        conversationId: r.conversation_id,
      }));
    },
    db,
  );
}

export interface UsageSummary {
  /** Questions counted this calendar month (the number the quota is checked against). */
  questions: number;
  quota: number;
  tokensIn: number;
  tokensOut: number;
  /** First day of the next month (ISO date): when the count resets. */
  resetsOn: string;
}

export async function getUsageSummary(tenantId: string, db?: Db): Promise<UsageSummary> {
  return withTenant(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select({ quota: tenants.monthlyQuota }).from(tenants).where(eq(tenants.id, tenantId));
      const [row] = await tx
        .select({
          questions: sql<number>`COALESCE(SUM(${usageDaily.questions}), 0)::int`,
          tokensIn: sql<number>`COALESCE(SUM(${usageDaily.tokensIn}), 0)::bigint`,
          tokensOut: sql<number>`COALESCE(SUM(${usageDaily.tokensOut}), 0)::bigint`,
          resetsOn: sql<string>`to_char(date_trunc('month', CURRENT_DATE) + interval '1 month', 'YYYY-MM-DD')`,
        })
        .from(usageDaily)
        .where(and(eq(usageDaily.tenantId, tenantId), sql`${usageDaily.day} >= date_trunc('month', CURRENT_DATE)::date`));
      return {
        questions: Number(row?.questions ?? 0),
        quota: tenant?.quota ?? 0,
        tokensIn: Number(row?.tokensIn ?? 0),
        tokensOut: Number(row?.tokensOut ?? 0),
        resetsOn: String(row?.resetsOn),
      };
    },
    db,
  );
}
