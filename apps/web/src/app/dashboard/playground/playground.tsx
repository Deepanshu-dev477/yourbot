"use client";

import { useChat } from "@yourbot/chat-core/react";
import type { ChatMessage, Source } from "@yourbot/chat-core";
import { ArrowUp, FileText, RotateCcw, Square } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ROLES = [
  { value: "public", label: "Public visitor" },
  { value: "student", label: "Signed-in student" },
  { value: "admin", label: "Admin" },
] as const;

export function Playground() {
  const [role, setRole] = useState<(typeof ROLES)[number]["value"]>("public");
  const roleRef = useRef(role);
  roleRef.current = role;
  const chat = useChat({
    endpoint: "/api/dashboard/playground",
    credentials: "same-origin",
    extraBody: () => ({ role: roleRef.current }),
    retries: 1,
  });
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const last = chat.messages.at(-1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.messages.length, last?.content]);

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!draft.trim() || chat.busy) return;
    void chat.send(draft);
    setDraft("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="flex flex-col rounded-yb border bg-background">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b p-3">
        <div className="w-full sm:w-56">
          <Label htmlFor="pg-role" className="mb-1 block text-xs text-muted-foreground">
            Ask as
          </Label>
          <NativeSelect
            id="pg-role"
            value={role}
            disabled={chat.busy}
            onChange={(e) => {
              // Conversations are tied to one role, so switching starts a new chat.
              setRole(e.target.value as typeof role);
              chat.reset();
            }}
          >
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button variant="ghost" onClick={chat.reset} disabled={!chat.messages.length}>
          <RotateCcw aria-hidden />
          New chat
        </Button>
      </div>

      <div className="min-h-[50dvh] space-y-4 overflow-y-auto p-3 sm:p-4" aria-live="polite" aria-busy={chat.busy}>
        {!chat.messages.length && (
          <p className="py-16 text-center text-sm text-muted-foreground">
            Try a question from your documents, then one that isn&apos;t covered to check the assistant says it
            doesn&apos;t know.
          </p>
        )}
        <AnimatePresence initial={false}>
          {chat.messages.map((m) => (
            <motion.div
              key={m.id}
              layout="position"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
            >
              <Bubble message={m} />
            </motion.div>
          ))}
        </AnimatePresence>
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="sticky bottom-16 flex items-end gap-2 border-t bg-background p-3 md:bottom-0">
        <label htmlFor="pg-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="pg-input"
          rows={1}
          maxLength={2000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask a question…"
          className="max-h-40 min-h-11 flex-1 resize-none rounded-yb-sm border bg-background px-3 py-2.5 text-base outline-none field-sizing-content focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        {chat.busy ? (
          <Button type="button" size="icon" variant="outline" onClick={chat.stop} aria-label="Stop answering">
            <Square aria-hidden />
          </Button>
        ) : (
          <Button type="submit" size="icon" disabled={!draft.trim()} aria-label="Send">
            <ArrowUp aria-hidden />
          </Button>
        )}
      </form>
    </div>
  );
}

function Bubble({ message: m }: { message: ChatMessage }) {
  const mine = m.role === "user";
  return (
    <div className={cn("flex flex-col gap-1.5", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-yb px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap break-words",
          mine ? "bg-brand text-brand-fg" : "bg-surface",
        )}
      >
        {/* Plain text only (React escapes it): no HTML from answers ever reaches the DOM. */}
        {m.content || (m.status === "pending" || m.status === "streaming" ? <TypingDots /> : null)}
        {m.status === "stopped" && <span className="text-muted-foreground"> (stopped)</span>}
      </div>
      {m.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {m.error?.message}
        </p>
      )}
      {!mine && m.status === "done" && (
        <div className="flex max-w-[85%] flex-wrap items-center gap-1.5">
          {m.answered === false && <Badge variant="danger">No answer in your documents</Badge>}
          {m.sources.map((s) => (
            <SourceChip key={s.documentId} source={s} />
          ))}
        </div>
      )}
    </div>
  );
}

function SourceChip({ source: s }: { source: Source }) {
  const safeUrl = s.url && /^https?:\/\//i.test(s.url) ? s.url : null;
  const body = (
    <>
      <FileText className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{s.title}</span>
    </>
  );
  const cls =
    "inline-flex min-h-8 max-w-full items-center gap-1 rounded-full border bg-background px-2.5 text-xs text-muted-foreground";
  // Links keep a 44px touch target (rule 5); plain labels can stay compact.
  return safeUrl ? (
    <a href={safeUrl} target="_blank" rel="noopener noreferrer" title={s.snippet} className={cn(cls, "min-h-11 hover:text-foreground")}>
      {body}
    </a>
  ) : (
    <span title={s.snippet} className={cls}>
      {body}
    </span>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex gap-1 py-1" aria-label="Assistant is typing">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-muted-foreground"
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}
