"use client";

import { FileUp, Globe, HelpCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/dashboard/page-header";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddFaq } from "./add-faq";
import { AddFiles } from "./add-files";
import { AddWebsite } from "./add-website";
import { api, type Audience, type DocumentDto } from "./api";
import { AudienceSelect } from "./audience-select";
import { DocumentList } from "./document-list";

const POLL_MS = 3000;

export function KnowledgeBase({ initial }: { initial: DocumentDto[] }) {
  const [docs, setDocs] = useState(initial);
  const [audience, setAudience] = useState<Audience>("public");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const upsert = useCallback((d: DocumentDto) => setDocs((xs) => [d, ...xs.filter((x) => x.id !== d.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))), []);
  const pending = docs.some((d) => d.status === "queued" || d.status === "processing");

  // Live status while anything is being processed (FR-7).
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") api.list().then((r) => setDocs(r.documents)).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(t);
  }, [pending]);

  async function act(id: string, fn: () => Promise<void>) {
    setBusy((s) => new Set(s).add(id));
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:max-w-xs">
          <Label htmlFor="new-audience">Who can see new content</Label>
          <AudienceSelect id="new-audience" value={audience} onChange={setAudience} />
        </div>
        <Tabs defaultValue="files">
          <TabsList aria-label="Add content">
            <TabsTrigger value="files"><FileUp aria-hidden />Files</TabsTrigger>
            <TabsTrigger value="url"><Globe aria-hidden />Website</TabsTrigger>
            <TabsTrigger value="faq"><HelpCircle aria-hidden />FAQ</TabsTrigger>
          </TabsList>
          <TabsContent value="files"><AddFiles audience={audience} onAdded={upsert} /></TabsContent>
          <TabsContent value="url"><AddWebsite audience={audience} onAdded={upsert} /></TabsContent>
          <TabsContent value="faq"><AddFaq audience={audience} onAdded={upsert} /></TabsContent>
        </Tabs>
      </Card>

      <section aria-labelledby="docs-heading" className="flex flex-col gap-3">
        <h2 id="docs-heading" className="font-semibold">
          Your content <span className="font-normal text-muted-foreground">({docs.length})</span>
        </h2>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {docs.length === 0 ? (
          <EmptyState title="Upload your first document" body="Add a syllabus PDF, your website or a few FAQs. The assistant answers only from what you add here." />
        ) : (
          <DocumentList
            documents={docs}
            busyIds={busy}
            onAudience={(id, a) => act(id, async () => upsert((await api.setAudience(id, a)).document))}
            onResync={(id) => act(id, async () => upsert((await api.resync(id)).document))}
            onDelete={(id) => act(id, async () => {
              await api.remove(id);
              setDocs((xs) => xs.filter((x) => x.id !== id));
            })}
          />
        )}
      </section>
    </div>
  );
}
