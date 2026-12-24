"use client";

import { useChat } from "@yourbot/chat-core/react";
import type { Branding, CssVars } from "@yourbot/theme";
import { ChatWindow } from "@yourbot/ui";
import { useEffect, useRef, useState } from "react";
import { hostBridge, isAllowedHost } from "./bridge";

interface Props {
  branding: Branding;
  cssVars: CssVars;
  publicKey: string;
  surface: "web" | "react" | "mobile" | "admin";
  userToken?: string;
  allowedOrigins: string[];
}

export function EmbedChat({ branding, cssVars, publicKey, surface, userToken, allowedOrigins }: Props) {
  const token = useRef(userToken ?? null);
  const chat = useChat({
    endpoint: "/api/v1/chat",
    feedbackEndpoint: "/api/v1/feedback",
    publicKey,
    surface,
    userToken: () => token.current,
  });
  const bridge = useRef(hostBridge(allowedOrigins));
  const dark = useDarkMode(branding.mode);
  const height = useVisualViewportHeight();

  // Messages from the host page (widget.js): ask a question, replace the user token.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== window.parent || !isAllowedHost(e.origin, allowedOrigins)) return;
      const data = e.data as { type?: string; text?: unknown; token?: unknown };
      if (data?.type === "yourbot:ask" && typeof data.text === "string") void chat.send(data.text.slice(0, 2000));
      if (data?.type === "yourbot:token") token.current = typeof data.token === "string" ? data.token : null;
      if (data?.type === "yourbot:focus") document.getElementById("yb-composer")?.focus();
    }
    // Esc inside the chat closes it, like Esc on the host page (UI_GUIDELINES §8).
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") bridge.current.close();
    }
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    bridge.current.send({ type: "yourbot:ready" });
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey);
    };
    // chat.send is stable per client; the listener is installed once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedOrigins]);

  // Tell the host about finished answers (for window.YourBot.on("message")).
  const last = chat.messages.at(-1);
  useEffect(() => {
    if (last?.role === "assistant" && last.status === "done") {
      bridge.current.send({
        type: "yourbot:message",
        message: { id: last.id, content: last.content, answered: last.answered, sources: last.sources },
      });
    }
  }, [last?.id, last?.status, last?.role, last?.content, last?.answered, last?.sources]);

  return (
    <div
      data-mode={dark ? "dark" : "light"}
      style={{ ...cssVars, height: height ? `${height}px` : "100dvh" } as React.CSSProperties}
      className="fixed inset-x-0 top-0 overflow-hidden"
    >
      <ChatWindow
        branding={branding}
        messages={chat.messages}
        busy={chat.busy}
        onSend={(t) => void chat.send(t)}
        onStop={chat.stop}
        onRate={chat.rate}
        onNewChat={chat.reset}
        onClose={() => bridge.current.close()}
        autoFocus={surface !== "mobile"}
        className="pt-[env(safe-area-inset-top)]"
      />
    </div>
  );
}

function useDarkMode(mode: Branding["mode"]) {
  const [dark, setDark] = useState(mode === "dark");
  useEffect(() => {
    if (mode !== "auto") return setDark(mode === "dark");
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode]);
  return dark;
}

/** Keeps the composer above the on-screen keyboard (UI_GUIDELINES §6). */
function useVisualViewportHeight() {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => setH(Math.round(vv.height));
    on();
    vv.addEventListener("resize", on);
    return () => vv.removeEventListener("resize", on);
  }, []);
  return h;
}
