"use client";

import type { ChatMessage, Source } from "@yourbot/chat-core";
import { memo, useEffect, useRef } from "react";
import { cn } from "../cn";
import { EN, type Strings } from "../strings";
import { DocIcon, ThumbDownIcon, ThumbUpIcon } from "./icon";
import { Markdown, safeHref } from "./markdown";

export interface MessageListProps {
  messages: ChatMessage[];
  onRetry?: (text: string) => void;
  /** Thumbs up/down; buttons are hidden when absent. */
  onRate?: (messageId: string, rating: 1 | -1) => void;
  strings?: Strings;
  children?: React.ReactNode;
}

/** Scrolls itself, never the page behind (overscroll-behavior: contain). Announces new text politely. */
export function MessageList({ messages, onRetry, onRate, strings = EN, children }: MessageListProps) {
  const end = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, last?.content, last?.status]);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4" aria-live="polite">
      {children}
      <ol className="space-y-4">
        {messages.map((m, i) => (
          <li key={m.id}>
            <MessageBubble
              message={m}
              strings={strings}
              onRate={onRate}
              onRetry={
                onRetry && m.status === "error" && messages[i - 1]?.role === "user"
                  ? () => onRetry(messages[i - 1]!.content)
                  : undefined
              }
            />
          </li>
        ))}
      </ol>
      <div ref={end} />
    </div>
  );
}

/** Memoised: streaming appends to the last message without re-rendering earlier ones. */
export const MessageBubble = memo(function MessageBubble({
  message: m,
  strings,
  onRetry,
  onRate,
}: {
  message: ChatMessage;
  strings: Strings;
  onRetry?: () => void;
  onRate?: (messageId: string, rating: 1 | -1) => void;
}) {
  const mine = m.role === "user";
  const waiting = !m.content && (m.status === "pending" || m.status === "streaming");
  return (
    <div className={cn("flex flex-col gap-1.5", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[88%] rounded-yb px-3.5 py-2.5 text-[15px] leading-relaxed",
          mine ? "rounded-br-yb-sm bg-brand whitespace-pre-wrap break-words text-brand-fg" : "rounded-bl-yb-sm bg-surface text-foreground",
        )}
      >
        {mine ? m.content : waiting ? <TypingIndicator label={strings.typing} /> : <Markdown text={m.content} />}
        {m.status === "stopped" && <span className="mt-1 block text-xs text-muted-foreground">{strings.stopped}</span>}
      </div>
      {m.status === "error" && (
        <p role="alert" className="flex max-w-[88%] flex-wrap items-center gap-2 text-sm text-destructive">
          {m.error?.message}
          {onRetry && (
            <button type="button" onClick={onRetry} className="min-h-11 font-medium underline underline-offset-2">
              {strings.retry}
            </button>
          )}
        </p>
      )}
      {!mine && m.status === "done" && m.sources.length > 0 && <SourceChips sources={m.sources} label={strings.sources} />}
      {!mine && m.status === "done" && onRate && <Rating message={m} onRate={onRate} strings={strings} />}
    </div>
  );
});

function Rating({
  message: m,
  onRate,
  strings,
}: {
  message: ChatMessage;
  onRate: (messageId: string, rating: 1 | -1) => void;
  strings: Strings;
}) {
  const btn = (rating: 1 | -1, label: string, Icon: typeof ThumbUpIcon) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={m.rating === rating}
      onClick={() => onRate(m.id, rating)}
      className={cn(
        "grid size-11 place-items-center rounded-yb-sm text-muted-foreground outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-brand/50",
        m.rating === rating && "text-brand",
      )}
    >
      <Icon className="size-[18px]" />
    </button>
  );
  return (
    <div className="-ml-2 -mt-1 flex">
      {btn(1, strings.helpful, ThumbUpIcon)}
      {btn(-1, strings.notHelpful, ThumbDownIcon)}
    </div>
  );
}

export function SourceChips({ sources, label }: { sources: Source[]; label: string }) {
  return (
    <ul aria-label={label} className="flex max-w-[88%] flex-wrap gap-1.5">
      {sources.map((s) => {
        const href = s.url ? safeHref(s.url) : null;
        const body = (
          <>
            <DocIcon className="size-3.5 shrink-0" />
            <span className="truncate">{s.title}</span>
          </>
        );
        const cls = "inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-background px-3 text-xs text-muted-foreground";
        return (
          <li key={s.documentId} className="max-w-full">
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer" title={s.snippet} className={cn(cls, "min-h-11 hover:text-foreground")}>
                {body}
              </a>
            ) : (
              <span title={s.snippet} className={cn(cls, "min-h-8")}>
                {body}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function TypingIndicator({ label }: { label: string }) {
  return (
    <span role="status" aria-label={label} className="flex gap-1 py-1.5">
      {[0, 150, 300].map((d) => (
        <span key={d} className="size-1.5 animate-pulse rounded-full bg-muted-foreground motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />
      ))}
    </span>
  );
}
