import { AUDIENCES } from "@yourbot/db";
import { z } from "zod";

/** Dashboard query strings arrive as string | string[] | undefined; keep the first value. */
type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pick = (p: Params) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, first(v) || undefined]));

export const RANGE_DAYS = [7, 30, 90] as const;

const RangeParams = z.object({
  days: z.coerce
    .number()
    .refine((d): d is (typeof RANGE_DAYS)[number] => (RANGE_DAYS as readonly number[]).includes(d))
    .catch(30),
});

/** Last N whole UTC days, today included. */
export function parseRange(params: Params, now = new Date()) {
  const { days } = RangeParams.parse(pick(params));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const from = new Date(to.getTime() - days * 86_400_000);
  return { days, from, to };
}

const ConversationParams = z.object({
  q: z.string().trim().max(200).optional().catch(undefined),
  role: z.enum(AUDIENCES).optional().catch(undefined),
  show: z.enum(["unanswered", "up", "down"]).optional().catch(undefined),
  // Postgres timestamptz text, e.g. "2026-12-18 22:27:26.123456+00" (from listConversations).
  before: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}[ T][\d:.]+(Z|[+-]\d{2}(:?\d{2})?)$/)
    .optional()
    .catch(undefined),
});

export function parseConversationFilters(params: Params) {
  const p = ConversationParams.parse(pick(params));
  return {
    q: p.q || undefined,
    role: p.role,
    unanswered: p.show === "unanswered" || undefined,
    rating: p.show === "up" || p.show === "down" ? p.show : undefined,
    before: p.before,
    show: p.show,
  };
}

/**
 * One CSV cell. Quotes as RFC 4180 needs, and neutralises spreadsheet formulas
 * (a visitor's question starting with "=" must not run in the client's Excel).
 */
export function csvCell(value: string | number): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
