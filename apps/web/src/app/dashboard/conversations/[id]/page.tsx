import { getTranscript } from "@yourbot/db";
import { Markdown, SourceChips } from "@yourbot/ui";
import { ArrowLeft, MessageCircleX, ThumbsDown, ThumbsUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatWhen } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireTenant } from "@/server/session";

export const metadata: Metadata = { title: "Conversation" };

/** messages.sources is jsonb; parse it rather than trust its shape. */
const SourceList = z
  .array(z.object({ documentId: z.string(), title: z.string(), url: z.string().nullable(), snippet: z.string() }))
  .catch([]);

export default async function TranscriptPage({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requireTenant();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const t = await getTranscript(tenant.id, id.data);
  if (!t) notFound();
  const { conversation: c } = t;

  return (
    <>
      <Link href="/dashboard/conversations" className={buttonVariants({ variant: "ghost", className: "-ml-3 mb-2" })}>
        <ArrowLeft aria-hidden />
        All chats
      </Link>
      <PageHeader title="Conversation" description={`Started ${formatWhen(c.createdAt)}`} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Badge>{c.role}</Badge>
        <Badge>{c.surface}</Badge>
        {c.endUserId && <Badge>user {c.endUserId}</Badge>}
      </div>
      <ol className="space-y-4 rounded-yb border p-3 sm:p-4">
        {t.messages.map((m) => {
          const mine = m.sender === "user";
          const sources = mine ? [] : SourceList.parse(m.sources);
          return (
            <li key={m.id} className={cn("flex flex-col gap-1.5", mine ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[88%] rounded-yb px-3.5 py-2.5 text-[15px] leading-relaxed",
                  mine ? "whitespace-pre-wrap break-words bg-brand text-brand-fg" : "bg-surface",
                )}
              >
                {mine ? m.content : <Markdown text={m.content} />}
              </div>
              {!mine && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <time dateTime={m.createdAt.toISOString()}>{formatWhen(m.createdAt)}</time>
                  {m.answered === false && (
                    <span className="inline-flex items-center gap-1">
                      <MessageCircleX className="size-3.5" aria-hidden />
                      Not in your content
                    </span>
                  )}
                  {m.rating === 1 && (
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="size-3.5" aria-hidden />
                      Helpful
                    </span>
                  )}
                  {m.rating === -1 && (
                    <span className="inline-flex items-center gap-1">
                      <ThumbsDown className="size-3.5" aria-hidden />
                      Not helpful
                    </span>
                  )}
                </div>
              )}
              {m.comment && <p className="max-w-[88%] text-sm italic text-muted-foreground">“{m.comment}”</p>}
              {sources.length > 0 && <SourceChips sources={sources} label="Sources" />}
            </li>
          );
        })}
      </ol>
    </>
  );
}
