import { getAnalytics, getUsageSummary, listUnansweredQuestions } from "@yourbot/db";
import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { UsageCard } from "@/components/dashboard/usage-card";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatNumber, formatWhen } from "@/lib/format";
import { cn } from "@/lib/utils";
import { parseRange, RANGE_DAYS } from "@/server/insights";
import { requireTenant } from "@/server/session";
import { DailyChart } from "./daily-chart";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenant } = await requireTenant();
  const range = parseRange(await searchParams);
  const [stats, unanswered, usage] = await Promise.all([
    getAnalytics(tenant.id, range),
    listUnansweredQuestions(tenant.id, range, 20),
    getUsageSummary(tenant.id),
  ]);
  const t = stats.totals;
  const tiles = [
    { label: "Questions", value: formatNumber(t.questions) },
    { label: "Answer rate", value: t.answerRate === null ? "–" : `${Math.round(t.answerRate * 100)}%` },
    { label: "Conversations", value: formatNumber(t.conversations) },
    { label: "Helpful / not", value: `${formatNumber(t.thumbsUp)} / ${formatNumber(t.thumbsDown)}` },
  ];

  return (
    <>
      <PageHeader
        title="Analytics"
        description="What people ask and how well the assistant answers."
        actions={
          <nav aria-label="Date range" className="flex gap-1 rounded-yb-sm border p-1">
            {RANGE_DAYS.map((d) => (
              <Link
                key={d}
                href={`/dashboard/analytics?days=${d}`}
                aria-current={d === range.days ? "page" : undefined}
                className={cn(
                  "grid min-h-9 min-w-11 place-items-center rounded-[6px] px-3 text-sm",
                  d === range.days ? "bg-brand text-brand-fg" : "hover:bg-surface",
                )}
              >
                {d} days
              </Link>
            ))}
          </nav>
        }
      />

      <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((s) => (
          <div key={s.label} className="rounded-yb border p-4">
            <dt className="text-sm text-muted-foreground">{s.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle>Questions per day</CardTitle>
          <div className="mt-4">
            <DailyChart data={stats.daily} />
          </div>
        </Card>
        <UsageCard usage={usage} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>Couldn&apos;t answer</CardTitle>
              <CardDescription className="mt-1">Add this content to your knowledge base.</CardDescription>
            </div>
            {unanswered.length > 0 && (
              <a
                href={`/api/dashboard/analytics/unanswered?days=${range.days}`}
                download
                className={buttonVariants({ variant: "outline" })}
              >
                <Download aria-hidden />
                Export CSV
              </a>
            )}
          </div>
          {unanswered.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Nothing here: every question was answered.</p>
          ) : (
            <ol className="mt-3 divide-y">
              {unanswered.map((q) => (
                <li key={q.conversationId + q.question}>
                  <Link
                    href={`/dashboard/conversations/${q.conversationId}`}
                    className="flex min-h-11 items-start justify-between gap-3 py-2.5 hover:underline"
                  >
                    <span className="min-w-0 break-words">{q.question}</span>
                    <span className="shrink-0 text-right text-xs text-muted-foreground">
                      <span className="block font-medium text-foreground tabular-nums">×{q.count}</span>
                      {formatWhen(q.lastAsked)}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <CardTitle>Top questions</CardTitle>
          {stats.topQuestions.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No questions in this period.</p>
          ) : (
            <ol className="mt-3 divide-y">
              {stats.topQuestions.map((q) => (
                <li key={q.question} className="flex min-h-11 items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0 break-words">{q.question}</span>
                  <span className="shrink-0 text-sm font-medium tabular-nums">×{q.count}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
