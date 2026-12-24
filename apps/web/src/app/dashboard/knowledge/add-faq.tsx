"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Audience, type DocumentDto } from "./api";

const empty = () => ({ id: crypto.randomUUID(), q: "", a: "" });

export function AddFaq({ audience, onAdded }: { audience: Audience; onAdded: (d: DocumentDto) => void }) {
  const [title, setTitle] = useState("Frequently asked questions");
  const [items, setItems] = useState([empty()]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const filled = items.filter((i) => i.q.trim() && i.a.trim());

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          onAdded((await api.createFaq(title, filled.map(({ q, a }) => ({ q, a })), audience)).document);
          setItems([empty()]);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="faq-title">Title</Label>
        <Input id="faq-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      </div>
      <ol className="flex flex-col gap-4">
        {items.map((it, i) => (
          <li key={it.id} className="flex flex-col gap-2 rounded-yb-sm border p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Question {i + 1}</span>
              {items.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove question ${i + 1}`}
                  onClick={() => setItems((xs) => xs.filter((x) => x.id !== it.id))}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </div>
            <Input
              aria-label={`Question ${i + 1}`}
              placeholder="Is there a hostel for girls?"
              value={it.q}
              maxLength={500}
              onChange={(e) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, q: e.target.value } : x)))}
            />
            <Textarea
              aria-label={`Answer ${i + 1}`}
              placeholder="Yes. The girls' hostel has 200 rooms…"
              value={it.a}
              maxLength={5000}
              onChange={(e) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, a: e.target.value } : x)))}
            />
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={() => setItems((xs) => [...xs, empty()])} disabled={items.length >= 500}>
          <Plus aria-hidden /> Add question
        </Button>
        <Button type="submit" disabled={busy || filled.length === 0}>
          {busy ? "Saving…" : `Save ${filled.length || ""} FAQ${filled.length === 1 ? "" : "s"}`}
        </Button>
      </div>
    </form>
  );
}
