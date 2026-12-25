# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- `apps/web/Dockerfile`: the web app as a standalone Docker image with a health check, for self-hosting instead of Vercel (`docs/DEPLOYMENT.md`).
- `docs/GO_LIVE.md`: step-by-step guide to setting up production and taking a client live, with troubleshooting and a checklist.
- Public docs at `/docs`: integration guide, API reference (public and server endpoints) and the admin panel example, built from the Markdown in the repository; linked from the home page and the Install page.
- Operations (Phase 6): `GET /api/health` for uptime monitors (database, Redis, worker backlog); per-workspace daily spend alert to `ALERT_WEBHOOK_URL` (`DAILY_SPEND_ALERT_USD`, default $5); weekly encrypted database backup workflow and a restore drill in `docs/DEPLOYMENT.md`.
- Install page: **Stop now** switches off an old key during its 24-hour grace period (for a leaked secret).
- Roles (Phase 5): signed user tokens (`X-YourBot-User`, HS256 with the key's secret, ≤ 1 h) map `student`/`admin` to their content; invalid tokens fall back to public; requests without an `Origin` (mobile, server) need a valid token; conversations are bound to the role and user that started them.
- `examples/admin-panel`: dependency-free Node example that signs an admin token and embeds the widget.
- `POST /api/v1/feedback` and thumbs up/down under each answer in the widget (`ChatClient.rate()`, `useChat().rate`).
- Dashboard Conversations page: search, filters (couldn't answer, rated helpful / not helpful, user type), paging, full transcript with sources, ratings and comments.
- Dashboard Analytics page: questions, answer rate, conversations and ratings for 7/30/90 days; questions-per-day chart with a table view; top questions; unanswered questions with CSV export (`GET /api/dashboard/analytics/unanswered`).
- Usage card (questions this month against the plan limit, reset date) on Overview and Analytics.

- Widget (Phase 4): `widget.js` loader (3.9 KB gzipped, no dependencies) draws the branded launcher in a shadow root, loads the chat iframe on first tap, full screen under 640 px, Esc and Android back close it, JS API `open/close/toggle/ask/setUserToken/on`, pre-load call queue.
- `/embed` chat page: branding as CSS variables, light/dark/auto, keyboard-aware height, host messaging (parent page, React Native, Flutter); only the key's allowed domains may frame it (`frame-ancestors`).
- `@yourbot/ui`: ChatWindow, ChatHeader, ChatLauncher, MessageList, Composer, source chips; safe Markdown subset rendered to React elements (no HTML strings).
- `@yourbot/react`: `<ChatWidget publicKey … />` reusing the loader.
- Branding page: colours with automatic text colour and contrast warning, launcher icon/upload/position/offset/label, logo, name, subtitle, theme, corners, welcome message, suggested questions, phone/desktop live preview, publish/discard/reset.
- `GET/PUT /api/dashboard/branding`, `POST /api/dashboard/branding/upload` (PNG/WebP/SVG ≤ 200 KB re-encoded to PNG), `/assets/…` for branding images.
- Install page snippets for HTML, WordPress, React, React Native and Flutter.
- Chat engine (Phase 3): `POST /api/v1/chat` streams answers as SSE (`meta`, `delta`, `sources`, `done`, `error`); hybrid retrieval (vector + full text, reciprocal rank fusion) filtered by tenant and audience in SQL; follow-up questions rewritten into standalone queries; relevance threshold with an honest "I don't have that information" reply that skips the model; numbered citations turned into sources; messages and daily usage saved; monthly quota.
- Rate limits on chat: 60/min per public key, 15/min per IP (Redis), `429` with `Retry-After`.
- `@yourbot/ai`: Claude Haiku 5.5 answer model (streaming, `effort: low`, refusal handling) and an offline extractive stand-in for development without `ANTHROPIC_API_KEY` (refused in production).
- `@yourbot/chat-core`: headless `ChatClient` (SSE parsing, retries on network/5xx, stop, conversation id) and React `useChat()`.
- Dashboard Playground: ask as a public visitor, student or admin; streamed answers with source chips; `POST /api/dashboard/playground`.
- `pnpm eval <file.jsonl> --tenant <id>`: runs eval questions through retrieval + answering and checks the 85% / 95% release gate; sample in `evals/example.jsonl`.
- Knowledge base (Phase 2): upload PDF/DOCX/CSV/TXT/MD with drag and drop and progress, website crawl, FAQ editor, audience per document, live status, re-sync and delete.
- Dashboard API: `POST /api/dashboard/uploads`, `GET/POST /api/dashboard/documents`, `PATCH/DELETE /api/dashboard/documents/:id`, `POST /api/dashboard/crawl`.
- `@yourbot/storage` (local dev driver + S3/R2 presigned uploads), `@yourbot/jobs` (shared BullMQ queue contract), `@yourbot/ai` (Voyage embeddings in batches of 128).
- Worker ingestion: extractors (PDF, DOCX, CSV, HTML, Markdown, FAQ), heading-aware chunker, embeddings, atomic chunk replacement, skip on unchanged content, 3 retries then a readable failure reason.
- Crawler: same site, depth 2, 200 pages, robots.txt, 1 request/second, SSRF guard (private/metadata IPs blocked at connect time and on every redirect).
- `chunks.source_url` column; `deleteTenant` repository function.
- OCR for scanned PDF pages (Tesseract, bundled English data), only on pages without a text layer; 60-page limit.
- Worker Docker image (`apps/worker/Dockerfile`), VPS compose file (`deploy/worker/compose.yml`), image build in CI.
- Turborepo + pnpm monorepo: `apps/web`, `apps/worker`, `packages/{config,theme,db}`; Docker Compose for local Postgres (pgvector) + Redis; GitHub Actions CI.
- `@yourbot/theme`: `BrandingSchema` (zod), contrast helpers, `brandingToCssVars`, `--yb-*` tokens.
- `@yourbot/db`: Drizzle schema for all MVP tables, HNSW/GIN indexes, Row-Level Security on every tenant table, least-privilege `yourbot_app` role, tenant-scoped repositories and a cross-tenant isolation test suite.
- Web: Next.js 15 + Tailwind v4 + shadcn/Radix + Motion + GSAP; landing page; Auth.js sign-in (Google, dev-only email login) with workspace created on first sign-in; mobile-first dashboard shell; Install page (public key, allowed domains, key rotation with 24 h grace, secret shown once, snippets).
- `GET /api/v1/widget-config` with key, revocation and origin checks.
- Worker: BullMQ `ingest` queue skeleton.
- Project documentation: PRD, architecture, database, API, widget integration, branding, UI guidelines, RAG pipeline, security, deployment, testing, roadmap.

### Changed
- API keys now also store an encrypted copy of the secret key so user tokens can be verified. Keys created earlier must be rotated once to use user tokens.
- Shared request authentication for `/api/v1/chat` and `/api/v1/feedback`.

### Fixed
- Accessibility: labels on branding image uploads, keyboard-scrollable code snippets, a valid chart structure on Analytics, a main heading on the login page, typing dots stop pulsing when reduced motion is on.
- Chat box is read-only for the moment before the chat page has loaded, so text typed then is no longer wiped (slow phones).
- Security review fixes: chats stopped mid-answer are now metered; the worker re-checks file size and refuses `.docx` files that unpack to more than 200 MB; concurrent key rotations can no longer leave a key that never expires; wildcard domains no longer match other ports.
- Re-syncing skipped re-embedding after a change of embedding model; the model is now part of the content hash.
- Chunker nested sibling headings under each other when a document skipped a heading level.
- PDF lines that wrap mid-sentence were sometimes detected as headings.
- Local storage path crashed routes under the Next.js bundler.
- Worker crashed on start: BullMQ 6 needs an `ioredis` client instance in ESM.
- A tenant could attach messages to another tenant's conversation id (foreign-key checks ignore RLS); saving a turn now checks ownership first.

## [0.1.0] - YYYY-MM-DD
### Added
- Monorepo setup, CI, database schema (Phase 0–1)
