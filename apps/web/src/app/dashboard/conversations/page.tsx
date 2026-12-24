import { listConversations } from "@yourbot/db";
import { BarChart3, MessageCircleX, ThumbsDown, ThumbsUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatWhen } from "@/lib/format";
import { parseConversationFilters } from "@/server/insights";
import { requireTenant } from "@/server/session";

export const metadata: Metadata = { title: "Conversations" };

const SHOW = [
  { value: "", label: "All chats" },
  { value: "unanswered", label: "Couldn't answer" },
  { value: "up", label: "Rated helpful" },
  { value: "down", label: "Rated not helpful" },
];
const ROLES = [
  { value: "", label: "Any user" },
  { value: "public", label: "Public" },
  { value: "student", label: "Students" },
  { value: "admin", label: "Admins" },
];

const field = "h-11 rounded-yb-sm border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export default async function ConversationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant } = await requireTenant();
  const params = await searchParams;
  const f = parseConversationFilters(params);
  const { rows, nextCursor } = await listConversations(tenant.id, { ...f, limit: 25 });
  const filtered = !!(f.q || f.role || f.show);
  const older = new URLSearchParams(
    Object.entries({ q: f.q, role: f.role, show: f.show, before: nextCursor ?? undefined }).filter((e): e is [string, string] => !!e[1]),
  );

  return (
    <>
      <PageHeader
        title="Conversations"
        description="Every question your users asked, with answers and feedback."
        actions={
          <Link href="/dashboard/analytics" className={buttonVariants({ variant: "outline" })}>
            <BarChart3 aria-hidden />
            Analytics
          </Link>
        }
      />
      <form role="search" className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="sr-only" htmlFor="q">Search messages</label>
        <input id="q" name="q" type="search" defaultValue={f.q} placeholder="Search messages…" className={field} />
        <label className="sr-only" htmlFor="show">Show</label>
        <select id="show" name="show" defaultValue={f.show ?? ""} className={field}>
          {SHOW.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <label className="sr-only" htmlFor="role">User type</label>
        <select id="role" name="role" defaultValue={f.role ?? ""} className={field}>
          {ROLES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button type="submit" className={buttonVariants({ className: "h-11" })}>Filter</button>
      </form>

      {rows.length === 0 ? (
        filtered || f.before ? (
          <EmptyState
            title="No matching chats"
            body="Try other words or filters."
            action={<Link href="/dashboard/conversations" className={buttonVariants({ variant: "outline" })}>Clear filters</Link>}
          />
        ) : (
          <EmptyState title="No conversations yet" body="Once your widget is live, chats appear here. You can try it in the Playground." />
        )
      ) : (
        <ul className="divide-y rounded-yb border">
          {rows.map((c) => (
            <li key={c.id}>
              <Link
                href={`/dashboard/conversations/${c.id}`}
                className="flex min-h-11 flex-col gap-1.5 px-4 py-3 outline-none hover:bg-surface focus-visible:bg-surface"
              >
                <span className="line-clamp-2 font-medium">{c.firstQuestion ?? "(no messages)"}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <time dateTime={c.createdAt.toISOString()}>{formatWhen(c.createdAt)}</time>
                  <span>{c.messageCount} messages</span>
                  {c.role !== "public" && <Badge>{c.role}</Badge>}
                  {c.surface !== "web" && <Badge>{c.surface}</Badge>}
                  {c.unanswered > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <MessageCircleX className="size-3.5" aria-hidden />
                      {c.unanswered} unanswered
                    </span>
                  )}
                  {c.thumbsUp > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="size-3.5" aria-hidden />
                      <span className="sr-only">Helpful:</span>
                      {c.thumbsUp}
                    </span>
                  )}
                  {c.thumbsDown > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <ThumbsDown className="size-3.5" aria-hidden />
                      <span className="sr-only">Not helpful:</span>
                      {c.thumbsDown}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor && (
        <div className="mt-4 flex justify-center">
          <Link href={`/dashboard/conversations?${older}`} className={buttonVariants({ variant: "outline" })}>
            Older chats
          </Link>
        </div>
      )}
    </>
  );
}

