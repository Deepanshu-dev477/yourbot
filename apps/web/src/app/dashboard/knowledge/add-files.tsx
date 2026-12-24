"use client";

import { AnimatePresence, motion } from "motion/react";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { uploadDocument, type Audience, type DocumentDto } from "./api";

const ACCEPT = ".pdf,.docx,.csv,.txt,.md";
const MAX_BYTES = 20 * 1024 * 1024;

interface Item {
  id: string;
  name: string;
  pct: number;
  error?: string;
}

export function AddFiles({ audience, onAdded }: { audience: Audience; onAdded: (d: DocumentDto) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const update = (id: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  async function handle(files: FileList | null) {
    // Files upload one after another so a slow phone connection isn't split many ways.
    for (const file of Array.from(files ?? [])) {
      const id = crypto.randomUUID();
      setItems((xs) => [...xs, { id, name: file.name, pct: 0 }]);
      const ext = file.name.toLowerCase().split(".").pop();
      if (!ext || !ACCEPT.includes(`.${ext}`)) {
        update(id, { error: "Use PDF, DOCX, CSV or TXT." });
        continue;
      }
      if (file.size > MAX_BYTES) {
        update(id, { error: "Larger than 20 MB." });
        continue;
      }
      try {
        onAdded(await uploadDocument(file, audience, (pct) => update(id, { pct })));
        setItems((xs) => xs.filter((x) => x.id !== id));
      } catch (e) {
        update(id, { error: (e as Error).message });
      }
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="flex flex-col gap-3">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handle(e.dataTransfer.files);
        }}
        className={cn(
          "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-yb border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:ring-[3px] focus-within:ring-ring/50",
          dragging ? "border-brand bg-brand/5" : "hover:bg-surface",
        )}
      >
        <FileUp className="size-8 text-brand" aria-hidden />
        <span className="font-medium">
          <span className="sm:hidden">Tap to choose files</span>
          <span className="hidden sm:inline">Drop files here or click to choose</span>
        </span>
        <span className="text-sm text-muted-foreground">PDF, DOCX, CSV or TXT · up to 20 MB each</span>
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => void handle(e.target.files)} />
      </label>
      <ul className="flex flex-col gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((it) => (
            <motion.li
              key={it.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              className="rounded-yb-sm border p-3 text-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="truncate">{it.name}</span>
                <span className={it.error ? "shrink-0 text-destructive" : "shrink-0 text-muted-foreground"}>
                  {it.error ?? `${it.pct}%`}
                </span>
              </div>
              {!it.error && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={it.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${it.name}`}>
                  <motion.div className="h-full bg-brand" animate={{ width: `${it.pct}%` }} />
                </div>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
