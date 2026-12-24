"use client";

import { Globe } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Audience, type DocumentDto } from "./api";

export function AddWebsite({ audience, onAdded }: { audience: Audience; onAdded: (d: DocumentDto) => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const withScheme = /^https?:\/\//i.test(url) ? url : `https://${url}`;
          onAdded((await api.crawl(withScheme.trim(), audience)).document);
          setUrl("");
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Label htmlFor="crawl-url">Website address</Label>
      <Input
        id="crawl-url"
        inputMode="url"
        autoComplete="url"
        placeholder="https://college.edu/admissions"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-invalid={!!error}
        aria-describedby="crawl-help"
        required
      />
      <p id="crawl-help" className="text-sm text-muted-foreground">
        We read this page and pages it links to on the same site (2 levels deep, up to 200 pages), and respect robots.txt.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={busy || !url.trim()}>
          <Globe aria-hidden />
          {busy ? "Adding…" : "Add website"}
        </Button>
      </div>
    </form>
  );
}
