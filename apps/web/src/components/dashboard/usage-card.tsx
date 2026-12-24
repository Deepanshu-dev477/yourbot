import type { UsageSummary } from "@yourbot/db";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDay, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Questions this month against the plan's monthly limit. */
export function UsageCard({ usage, className }: { usage: UsageSummary; className?: string }) {
  const pct = usage.quota ? Math.min(100, (usage.questions / usage.quota) * 100) : 0;
  const near = pct >= 80;
  return (
    <Card className={className}>
      <CardTitle>Usage this month</CardTitle>
      <p className="mt-2 text-2xl font-bold tabular-nums">
        {formatNumber(usage.questions)}
        <span className="text-base font-normal text-muted-foreground"> / {formatNumber(usage.quota)} questions</span>
      </p>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-surface"
        role="progressbar"
        aria-label="Monthly questions used"
        aria-valuemin={0}
        aria-valuemax={usage.quota}
        aria-valuenow={usage.questions}
      >
        <div className={cn("h-full rounded-full", near ? "bg-destructive" : "bg-brand")} style={{ width: `${pct}%` }} />
      </div>
      <CardDescription className="mt-2">
        {near
          ? usage.questions >= usage.quota
            ? "Limit reached: the assistant pauses until the count resets. "
            : "Close to the limit. "
          : ""}
        Resets on {formatDay(usage.resetsOn)}.
      </CardDescription>
    </Card>
  );
}
