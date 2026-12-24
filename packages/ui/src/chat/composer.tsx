"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { EN, type Strings } from "../strings";
import { SendIcon, StopIcon } from "./icon";

export interface ComposerProps {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
  strings?: Strings;
}

const MAX = 2000;

/** 16 px textarea (no iOS zoom), grows to 5 lines, Enter sends, Shift+Enter breaks the line. */
export function Composer({ busy, onSend, onStop, autoFocus, disabled, strings = EN }: ComposerProps) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  // Server-rendered pages show the box before React takes over; React then resets it to "", wiping
  // anything typed in that moment (seen on slow phones). Read-only until hydrated, so nothing is lost.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!text.trim() || busy || disabled) return;
    onSend(text.trim());
    setText("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t border-border bg-background p-2.5">
      <label className="sr-only" htmlFor="yb-composer">
        {strings.messageLabel}
      </label>
      <textarea
        id="yb-composer"
        ref={ref}
        rows={1}
        maxLength={MAX}
        value={text}
        disabled={disabled}
        readOnly={!hydrated}
        autoFocus={autoFocus}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={strings.placeholder}
        className="min-h-11 flex-1 resize-none rounded-yb-sm border border-border bg-background px-3 py-2.5 text-base leading-snug text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-brand/50"
      />
      {busy ? (
        <button
          type="button"
          onClick={onStop}
          aria-label={strings.stop}
          className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <StopIcon className="size-4" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={!text.trim() || disabled}
          aria-label={strings.send}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-40"
        >
          <SendIcon className="size-5" />
        </button>
      )}
    </form>
  );
}
