"use client";

import type { Branding } from "@yourbot/theme";
import { useState } from "react";
import { EN, type Strings } from "../strings";
import { CloseIcon, ResetIcon } from "./icon";

export interface ChatHeaderProps {
  branding: Branding;
  onClose?: () => void;
  onNewChat?: () => void;
  canReset?: boolean;
  strings?: Strings;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** 56 px header; logo max 32 px with initials fallback; close always visible (BRANDING §6). */
export function ChatHeader({ branding, onClose, onNewChat, canReset, strings = EN }: ChatHeaderProps) {
  const { header } = branding;
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <header className="flex h-14 shrink-0 items-center gap-2.5 bg-header pr-1 pl-3 text-header-fg">
      {header.logoUrl && !logoFailed ? (
        <img src={header.logoUrl} alt="" className="size-8 shrink-0 rounded-full bg-white/20 object-cover" onError={() => setLogoFailed(true)} />
      ) : (
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-black/15 text-xs font-semibold">
          {initials(header.title)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[15px] leading-tight font-semibold">{header.title}</h2>
        {header.subtitle && <p className="truncate text-xs leading-tight opacity-80">{header.subtitle}</p>}
      </div>
      {onNewChat && (
        <button
          type="button"
          onClick={onNewChat}
          disabled={!canReset}
          aria-label={strings.newChat}
          title={strings.newChat}
          className="flex size-11 items-center justify-center rounded-full outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-current disabled:opacity-40"
        >
          <ResetIcon className="size-5" />
        </button>
      )}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={strings.closeChat}
          className="flex size-11 items-center justify-center rounded-full outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-current"
        >
          <CloseIcon className="size-5" />
        </button>
      )}
    </header>
  );
}
