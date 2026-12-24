# YourBot — Embeddable AI Chatbot Platform

> Replace "YourBot" / `yourbot` with your product name across the repo before launch.

YourBot is a multi-tenant AI chatbot that any organisation can embed on its **website, web app, mobile app or admin panel**. Each client uploads its own knowledge base (website pages, app help, course curriculum, admin guides) and the bot answers **only from that client's content**, with source citations.

## Features (MVP)

- Client (tenant) signup, public/secret API keys, domain allowlist
- Knowledge base: PDF / DOCX / CSV / TXT upload, URL crawl, manual FAQs
- Retrieval-augmented answers (RAG) with streaming and citations
- One-line embeddable widget with client branding (icon, colours, header logo, bot name)
- Role-based answers: `public`, `student`, `admin`
- React package `@yourbot/react`, mobile WebView integration
- Conversation logs, feedback, unanswered-question report, analytics

Out of scope for the MVP: desktop app, native mobile SDK, fine-tuning, live-agent handoff.

## Tech stack

| Layer | Choice |
| --- | --- |
| App + API | Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui |
| Database | Postgres + pgvector (Neon), Drizzle ORM |
| Jobs | BullMQ on Upstash Redis, Node worker |
| AI | Claude Haiku 5.5 (answers), Voyage `voyage-4-lite` (embeddings) |
| Auth | Auth.js (dashboard), API keys + signed JWT (widget) |
| Storage | Vercel Blob or Cloudflare R2 |
| Hosting | Vercel (web), DigitalOcean Bangalore VPS (worker) |
| Monitoring | Sentry, Better Stack |

## Repository layout

```
apps/
  web/              Next.js: dashboard, API routes, /embed chat page
  worker/           Ingestion worker (parse, chunk, embed)
packages/
  chat-core/        Headless chat client + useChat() hook (shared by every surface)
  ui/               Shared, themeable React components
  theme/            Design tokens + branding schema (zod)
  widget-loader/    Vanilla widget.js (<15 KB)
  react/            @yourbot/react — <ChatWidget />
  db/               Drizzle schema, migrations (RLS), tenant-scoped repositories
  storage/          Object storage: local (dev) or S3/R2 with presigned uploads
  jobs/             Queue contract shared by web and worker
  ai/               Embeddings (Voyage)
  config/           Shared tsconfig, eslint
docs/               Product and engineering documentation
```

## Quick start

Prerequisites: Node.js 20+, pnpm 12+, Docker (for local Postgres + pgvector and Redis) or Neon + Upstash, Anthropic and Voyage API keys (from Phase 3).

```bash
git clone <repo-url> yourbot && cd yourbot
pnpm install
cp .env.example .env          # set AUTH_SECRET and API_KEY_PEPPER (see docs/DEPLOYMENT.md)
pnpm db:up                    # local Postgres + pgvector and Redis (Docker)
pnpm db:migrate               # tables, indexes, RLS, app role grants
pnpm dev                      # web on :3000, worker in watch mode
```

Open http://localhost:3000/login. In development any email signs in (dev login) and creates a workspace on first use; set `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` for Google. Then visit **Install** to add your domain and copy the snippet.

## Common scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Run web + worker in watch mode |
| `pnpm build` | Build all apps and packages |
| `pnpm lint` / `pnpm typecheck` | Static checks |
| `pnpm test` | Unit + integration tests (Vitest) |
| `pnpm test:e2e` | Playwright end-to-end tests |
| `pnpm db:migrate` / `pnpm db:studio` | Database migrations / browser |
| `pnpm eval` | Run answer-quality evaluation sets |

## Documentation

| Doc | Purpose |
| --- | --- |
| [docs/PRD.md](docs/PRD.md) | Product requirements, users, scope |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design and data flow |
| [docs/DATABASE.md](docs/DATABASE.md) | Schema, indexes, tenant isolation |
| [docs/API.md](docs/API.md) | Public and dashboard API reference |
| [docs/WIDGET_INTEGRATION.md](docs/WIDGET_INTEGRATION.md) | Embedding on web, React, mobile, admin panel |
| [docs/BRANDING.md](docs/BRANDING.md) | Client customisation: icon, colours, header |
| [docs/UI_GUIDELINES.md](docs/UI_GUIDELINES.md) | Mobile-first, reusable UI rules |
| [docs/RAG_PIPELINE.md](docs/RAG_PIPELINE.md) | Ingestion, chunking, retrieval, prompting |
| [docs/SECURITY.md](docs/SECURITY.md) | Keys, roles, isolation, threat model |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Environments, env vars, hosting, costs |
| [docs/GO_LIVE.md](docs/GO_LIVE.md) | Step-by-step: production setup and taking a client live |
| [docs/TESTING.md](docs/TESTING.md) | Test strategy and quality gates |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 10-week phased build plan with tasks |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Workflow, coding standards, PR rules |
| [CLAUDE.md](CLAUDE.md) | Context for AI coding assistants |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
