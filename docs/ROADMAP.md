# Roadmap — 10-Week MVP Build Plan

Team: 1 full-stack/backend developer (**BE**), 1 frontend/mobile developer (**FE**), founder/product part-time (**PM**).
Tick items as they're done. Each phase ends with its "Done when" checks.

## Milestones

| Milestone | End of week | Proof |
| --- | --- | --- |
| Keys working | 2 | Client signs up, gets install snippet |
| Content searchable | 4 | Uploaded syllabus returns correct passages |
| Bot answers | 6 | ≥ 85% eval questions correct |
| Widget live | 7 | Branded widget on a test website |
| Roles + analytics | 8 | Admin-only answers hidden from students |
| Pilot launch | 10 | 2–3 clients live on web and mobile |

---

## Phase 0 — Project setup (week 1, days 1–3)

- [x] BE: Turborepo + pnpm monorepo (`apps/web`, `apps/worker`, `packages/*`)
- [x] BE: Shared tsconfig / ESLint / Prettier in `packages/config`
- [x] FE: Next.js 15 App Router + Tailwind + shadcn/ui
- [ ] BE: Neon project (local Docker pgvector + Drizzle migrations done)
- [ ] BE: Upstash Redis, Vercel project, Sentry
- [x] BE: GitHub Actions (lint, typecheck, test)
- [x] BE: `.env.example`, README

**Done when:** `pnpm dev` works; merge to `main` deploys; migrations run in CI.

## Phase 1 — Tenants, auth, API keys (weeks 1–2)

- [x] BE: Core tables (see `DATABASE.md`)
- [ ] BE: Auth.js login (Google + dev login done; email magic link pending)
- [x] BE: Tenant creation on signup; key generation (secret shown once, hashed)
- [x] BE: Allowed-domains setting
- [x] BE: `authenticate()` middleware (key → tenant, origin check, chat rate limits per key/IP; secret-key limit comes with the server API)
- [x] BE: Row-Level Security + isolation tests
- [x] FE: Dashboard shell (mobile-first nav): Overview, Knowledge base, Branding, Install, Conversations, Settings
- [x] FE: Keys & Install page

**Done when:** signup → keys + snippet; bad key/origin rejected; isolation test passes.

## Phase 2 — Knowledge base ingestion (weeks 3–4)

- [x] FE: Upload UI (drag-drop, URL, FAQ editor), audience selector, status list
- [x] BE: Signed uploads to object storage; `documents` rows
- [ ] BE: BullMQ queue + worker on VPS (queue, worker and Docker image done; deploy to the droplet pending)
- [x] BE: Extractors: PDF (+OCR fallback), DOCX, CSV, HTML crawl (robots, depth 2, SSRF guard)
- [x] BE: Heading-aware chunker; structured rows → chunks
- [x] BE: Voyage embeddings in batches; HNSW index
- [x] BE: Status updates, retries, error messages; re-sync and delete

**Done when:** 50-page PDF searchable < 2 min; delete removes chunks; failures show reasons.

## Phase 3 — Chat engine (weeks 5–6)

- [x] FE: `packages/chat-core` — `ChatClient` (send, SSE stream, retry, stop) + `useChat()`
- [x] BE: `POST /api/v1/chat` — auth, query rewrite, hybrid retrieval, prompt, stream
- [x] BE: Sources event; `answered` flag; message logging; usage counters
- [x] BE: Relevance threshold + "I don't know" fallback
- [x] FE: Dashboard Playground page
- [ ] PM: 30–50 eval questions per pilot client; BE: `pnpm eval` ✓ (runner done, questions pending)

**Done when:** first token < 1.5 s; ≥ 85% evals correct; honest refusals.

## Phase 4 — Widget and client branding (week 7)

- [x] FE: `packages/ui` chat components (CSS-variable themed) — Storybook not set up yet
- [x] FE: `/embed` page (branding → CSS vars)
- [x] FE: `widget.js` loader (< 15 KB): config fetch, launcher, lazy iframe, JS API
- [x] BE: `GET /api/v1/widget-config` with CDN caching (no purge: `s-maxage=60` makes changes live within a minute)
- [x] FE: Branding page: launcher icon/colour/position/offset/label, header logo/name/subtitle/colour, primary colour, mode, radius, welcome, suggested questions, live preview (phone/desktop), Publish
- [x] BE: Icon/logo upload: type/size checks, resize, SVG rasterised to PNG
- [x] FE: Contrast auto-text + warning
- [x] FE: Mobile rules (full-screen < 640 px, safe areas, keyboard, 44 px targets) — real iPhone / low-end Android check pending
- [x] FE: `@yourbot/react` package
- [x] FE: Install page snippets (HTML, WordPress, React, WebView)

**Done when:** works on HTML, WordPress, Next.js; branding live in ~1 min; passes iPhone + low-end Android checks.

## Phase 5 — Roles, admin panel mode, analytics (week 8)

- [x] BE: Signed user tokens (JWT HS256 with secret key); role → audiences
- [x] BE: Admin panel integration docs + example
- [x] FE: Thumbs up/down
- [x] FE: Conversations page (search, filters, transcript)
- [x] FE: Analytics page (daily questions, answer rate, top + unanswered questions, export)
- [x] BE: Monthly usage metering + quota check (usage card on Overview and Analytics)

**Done when:** student never gets admin chunks (test); unanswered list exportable; usage matches logs.

## Phase 6 — Mobile, hardening, pilot launch (weeks 9–10)

- [ ] FE: React Native WebView demo app; Flutter/native WebView guides
- [ ] FE: Android back button, keyboard, safe areas, low-end device testing
- [x] BE: Security review (keys, origins, uploads, SSRF, prompt injection) — results in SECURITY.md §5
- [ ] BE: k6 load test (50 concurrent chats/tenant) — script ready (`loadtest/chat.js`); needs a staging deploy to run
- [x] FE: Accessibility pass (axe WCAG 2.1 AA: no violations on dashboard, login and chat at 1280 and 360 px; screen reader check on real devices still to do)
- [x] BE: Backups, uptime monitoring, spend alerts (accounts and secrets still to be set up)
- [x] PM + FE: Public docs site (`/docs`, built from `docs/WIDGET_INTEGRATION.md`, `docs/API.md` and the admin panel example)
- [ ] PM: Onboard 2–3 pilot clients, weekly feedback

**Done when:** pilots live on web + mobile; no critical security issues; ≥ 80% positive feedback.

---

## After the MVP

1. Billing and plans (Razorpay / Stripe) with question limits
2. Hindi and regional languages
3. Native mobile SDK + REST `@yourbot/sdk`
4. Connectors: Google Drive, Notion, client LMS/ERP APIs
5. Human handoff (email / WhatsApp)
6. Desktop app support
7. Reranker, answer cache, per-tenant quality dashboards
