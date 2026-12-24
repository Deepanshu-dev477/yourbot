# Testing Strategy

## 1. Test pyramid

| Level | Tool | What | Where |
| --- | --- | --- | --- |
| Unit | Vitest | Pure functions: chunking, contrast, schema, token parsing | `*.test.ts` next to source |
| Component | Vitest + Testing Library | `ui` components, `useChat` hook | `packages/ui`, `packages/chat-core` |
| Integration | Vitest + Neon branch | API routes, repositories, RLS, ingestion jobs | `apps/web/tests`, `apps/worker/tests` |
| End-to-end | Playwright | Signup → upload → branded widget → answer | `e2e/` |
| Visual | Storybook + Playwright screenshots | Chat UI at 360 / 768 / 1280 px, light/dark | CI |
| Answer quality | `pnpm eval` | RAG correctness per pilot client | `evals/` |
| Load | k6 | 50 concurrent chats per tenant | Before pilot |

## 2. Must-have tests

- [ ] Tenant A cannot read tenant B's documents, chunks, conversations (every repository)
- [ ] Student token never retrieves admin chunks
- [ ] Wrong origin → 403; revoked key → 401; rate limit → 429
- [ ] Invalid branding JSON rejected; SVG with `<script>` sanitised
- [ ] PDF, DOCX, CSV, URL ingestion produce chunks with heading paths
- [ ] Deleting a document deletes its chunks
- [ ] Chat streams `meta → delta… → sources → done`
- [ ] Out-of-scope question returns a refusal, `answered = false`
- [ ] Widget opens, sends, closes on iPhone Safari and Android Chrome (Playwright devices)
- [ ] Keyboard does not cover the composer on mobile viewports

## 3. Answer-quality evals

`evals/<tenant>.jsonl`:

```json
{"q": "What subjects are in BSc CS semester 3?", "role": "public", "mustInclude": ["Data Structures", "DBMS"], "mustNotInclude": []}
{"q": "What is the hostel fee?", "role": "public", "expectRefusal": true}
{"q": "How do I publish exam results?", "role": "student", "expectRefusal": true}
{"q": "How do I publish exam results?", "role": "admin", "mustInclude": ["Results", "Publish"]}
```

Gates: ≥ 85% correct answers, ≥ 95% correct refusals, 0 cross-role leaks.

## 3a. Load test (k6)

`loadtest/chat.js` holds 50 concurrent chats against one workspace for 2 minutes. Run it against **staging**
(every question is a real, billed model call; about $0.35 a run):

1. On staging set `RATE_LIMIT_CHAT_PER_KEY=2000` and `RATE_LIMIT_CHAT_PER_IP=2000`, otherwise the default
   limits (60 per key, 15 per IP per minute) turn most requests into `429`s.
2. Use a workspace with real content, and add the `ORIGIN` you pass to its key's allowed domains.
3. `k6 run -e BASE_URL=https://staging… -e KEY=pk_live_… -e ORIGIN=https://… loadtest/chat.js`
   (optional `-e QUESTIONS="q1|q2|…"`).

Pass: `chat_completed` > 99%, `http_req_failed` < 1%, p75 time to first byte < 1 s, p75 full answer < 8 s.
Watch Neon CPU, Redis commands and the Anthropic rate-limit headers while it runs.

Note: 50 concurrent chats is about 300–600 questions a minute, far above the default per-key limit of 60.
Before a pilot expects that much traffic (e.g. admission day), raise the limit for production too.

## 4. Manual QA before each release

- Real devices: one iPhone, one low-end Android (2 GB RAM), one desktop browser
- Install snippet on a plain HTML page, WordPress, and a Next.js app
- Change branding → verify on live test site within 2 minutes
- Screen reader pass (VoiceOver / TalkBack) on the widget

## 5. CI rules

- PRs cannot merge with failing tests, type errors or lint errors.
- Coverage target: 80% for `chat-core`, `theme`, retrieval and auth code.
- Flaky tests are fixed or quarantined within 2 days.
