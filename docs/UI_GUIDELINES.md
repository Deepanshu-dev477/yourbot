# UI Guidelines — Mobile-First, Reusable, Themeable

These rules apply to `packages/ui`, the `/embed` chat page, `widget.js` and the dashboard.

## 1. Principles

1. **Mobile first.** Design and code for a 360 px screen first, then enhance at `sm` (640), `md` (768), `lg` (1024).
2. **Logic separate from UI.** All chat behaviour lives in `packages/chat-core`; components only render state.
3. **Theme through tokens.** Components never hard-code brand colours; they read CSS variables.
4. **One component, many surfaces.** The same `ChatWindow` runs in the iframe, the React package, the dashboard preview and the mobile WebView.
5. **Fast by default.** Tiny loader, lazy iframe, streamed text, no layout shift.

## 2. Package structure

```
packages/ui/src/
  chat/        ChatLauncher, ChatWindow, ChatHeader, MessageList, MessageBubble,
               SourceChips, Composer, SuggestedQuestions, TypingIndicator,
               FeedbackButtons, EmptyState, ErrorState
  dashboard/   PageHeader, DataTable, StatCard, FileDropzone, ColorField, ...
  primitives/  Button, Input, Textarea, Dialog, Sheet, Tooltip (shadcn/Radix based)
  index.ts
```

## 3. Design tokens

Defined in `packages/theme/tokens.css`; brand values overridden per tenant at runtime.

```css
:root {
  --yb-brand: #4F46E5;        --yb-brand-fg: #FFFFFF;
  --yb-header-bg: var(--yb-brand); --yb-header-fg: var(--yb-brand-fg);
  --yb-bg: #FFFFFF;           --yb-surface: #F6F7F9;
  --yb-text: #111827;         --yb-text-muted: #6B7280;
  --yb-border: #E5E7EB;
  --yb-radius: 16px;          --yb-radius-sm: 8px;
  --yb-space-1: 4px; --yb-space-2: 8px; --yb-space-3: 12px; --yb-space-4: 16px; --yb-space-6: 24px;
  --yb-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
[data-mode="dark"] {
  --yb-bg: #0F1115; --yb-surface: #1A1D23; --yb-text: #F3F4F6; --yb-text-muted: #9CA3AF; --yb-border: #2A2E36;
}
```

Tailwind preset maps these: `bg-brand`, `text-brand-fg`, `rounded-yb`, etc.

## 4. Component rules

- Variants via `cva` (`size`, `variant`, `state`), never copy-pasted components.
- Props are typed and documented; no component reads global state directly.
- Every component has a Storybook story with light, dark and two brand colours.
- No component exceeds ~200 lines; split into sub-components.
- Text strings come from `i18n` dictionaries (English now; Hindi-ready).

```tsx
// Example: Composer uses chat-core, renders nothing brand-specific
export function Composer() {
  const { send, isStreaming, stop } = useChat();
  ...
}
```

## 5. Chat window layout

| Screen | Layout |
| --- | --- |
| < 640 px | Full-screen sheet: `height: 100dvh`, `padding: env(safe-area-inset-*)` |
| ≥ 640 px | Floating panel 380 × min(600px, 100dvh − 96px), anchored to launcher side |
| Mobile WebView | Always full-screen layout; close sends `yourbot:close` to the host app |

## 6. Mobile checklist

- [ ] Input font-size ≥ 16 px (prevents iOS zoom)
- [ ] Composer stays above the keyboard (`visualViewport` resize listener)
- [ ] Touch targets ≥ 44 × 44 px, 8 px spacing between them
- [ ] Send and close reachable with the thumb
- [ ] Message list scrolls, page behind does not (`overscroll-behavior: contain`, body scroll lock)
- [ ] Android back button closes the chat (history state / host message)
- [ ] Works on a low-end Android (2 GB RAM) over 4G
- [ ] No horizontal scrolling at 320 px

## 7. Performance budgets

| Item | Budget |
| --- | --- |
| `widget.js` | ≤ 15 KB gzipped, no dependencies |
| `/embed` first load JS | ≤ 120 KB gzipped |
| Iframe load | Only on first launcher tap (preconnect on hover/touchstart) |
| Time to first token | < 1.5 s p75 |
| Long lists | Virtualise after 50 messages |
| Layout shift | CLS 0 on host page (launcher is `position: fixed`) |

## 8. Accessibility (WCAG 2.1 AA)

- Launcher: `<button aria-label="Open chat">`, visible focus ring.
- Chat dialog: `role="dialog"`, `aria-modal`, focus trapped while open, Esc closes, focus returns to launcher.
- New assistant messages announced via `aria-live="polite"`.
- Contrast ≥ 4.5:1 for text (auto-checked for brand colours).
- Respect `prefers-reduced-motion`.

## 9. Message rendering

- Markdown subset: paragraphs, lists, bold, links, inline code, tables. Rendered with a sanitiser — no raw HTML.
- Links open in a new tab with `rel="noopener noreferrer"`.
- Sources shown as chips under the answer; tap opens the source.
- Streaming text appends without re-rendering earlier messages.

## 10. Dashboard

- Mobile-first: bottom tab bar under 768 px, sidebar above.
- Tables become card lists under 640 px.
- Every async action shows loading, success and error states.
- Empty states explain the next step ("Upload your first document").
