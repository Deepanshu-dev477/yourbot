"use client";

import type { ChatMessage } from "@yourbot/chat-core";
import { brandingToCssVars, type Branding } from "@yourbot/theme";
import { ChatLauncher, ChatWindow } from "@yourbot/ui";
import { Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const DEMO: ChatMessage[] = [
  { id: "u1", role: "user", content: "What are the B.Sc fees?", sources: [], status: "done" },
  {
    id: "a1",
    role: "assistant",
    content: "The B.Sc fee is **₹45,000 per year** [1].\n\n- Pay in two instalments\n- Hostel is charged separately",
    sources: [{ documentId: "d1", title: "Fee structure 2026", url: null, snippet: "" }],
    status: "done",
    answered: true,
  },
];

/** Live preview with the real ChatLauncher and ChatWindow (BRANDING §7). */
export function BrandingPreview({ branding }: { branding: Branding }) {
  const [device, setDevice] = useState<"phone" | "desktop">("phone");
  const [conversation, setConversation] = useState(true);
  const dark = branding.mode === "dark";
  const left = branding.launcher.position === "left";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Preview size" className="flex gap-1 rounded-yb-sm bg-surface p-1">
          {(["phone", "desktop"] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={device === d}
              onClick={() => setDevice(d)}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-yb-sm px-3 text-sm font-medium",
                device === d ? "bg-background shadow-sm" : "text-muted-foreground",
              )}
            >
              {d === "phone" ? <Smartphone className="size-4" aria-hidden /> : <Monitor className="size-4" aria-hidden />}
              {d === "phone" ? "Phone" : "Desktop"}
            </button>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-brand" checked={conversation} onChange={(e) => setConversation(e.target.checked)} />
          Show a sample answer
        </label>
      </div>

      <div
        data-mode={dark ? "dark" : "light"}
        style={brandingToCssVars(branding) as React.CSSProperties}
        className={cn(
          "relative mx-auto overflow-hidden rounded-[28px] border-8 border-foreground/80 bg-surface",
          device === "phone" ? "h-[640px] w-[min(100%,340px)]" : "h-[620px] w-full max-w-[720px] rounded-yb border-2",
        )}
        aria-label="Widget preview"
      >
        <div className={cn("absolute", device === "phone" ? "inset-0" : cn("bottom-[92px] h-[480px] w-[340px] overflow-hidden rounded-yb shadow-2xl", left ? "left-4" : "right-4"))}>
          <ChatWindow
            branding={branding}
            messages={conversation ? DEMO : []}
            busy={false}
            onSend={() => {}}
            onStop={() => {}}
            onClose={() => {}}
          />
        </div>
        {device === "desktop" && (
          <div className={cn("absolute", left ? "left-4" : "right-4")} style={{ bottom: Math.min(branding.launcher.bottomOffset, 40) + 8 }}>
            <ChatLauncher branding={branding} placement="static" open={false} />
          </div>
        )}
      </div>
      {device === "phone" && (
        <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
          Launcher on phones:
          <div style={brandingToCssVars(branding) as React.CSSProperties}>
            <ChatLauncher branding={branding} placement="static" />
          </div>
        </div>
      )}
    </div>
  );
}
