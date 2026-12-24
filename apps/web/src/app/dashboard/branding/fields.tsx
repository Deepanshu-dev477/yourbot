"use client";

import { contrastRatio, readableTextColor } from "@yourbot/theme";
import { AlertTriangle, ImageUp, Loader2, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Colour picker + hex input, with the auto text colour and a contrast warning (BRANDING §4). */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  // Follow outside changes (reset to default, discard).
  useEffect(() => setText((t) => (t.toUpperCase() === value.toUpperCase() ? t : value)), [value]);
  const fg = readableTextColor(value);
  const ratio = contrastRatio(value, fg);
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          onChange={(e) => {
            setText(e.target.value.toUpperCase());
            onChange(e.target.value.toUpperCase());
          }}
          className="size-11 shrink-0 cursor-pointer rounded-yb-sm border bg-background p-1"
        />
        <Input
          id={id}
          value={text}
          maxLength={7}
          spellCheck={false}
          aria-invalid={!HEX.test(text)}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setText(v);
            if (HEX.test(v)) onChange(v.toUpperCase());
          }}
          className="font-mono uppercase"
        />
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-yb-sm border text-sm font-semibold"
          style={{ background: value, color: fg }}
          title={`Text colour picked automatically (${ratio.toFixed(1)}:1)`}
        >
          Aa
        </span>
      </div>
      {ratio < 4.5 && (
        <p className="flex items-center gap-1.5 text-xs text-destructive">
          <AlertTriangle className="size-3.5" aria-hidden />
          Low contrast ({ratio.toFixed(1)}:1). Text on this colour may be hard to read; pick a darker or lighter shade.
        </p>
      )}
    </Field>
  );
}

/** Option buttons in a row (position, mode, corners). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-yb-sm bg-surface p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-11 rounded-yb-sm px-2 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Uploads to /api/dashboard/branding/upload; the server returns a processed PNG URL. */
export function ImageUpload({
  label,
  kind,
  value,
  onChange,
  hint,
}: {
  label: string;
  kind: "logo" | "icon";
  value?: string;
  onChange: (url: string | undefined) => void;
  hint: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (file.size > 200 * 1024) return setError("Images must be 200 KB or smaller.");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", file);
      const res = await fetch("/api/dashboard/branding/upload", { method: "POST", body });
      const json = (await res.json()) as { url?: string; error?: { message: string } };
      if (!res.ok || !json.url) throw new Error(json.error?.message ?? "Upload failed.");
      onChange(json.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-2">
        {value && (
          // eslint-disable-next-line @next/next/no-img-element -- our own processed asset
          <img src={value} alt="" className="size-11 shrink-0 rounded-yb-sm border object-contain" />
        )}
        <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ImageUp aria-hidden />}
          {value ? "Replace" : "Upload"}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onChange(undefined)}>
            <X aria-hidden />
          </Button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/webp,image/svg+xml"
          className="sr-only"
          tabIndex={-1}
          aria-label={`Upload ${label.toLowerCase()}`}
          onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
        />
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </Field>
  );
}
