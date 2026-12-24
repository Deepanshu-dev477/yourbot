# Architecture

## 1. Overview

One Next.js application serves every tenant and every surface. A separate Node worker handles slow document processing. All tenant data lives in one Postgres database with pgvector, separated by `tenant_id`.

```
 Website      React app      Mobile app (WebView)      Admin panel (+JWT)
    │             │                  │                        │
    └─────────────┴────── Embed layer ───────────────────────┘
                  widget.js launcher  +  /embed chat iframe
                                 │
                        Chat API (Next.js / Vercel)
                     authenticate → retrieve → stream
                        │                     │
            Postgres + pgvector          LLM (Claude Haiku)
                        ▲
                Ingestion worker (BullMQ)
                        ▲
               Client dashboard (upload, branding, keys)
```

## 2. Components

| Component | Location | Responsibility |
| --- | --- | --- |
| Dashboard | `apps/web/app/(dashboard)` | Tenant admin UI: knowledge base, branding, install, conversations, analytics, settings |
| Public API | `apps/web/app/api/v1` | Chat, widget config, feedback — authenticated by public key |
| Dashboard API | `apps/web/app/api/dashboard` | CRUD for tenant data — authenticated by session |
| Embed page | `apps/web/app/embed` | Hosted chat UI loaded inside the widget iframe or WebView |
| Widget loader | `packages/widget-loader` | `widget.js`: draws launcher, opens iframe, passes user token |
| Chat core | `packages/chat-core` | Framework-free `ChatClient` + React `useChat()` hook |
| UI library | `packages/ui` | Themeable components driven by CSS variables |
| Worker | `apps/worker` | Parse, chunk, embed, crawl; runs BullMQ jobs |
| Database | Neon Postgres + pgvector | Tenants, keys, documents, chunks, conversations |
| Queue / rate limit | Upstash Redis | BullMQ queues, per-key rate limits, short caches |
| Object storage | Vercel Blob / R2 | Original uploads, logos, launcher icons |

## 3. Request flow: a chat message

1. User types in the widget → `chat-core` sends `POST /api/v1/chat` with `publicKey`, `conversationId`, `message` and optional `userToken`.
2. API validates the key, checks the `Origin` against the tenant's allowed domains, and applies the rate limit.
3. If a `userToken` is present, it is verified with the tenant's secret; role → allowed audiences.
4. The question is embedded (Voyage) and searched against `chunks` filtered by `tenant_id` and audience (vector + full-text, merged).
5. Top 6 chunks + last 6 messages + system prompt are sent to the LLM.
6. The answer streams back over Server-Sent Events; sources are sent in a final event.
7. Question, answer, sources and latency are saved to `messages`.

## 4. Data flow: ingestion

1. Client uploads a file or URL in the dashboard → file stored in object storage → `documents` row (`queued`) → job added to BullMQ.
2. Worker extracts text, splits into chunks (500–800 tokens, 15% overlap, heading path kept), embeds in batches, inserts `chunks`.
3. Document status moves `queued → processing → ready | failed` and is shown live in the dashboard.

See [RAG_PIPELINE.md](RAG_PIPELINE.md) for details.

## 5. Surfaces

| Surface | Integration | Auth |
| --- | --- | --- |
| Website / WordPress | `<script src=".../v1/widget.js" data-key="pk_…">` | Public key + origin |
| React / Next.js app | `<ChatWidget publicKey="pk_…" />` | Public key + origin, optional user token |
| Mobile app | WebView → `/embed?key=pk_…&token=…` | Public key + signed user token |
| Admin panel | Script tag + `data-user-token` | Signed JWT with `role: admin` |

## 6. Key design decisions

| Decision | Reason |
| --- | --- |
| Single multi-tenant database with `tenant_id` + RLS | Cheapest and simplest at MVP scale; isolation enforced twice |
| pgvector instead of a separate vector DB | One system to run; fine to millions of chunks |
| Iframe for the chat window | Client CSS/JS cannot break it, and it cannot break theirs |
| Launcher drawn by loader, not iframe | Button appears instantly; iframe loads only on demand |
| Headless `chat-core` | One logic layer for web, React package, WebView and future native SDK |
| Worker outside Vercel | Long jobs exceed serverless time limits |
| RAG, no fine-tuning | Content updates apply immediately; far cheaper |

## 7. Scaling path

| Stage | Change |
| --- | --- |
| > 5M chunks | Move hot tenants to dedicated pgvector indexes or partitions |
| High chat volume | Neon read replica for retrieval; cache frequent questions in Redis |
| Heavy ingestion | Scale worker horizontally (more BullMQ consumers) |
| Enterprise clients | Optional dedicated database per tenant, India-only region |
