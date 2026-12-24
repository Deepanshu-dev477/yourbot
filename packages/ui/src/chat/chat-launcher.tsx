"use client";

import type { Branding } from "@yourbot/theme";
import { useState } from "react";
import { cn } from "../cn";
import { EN, type Strings } from "../strings";
import { CloseIcon, PresetIcon } from "./icon";

export interface ChatLauncherProps {
  branding: Branding;
  open?: boolean;
  onClick?: () => void;
  /** "fixed" for real pages; "static" inside previews. */
  placement?: "fixed" | "static";
  strings?: Strings;
}

/** Floating button: 52 px on phones, 56 px from 640 px; label only from 640 px (BRANDING §6). */
export function ChatLauncher({ branding, open, onClick, placement = "fixed", strings = EN }: ChatLauncherProps) {
  const { launcher } = branding;
  const [iconFailed, setIconFailed] = useState(false);
  const custom = launcher.iconType === "custom" && launcher.customIconUrl && !iconFailed;
  const left = launcher.position === "left";
  return (
    <div
      className={cn("flex items-center gap-3", left ? "flex-row-reverse" : "flex-row", placement === "fixed" && "fixed z-[2147483000]")}
      style={
        placement === "fixed"
          ? {
              bottom: `calc(${launcher.bottomOffset}px + env(safe-area-inset-bottom))`,
              [left ? "left" : "right"]: "max(20px, env(safe-area-inset-" + (left ? "left" : "right") + "))",
            }
          : undefined
      }
    >
      {launcher.label && !open && (
        <span className="hidden rounded-full bg-background px-3 py-1.5 text-sm font-medium text-foreground shadow-md sm:inline">
          {launcher.label}
        </span>
      )}
      <button
        type="button"
        onClick={onClick}
        aria-label={open ? strings.closeChat : strings.openChat}
        aria-expanded={open}
        className="flex size-[52px] items-center justify-center rounded-full bg-brand text-brand-fg shadow-lg transition-transform outline-none hover:scale-105 focus-visible:ring-4 focus-visible:ring-brand/40 active:scale-95 sm:size-14"
      >
        {open ? (
          <CloseIcon className="size-6" />
        ) : custom ? (
          /* Uploaded icons are served from our own storage only (BRANDING §5). */
          <img src={launcher.customIconUrl} alt="" className="size-8 rounded-full object-cover" onError={() => setIconFailed(true)} />
        ) : (
          <PresetIcon name={launcher.presetIcon} className="size-6" />
        )}
      </button>
    </div>
  );
}
