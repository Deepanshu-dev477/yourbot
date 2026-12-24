"use client";

import { FileText, Globe, HelpCircle, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Audience, DocumentDto } from "./api";
import { AudienceSelect } from "./audience-select";

const ICONS = { file: FileText, url: Globe, faq: HelpCircle } as const;

function StatusBadge({ d }: { d: DocumentDto }) {
  if (d.status === "ready") return <Badge variant="success">Ready · {d.chunkCount} sections</Badge>;
  if (d.status === "failed") return <Badge variant="danger">Failed</Badge>;
  return (
    <Badge variant="brand" className="gap-1">
      <Loader2 className="size-3 animate-spin" aria-hidden />
      {d.status === "queued" ? "Queued" : "Processing"}
    </Badge>
  );
}

interface Props {
  documents: DocumentDto[];
  busyIds: Set<string>;
  onAudience: (id: string, a: Audience) => void;
  onResync: (id: string) => void;
  onDelete: (id: string) => void;
}

/** Cards under 640px, a table above (UI_GUIDELINES §10). */
export function DocumentList({ documents, busyIds, onAudience, onResync, onDelete }: Props) {
  return (
    <ul className="flex flex-col divide-y rounded-yb border bg-background sm:table sm:w-full sm:divide-y-0">
      <li className="hidden text-left text-xs font-medium text-muted-foreground sm:table-row [&>span]:table-cell [&>span]:border-b [&>span]:px-4 [&>span]:py-2">
        <span>Document</span>
        <span>Status</span>
        <span className="w-48">Who can see it</span>
        <span className="w-28 text-right">Actions</span>
      </li>
      <AnimatePresence initial={false}>
        {documents.map((d) => {
          const Icon = ICONS[d.sourceType];
          const busy = busyIds.has(d.id) || d.status === "queued" || d.status === "processing";
          return (
            <motion.li
              key={d.id}
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-3 p-4 sm:table-row sm:[&>div]:table-cell sm:[&>div]:border-b sm:[&>div]:px-4 sm:[&>div]:py-3 sm:[&>div]:align-middle"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate font-medium" title={d.title}>
                    {d.title}
                  </span>
                </div>
                {d.sourceUrl && <p className="mt-0.5 truncate text-xs text-muted-foreground">{d.sourceUrl}</p>}
                {d.status === "failed" && d.error && <p className="mt-1 text-sm text-destructive">{d.error}</p>}
              </div>
              <div>
                <StatusBadge d={d} />
              </div>
              <div>
                <AudienceSelect
                  id={`aud-${d.id}`}
                  label={`Who can see ${d.title}`}
                  value={d.audience}
                  disabled={busyIds.has(d.id)}
                  onChange={(a) => onAudience(d.id, a)}
                />
              </div>
              <div>
                <div className="flex gap-2 sm:justify-end">
                  <Button variant="outline" size="icon" aria-label={`Re-sync ${d.title}`} title="Re-sync" disabled={busy} onClick={() => onResync(d.id)}>
                    <RefreshCw aria-hidden />
                  </Button>
                  <ConfirmDialog
                    title={`Delete “${d.title}”?`}
                    description="The assistant will stop using it immediately. This cannot be undone."
                    confirmLabel="Delete"
                    destructive
                    onConfirm={() => onDelete(d.id)}
                    trigger={
                      <Button variant="outline" size="icon" aria-label={`Delete ${d.title}`} title="Delete" disabled={busyIds.has(d.id)}>
                        <Trash2 aria-hidden />
                      </Button>
                    }
                  />
                </div>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
