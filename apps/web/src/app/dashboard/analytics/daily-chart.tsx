"use client";

import { useState } from "react";
import { formatDay, formatNumber } from "@/lib/format";

export interface DailyPoint {
  day: string;
  questions: number;
  answered: number;
  unanswered: number;
}

/**
 * Questions per day: one series, so no legend. Thin bars with 4 px rounded tops and a 2 px
 * gap, a recessive baseline, a tooltip on hover or focus (each column is the hit target,
 * not just the bar) and a table for screen readers.
 */
export function DailyChart({ data }: { data: DailyPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.questions));
  const top = niceCeil(max);
  const point = active === null ? null : data[active];
  const labelEvery = Math.ceil(data.length / 6);

  return (
    <figure className="m-0">
      <div className="relative">
        <div className="flex items-start justify-between text-xs text-muted-foreground">
          <span>{formatNumber(top)}</span>
        </div>
        <div
          className="relative flex h-44 items-end gap-0.5 border-b border-border"
          role="group"
          aria-label={`Questions per day, ${data.length} days, highest ${formatNumber(max)}`}
          onMouseLeave={() => setActive(null)}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" aria-hidden />
          {data.map((d, i) => (
            <div
              key={d.day}
              tabIndex={0}
              role="img"
              aria-label={`${formatDay(d.day)}: ${d.questions} questions`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="group flex h-full min-w-0 flex-1 items-end outline-none focus-visible:bg-surface"
            >
              <div
                className="w-full rounded-t-[4px] bg-brand transition-opacity group-hover:opacity-80"
                style={{ height: d.questions ? `max(2px, ${(d.questions / top) * 100}%)` : 0 }}
              />
            </div>
          ))}
          {point && (
            <div
              role="status"
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-yb-sm border bg-background px-2.5 py-1.5 text-xs shadow-sm"
              style={{ left: `clamp(70px, ${((active! + 0.5) / data.length) * 100}%, calc(100% - 70px))` }}
            >
              <p className="font-medium">{formatDay(point.day)}</p>
              <p>{formatNumber(point.questions)} questions</p>
              <p className="text-muted-foreground">
                {formatNumber(point.answered)} answered · {formatNumber(point.unanswered)} not
              </p>
            </div>
          )}
        </div>
        <div className="mt-1 flex text-[11px] text-muted-foreground" aria-hidden>
          {data.map((d, i) => (
            <span key={d.day} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
              {i % labelEvery === 0 ? formatDay(d.day) : ""}
            </span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground">Show as table</summary>
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-left">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Day</th>
                <th className="py-1 text-right font-medium">Questions</th>
                <th className="py-1 text-right font-medium">Answered</th>
                <th className="py-1 text-right font-medium">Not answered</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {data.map((d) => (
                <tr key={d.day} className="border-t">
                  <td className="py-1">{formatDay(d.day)}</td>
                  <td className="py-1 text-right">{d.questions}</td>
                  <td className="py-1 text-right">{d.answered}</td>
                  <td className="py-1 text-right">{d.unanswered}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** 1, 2, 5 × 10ⁿ: a round number for the top gridline. */
function niceCeil(n: number) {
  const p = 10 ** Math.floor(Math.log10(n));
  return ([1, 2, 5, 10].find((m) => m * p >= n) ?? 10) * p;
}
