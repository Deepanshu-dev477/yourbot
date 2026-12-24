"use client";

import type { ChatMessage } from "@yourbot/chat-core";
import type { Branding } from "@yourbot/theme";
import { cn } from "../cn";
import { EN, type Strings } from "../strings";
import { ChatHeader } from "./chat-header";
import { Composer } from "./composer";
import { Markdown } from "./markdown";
import { MessageList } from "./message-list";

export interface ChatWindowProps {
  branding: Branding;
  messages: ChatMessage[];
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onRate?: (messageId: string, rating: 1 | -1) => void;
  onClose?: () => void;
  onNewChat?: () => void;
  autoFocus?: boolean;
  className?: string;
  strings?: Strings;
}

/**
 * The chat panel used everywhere (iframe, WebView, dashboard preview). Renders state only;
 * behaviour comes from @yourbot/chat-core. Size and position are the container's job.
 */
export function ChatWindow({
  branding,
  messages,
  busy,
  onSend,
  onStop,
  onRate,
  onClose,
  onNewChat,
  autoFocus,
  className,
  strings = EN,
}: ChatWindowProps) {
  const empty = messages.length === 0;
  return (
    <section
      aria-label={branding.header.title}
      className={cn("flex h-full min-h-0 flex-col overflow-hidden bg-background font-sans text-foreground", className)}
    >
      <ChatHeader branding={branding} onClose={onClose} onNewChat={onNewChat} canReset={!empty && !busy} strings={strings} />
      <MessageList messages={messages} onRetry={busy ? undefined : onSend} onRate={onRate} strings={strings}>
        {empty && (
          <div className="mb-4 space-y-3">
            <div className="max-w-[88%] rounded-yb rounded-bl-yb-sm bg-surface px-3.5 py-2.5 text-[15px] leading-relaxed">
              <Markdown text={branding.welcomeMessage} />
            </div>
            {branding.suggestedQuestions.length > 0 && (
              <ul aria-label={strings.suggested} className="flex flex-col items-start gap-2">
                {branding.suggestedQuestions.map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      onClick={() => onSend(q)}
                      className="min-h-11 rounded-yb-sm border border-brand/40 bg-background px-3.5 py-2 text-left text-sm text-brand outline-none hover:bg-brand/5 focus-visible:ring-2 focus-visible:ring-brand/50"
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </MessageList>
      <Composer busy={busy} onSend={onSend} onStop={onStop} autoFocus={autoFocus} strings={strings} />
      {branding.showPoweredBy && (
        <p className="shrink-0 bg-background pb-[max(6px,env(safe-area-inset-bottom))] text-center text-[11px] text-muted-foreground">
          {strings.poweredBy}
        </p>
      )}
    </section>
  );
}
