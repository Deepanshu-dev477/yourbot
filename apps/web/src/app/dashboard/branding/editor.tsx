"use client";

import { DEFAULT_BRANDING, PRESET_ICONS, type Branding } from "@yourbot/theme";
import { PresetIcon } from "@yourbot/ui";
import { Check, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ColorField, Field, ImageUpload, Segmented } from "./fields";
import { BrandingPreview } from "./preview";

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string };

export function BrandingEditor({ initial, canHidePoweredBy }: { initial: Branding; canHidePoweredBy: boolean }) {
  const [published, setPublished] = useState(initial);
  const [b, setB] = useState(initial);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const dirty = JSON.stringify(b) !== JSON.stringify(published);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (p: Partial<Branding>) => setB((x) => ({ ...x, ...p }));
  const setLauncher = (p: Partial<Branding["launcher"]>) => setB((x) => ({ ...x, launcher: { ...x.launcher, ...p } }));
  const setHeader = (p: Partial<Branding["header"]>) => setB((x) => ({ ...x, header: { ...x.header, ...p } }));

  async function publish() {
    setStatus({ kind: "saving" });
    try {
      const res = await fetch("/api/dashboard/branding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...b, suggestedQuestions: b.suggestedQuestions.map((q) => q.trim()).filter(Boolean) }),
      });
      const json = (await res.json()) as { branding?: Branding; error?: { message: string } };
      if (!res.ok || !json.branding) throw new Error(json.error?.message ?? "Couldn't publish. Try again.");
      setPublished(json.branding);
      setB(json.branding);
      setStatus({ kind: "saved" });
    } catch (e) {
      setStatus({ kind: "error", message: (e as Error).message });
    }
  }

  const questions = b.suggestedQuestions;
  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:pb-0">
      <form className="space-y-8" onSubmit={(e) => (e.preventDefault(), void publish())}>
        <Section title="Colours">
          <ColorField label="Primary colour" value={b.primaryColor} onChange={(v) => set({ primaryColor: v })} />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-brand"
              checked={!!b.headerBg}
              onChange={(e) => set({ headerBg: e.target.checked ? b.primaryColor : undefined })}
            />
            Use a different header colour
          </label>
          {b.headerBg && <ColorField label="Header colour" value={b.headerBg} onChange={(v) => set({ headerBg: v })} />}
          <Segmented label="Theme" value={b.mode} onChange={(mode) => set({ mode })} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "auto", label: "Auto" }]} />
          <Segmented label="Corners" value={b.radius} onChange={(radius) => set({ radius })} options={[{ value: "rounded", label: "Rounded" }, { value: "sharp", label: "Sharp" }]} />
        </Section>

        <Section title="Launcher">
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Icon</legend>
            <div className="flex flex-wrap gap-2">
              {PRESET_ICONS.map((name) => {
                const on = b.launcher.iconType === "preset" && b.launcher.presetIcon === name;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={`${name} icon`}
                    aria-pressed={on}
                    onClick={() => setLauncher({ iconType: "preset", presetIcon: name })}
                    className={cn("flex size-12 items-center justify-center rounded-full border-2", on ? "border-brand bg-brand text-brand-fg" : "border-border")}
                  >
                    <PresetIcon name={name} className="size-6" />
                  </button>
                );
              })}
            </div>
          </fieldset>
          <ImageUpload
            label="Custom icon"
            kind="icon"
            hint="PNG, WebP or SVG up to 200 KB. Cropped to a square."
            value={b.launcher.customIconUrl}
            onChange={(url) => setLauncher({ customIconUrl: url, iconType: url ? "custom" : "preset" })}
          />
          <Segmented label="Position" value={b.launcher.position} onChange={(position) => setLauncher({ position })} options={[{ value: "left", label: "Bottom left" }, { value: "right", label: "Bottom right" }]} />
          <Field label={`Distance from bottom: ${b.launcher.bottomOffset}px`} hint="Raise it if the button covers your site's bottom bar." htmlFor="yb-offset">
            <input id="yb-offset" type="range" min={0} max={200} step={4} value={b.launcher.bottomOffset} onChange={(e) => setLauncher({ bottomOffset: Number(e.target.value) })} className="h-11 w-full accent-brand" />
          </Field>
          <Field label="Label next to the button" hint="Shown on screens 640 px and wider. Up to 20 characters." htmlFor="yb-label">
            <Input id="yb-label" maxLength={20} value={b.launcher.label ?? ""} placeholder="Ask us" onChange={(e) => setLauncher({ label: e.target.value || undefined })} />
          </Field>
        </Section>

        <Section title="Header">
          <ImageUpload label="Logo" kind="logo" hint="Shown at 32 px. Square works best." value={b.header.logoUrl} onChange={(url) => setHeader({ logoUrl: url })} />
          <Field label="Assistant name" htmlFor="yb-title">
            <Input id="yb-title" required maxLength={40} value={b.header.title} onChange={(e) => setHeader({ title: e.target.value })} />
          </Field>
          <Field label="Subtitle" htmlFor="yb-subtitle">
            <Input id="yb-subtitle" maxLength={60} value={b.header.subtitle ?? ""} placeholder="Usually replies instantly" onChange={(e) => setHeader({ subtitle: e.target.value || undefined })} />
          </Field>
        </Section>

        <Section title="Messages">
          <Field label="Welcome message" htmlFor="yb-welcome" hint={`${b.welcomeMessage.length}/300`}>
            <Textarea id="yb-welcome" maxLength={300} value={b.welcomeMessage} onChange={(e) => set({ welcomeMessage: e.target.value })} />
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Suggested questions (up to 4)</legend>
            {questions.map((q, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  aria-label={`Suggested question ${i + 1}`}
                  maxLength={80}
                  value={q}
                  onChange={(e) => set({ suggestedQuestions: questions.map((x, j) => (j === i ? e.target.value : x)) })}
                />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => set({ suggestedQuestions: questions.filter((_, j) => j !== i) })}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            {questions.length < 4 && (
              <Button type="button" variant="outline" onClick={() => set({ suggestedQuestions: [...questions, ""] })}>
                <Plus aria-hidden /> Add question
              </Button>
            )}
          </fieldset>
          <label className={cn("flex min-h-11 items-center gap-2 text-sm", !canHidePoweredBy && "text-muted-foreground")}>
            <input type="checkbox" className="size-4 accent-brand" disabled={!canHidePoweredBy} checked={b.showPoweredBy} onChange={(e) => set({ showPoweredBy: e.target.checked })} />
            Show &ldquo;Powered by YourBot&rdquo;{!canHidePoweredBy && " (can be removed on the Pro plan)"}
          </label>
        </Section>

        <Button type="button" variant="outline" onClick={() => setB({ ...DEFAULT_BRANDING, showPoweredBy: true })}>
          <RotateCcw aria-hidden /> Reset to default
        </Button>

        <div className="fixed inset-x-0 bottom-16 z-10 flex flex-wrap items-center gap-x-2 border-t bg-background/95 px-3 py-2 backdrop-blur md:sticky md:bottom-0 md:rounded-yb md:border">
          <Button type="submit" disabled={!dirty || status.kind === "saving"}>
            {status.kind === "saving" ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
            Publish
          </Button>
          <Button type="button" variant="ghost" disabled={!dirty} onClick={() => setB(published)}>
            Discard changes
          </Button>
          <p role="status" className="ml-auto text-sm">
            {status.kind === "error" ? (
              <span className="text-destructive">{status.message}</span>
            ) : dirty ? (
              <span className="text-muted-foreground">Unsaved</span>
            ) : status.kind === "saved" ? (
              <span className="text-success">Published<span className="hidden sm:inline"> · live within a minute</span></span>
            ) : null}
          </p>
        </div>
      </form>

      <div className="lg:sticky lg:top-20 lg:self-start">
        <BrandingPreview branding={{ ...b, suggestedQuestions: questions.filter((q) => q.trim()) }} />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
