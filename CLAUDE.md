# CLAUDE.md — Context for AI coding assistants

## Project
YourBot: multi-tenant embeddable AI chatbot (RAG). Clients upload content; the bot answers only from it on websites, web apps, mobile apps (WebView) and admin panels. Desktop app is out of scope for the MVP.

## Stack
Next.js 15 App Router + TypeScript (strict) · Tailwind + shadcn/ui · Postgres + pgvector (Neon) via Drizzle · BullMQ on Upstash Redis · Claude Haiku 5.5 for answers · Voyage `voyage-4-lite` embeddings · Auth.js · Vitest + Playwright · Turborepo + pnpm.

## Layout
- `apps/web` — dashboard, `/api/v1` (public, key auth), `/api/dashboard` (session), `/embed` page
- `apps/worker` — ingestion jobs
- `packages/chat-core` — headless chat client + `useChat()`; all surfaces use it
- `packages/ui` — themeable components (CSS variables `--yb-*` only)
- `packages/theme` — tokens + `BrandingSchema` (zod)
- `packages/db` — Drizzle schema, migrations, repositories (`withTenant`)
- `packages/storage` — object storage (local dev / S3-R2), tenant-prefixed keys
- `packages/jobs` — BullMQ queue names + zod job payloads shared by web and worker
- `packages/ai` — embeddings (Voyage), later the LLM client
- `packages/widget-loader` — vanilla `widget.js`, no deps, ≤ 15 KB gzipped
- `packages/react` — `<ChatWidget />`
- `docs/` — read the relevant doc before changing an area. `WIDGET_INTEGRATION.md`, `API.md` (minus §4) and `examples/admin-panel/README.md` are published at `/docs`: write them for clients
- `loadtest/` — k6 load test (run against staging only)

## Commands
`pnpm db:up` · `pnpm dev` · `pnpm test` · `pnpm test:e2e` · `pnpm lint` · `pnpm typecheck` · `pnpm db:generate` · `pnpm db:migrate` · `pnpm eval`

## Rules (must follow)
1. Every DB query is scoped by `tenantId` through a repository function. Never bypass.
2. Roles come only from a verified JWT; retrieval filters audiences in SQL.
3. Validate all external input with zod.
4. Never expose secret keys or env secrets to client code.
5. UI: mobile first (360 px), tokens only, no hard-coded brand colours, 44 px touch targets, 16 px inputs.
6. `widget.js` must stay dependency-free and under budget.
7. Markdown in answers is sanitised; no raw HTML.
8. New tenant tables need RLS + an isolation test.
9. Update `docs/API.md` and `CHANGELOG.md` when public behaviour changes.
10. Keep changes small; add tests with every feature.
