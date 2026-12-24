"use client";

import { mount, type YourBotApi } from "@yourbot/widget-loader/mount";
import { useEffect, useRef } from "react";

export interface ChatWidgetProps {
  /** pk_live_… from Dashboard → Install. Your site's domain must be in its allowed domains. */
  publicKey: string;
  /** Signed JWT from your server; unlocks student/admin answers. Updating it doesn't reload the chat. */
  userToken?: string | null;
  defaultOpen?: boolean;
  surface?: "web" | "react" | "admin";
  hideLauncher?: boolean;
  /** Called with each finished answer. */
  onMessage?: (message: unknown) => void;
  /** Receives the widget API (open, close, ask, …) once it's ready. */
  onReady?: (api: YourBotApi) => void;
  /** YourBot host, e.g. "https://app.yourbot.com" (default) or http://localhost:3000 in development. */
  host?: string;
}

const DEFAULT_HOST = "https://app.yourbot.com";

/**
 * Floating chat for React and Next.js apps. Renders nothing itself: it mounts the same launcher
 * and isolated iframe as widget.js, so host-page CSS can't affect the chat (or the other way round).
 */
export function ChatWidget({
  publicKey,
  userToken,
  defaultOpen,
  surface = "react",
  hideLauncher,
  onMessage,
  onReady,
  host = DEFAULT_HOST,
}: ChatWidgetProps) {
  const api = useRef<YourBotApi | null>(null);
  const handlers = useRef({ onMessage, onReady });
  handlers.current = { onMessage, onReady };
  const token = useRef(userToken ?? null);
  token.current = userToken ?? null;

  useEffect(() => {
    let alive = true;
    const base = host.replace(/\/$/, "");
    mount({
      key: publicKey,
      apiBase: base,
      appBase: base,
      surface,
      userToken: token.current,
      openOnLoad: !!defaultOpen,
      hideLauncher: !!hideLauncher,
    })
      .then((a) => {
        if (!alive) return a.destroy();
        api.current = a;
        a.on("message", (m) => handlers.current.onMessage?.(m));
        handlers.current.onReady?.(a);
      })
      .catch(() => {
        /* reported in the console by the loader */
      });
    return () => {
      alive = false;
      api.current?.destroy();
      api.current = null;
    };
    // Re-mount only when the identity of the widget changes.
  }, [publicKey, surface, host, hideLauncher]);

  useEffect(() => {
    api.current?.setUserToken(userToken ?? null);
  }, [userToken]);

  return null;
}

export type { YourBotApi };
