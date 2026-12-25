# Deployment and Environments

> For the order to do things in, follow [GO_LIVE.md](GO_LIVE.md). This page is the reference behind it.

## 1. Environments

| Env | Web | Worker | Database | Purpose |
| --- | --- | --- | --- | --- |
| Local | `pnpm dev` | `pnpm dev` | Neon dev branch or Docker Postgres + pgvector | Development |
| Preview | Vercel preview per PR | Shared staging worker | Neon branch per PR | Review |
| Staging | `staging.yourbot.com` | Staging VPS | Neon `staging` branch | Pilot testing |
| Production | `app.yourbot.com`, `api.yourbot.com`, `cdn.yourbot.com` | Production VPS (Bangalore) | Neon `main` | Clients |

## 2. Hosting

| Component | Service |
| --- | --- |
| Next.js app, API, `/embed`, `widget.js` | Vercel Pro |
| Postgres + pgvector | Neon (Launch plan, usage-based) |
| Redis (queue, rate limit) | Upstash (fixed plan when BullMQ is live) |
| Worker | DigitalOcean droplet, Bangalore, Docker + PM2 or systemd |
| File storage | Vercel Blob or Cloudflare R2 |
| Email | Resend or AWS SES |
| Monitoring | Sentry (errors), Better Stack (uptime + logs) |

### Web app in Docker (instead of Vercel)

`apps/web/Dockerfile` builds the web app (dashboard, API, `/embed`, `/docs`, `/v1/widget.js`) as a
standalone Next.js server, for self-hosting on a VPS. Put it behind a reverse proxy that serves HTTPS
(Caddy, Nginx or a load balancer) for both the app and CDN domains.

```bash
# build from the repo root; the URLs are baked into widget.js
docker build -f apps/web/Dockerfile -t yourbot-web:<sha> \
  --build-arg YB_APP_URL=https://app.yourbot.com --build-arg YB_API_URL=https://app.yourbot.com .
# run with the same settings as Vercel (docs/GO_LIVE.md step 7), in /etc/yourbot/web.env
docker run -d --name yourbot-web --restart unless-stopped -p 3000:3000 \
  --env-file /etc/yourbot/web.env yourbot-web:<sha>
```

- The image sets `AUTH_TRUST_HOST=true`, which Auth.js needs outside Vercel. Only expose port 3000 through your proxy, so the `Host` header it trusts is always yours.
- The image has a health check on `/api/health`; `docker ps` shows `healthy` once the database and Redis respond.
- `next.config.ts` turns on standalone output only when `NEXT_OUTPUT=standalone`, so Vercel builds are unchanged.
- It has its own ignore file (`apps/web/Dockerfile.dockerignore`), because the root `.dockerignore` is for the worker.

### Worker on the VPS

The worker ships as a Docker image (`apps/worker/Dockerfile`, built from the repo root; CI builds it on every PR).

```bash
# once, on the droplet
sudo mkdir -p /etc/yourbot && sudo nano /etc/yourbot/worker.env   # DATABASE_URL, REDIS_URL, S3_*, VOYAGE_API_KEY, …
# each deploy
docker build -f apps/worker/Dockerfile -t ghcr.io/yourbot/worker:<sha> .   # or pull from the registry
WORKER_IMAGE=ghcr.io/yourbot/worker:<sha> docker compose -f deploy/worker/compose.yml up -d
docker compose -f deploy/worker/compose.yml logs -f worker   # expect: [worker] listening on "ingest"
```

- Size the droplet for OCR: 2 GB RAM minimum (limit set in `deploy/worker/compose.yml`).
- `SIGTERM` lets in-flight jobs finish (60 s grace); jobs left unfinished are retried by BullMQ.
- `STORAGE_DRIVER=local` and the offline embedder are refused when `NODE_ENV=production`.

## 3. Environment variables (`.env.example`)

```bash
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_CDN_URL=http://localhost:3000
AUTH_SECRET=                      # openssl rand -base64 32
AUTH_GOOGLE_ID=
AUTH_GOOGLE_SECRET=

# Database
DATABASE_URL=postgres://...       # pooled
DATABASE_URL_UNPOOLED=postgres://...  # migrations

# Redis
REDIS_URL=rediss://...            # BullMQ
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=         # rate limiting

# AI
ANTHROPIC_API_KEY=
LLM_MODEL=claude-haiku-5-5
VOYAGE_API_KEY=
EMBEDDING_MODEL=voyage-4-lite

# Storage
STORAGE_DRIVER=s3                 # "local" is dev-only and refused in production
S3_ENDPOINT=                      # https://<account>.r2.cloudflarestorage.com
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_REGION=auto

# Security
API_KEY_PEPPER=                   # random 32 bytes

# Monitoring
SENTRY_DSN=
```

Browsers upload documents straight to the bucket with presigned `PUT` URLs, so the bucket needs a CORS
rule allowing `PUT` with a `Content-Type` header from the dashboard origin (`app.yourbot.com`).

Never commit `.env`. Production secrets live in Vercel and on the worker host only.

## 4. CI/CD (GitHub Actions)

On every pull request:

1. `pnpm install --frozen-lockfile`
2. `pnpm lint && pnpm typecheck`
3. `pnpm test` (unit + integration against a Neon branch)
4. Build all packages
5. Vercel preview deploy; Playwright smoke tests against the preview

On merge to `main`:

1. Run DB migrations (`pnpm db:migrate`) against production
2. Vercel production deploy
3. Build and push worker Docker image → deploy to VPS (SSH action) → health check
4. Publish `widget.js` under `/v1/` (immutable assets with hashed chunks; loader cached 5 min)

## 5. Release checklist

- [ ] Migrations are backward compatible (expand → migrate → contract)
- [ ] Eval suite passes (≥ 85% correct)
- [ ] `widget.js` size ≤ 15 KB gzipped
- [ ] CHANGELOG updated
- [ ] Rollback plan noted (Vercel instant rollback; previous worker image tag)

## 6. Monthly cost estimate

| Stage | Scale | Estimated total |
| --- | --- | --- |
| Pilot | 1–3 clients, ~10k questions | $25–60 |
| Early customers | 10–50 clients, ~100k questions | $140–190 |
| Growth | 100+ clients, ~1M questions | $700–1,000 |

Based on December 2026 list prices (Vercel Pro $20/seat, Neon usage-based, Claude Haiku 5.5 $0.10/$0.50 per million tokens, Voyage `voyage-4-lite` $0.02 per million tokens). Recheck before budgeting.

## 7. Operations

### Uptime

`GET /api/health` answers `200` with `{"status":"ok"|"degraded", "database", "redis", "worker"}` when Postgres
and Redis respond, and `503` (`"down"`) when either doesn't. `degraded` means ingestion is stuck (no worker
connected, or more than 100 jobs waiting) while chat still works. It shows no tenant data.

In Better Stack, add two monitors on `https://<app>/api/health`, every 1 minute:

1. **Status code** is 200 → pages on-call when down.
2. **Keyword** `"status":"ok"` → notifies (no page) when degraded, e.g. the VPS worker stopped.

### Alerts

| Alert | Where it comes from |
| --- | --- |
| App down / worker stuck | Better Stack monitors above |
| Spend per workspace | The app: when a workspace's estimated AI cost today passes `DAILY_SPEND_ALERT_USD` (default `5`), it posts once that day to `ALERT_WEBHOOK_URL` (`{"text": …}`: Slack, Discord `/slack` or Better Stack webhooks). Estimated from stored token counts at Haiku 5.5 prices |
| Total spend | Provider consoles: set a monthly **spend limit** and email alerts at 50% / 80% in the Anthropic Console (Settings → Limits) and the Voyage dashboard. These are the hard stop; the app alert is the early warning |
| Errors, latency | Sentry (`SENTRY_DSN`; not wired into the app yet): error rate > 2%, p75 first-token > 3 s |

Without `ALERT_WEBHOOK_URL`, alerts are only written to the logs as `[alert] …`.

### Backups

- **Neon point-in-time restore** (7 days on the Launch plan) for mistakes: Neon console → Branches → Restore.
- **Weekly encrypted dump** (`.github/workflows/backup.yml`, Sundays 03:00 IST, or run it by hand from the
  Actions tab). It writes `db/yourbot-<time>.dump.gpg` to a separate bucket. Repository secrets:
  `BACKUP_DATABASE_URL` (owner role, unpooled), `BACKUP_PASSPHRASE` (store it in the team password manager too:
  without it the dumps are useless), `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_ENDPOINT`,
  `BACKUP_S3_BUCKET`. Use a bucket other than the uploads bucket, with a lifecycle rule deleting objects after 90 days,
  and a token that can only write to it.
- Uploaded files in R2 are the originals of every document; the database can be rebuilt from them by re-syncing,
  so R2 needs no separate backup beyond keeping its bucket out of reach of the app's delete permissions later.

### Restore drill (monthly)

```bash
aws s3 cp s3://$BUCKET/db/<file>.dump.gpg . --endpoint-url $ENDPOINT
gpg --decrypt <file>.dump.gpg > restore.dump          # asks for BACKUP_PASSPHRASE
createdb yourbot_restore                              # or a fresh Neon branch
psql yourbot_restore -c "create extension if not exists vector"
pg_restore --no-owner -d yourbot_restore restore.dump
psql yourbot_restore -c "select count(*) from tenants; select count(*) from chunks;"
rm restore.dump
```

Write the date and row counts in the ops log. A restore that hasn't been tested doesn't count as a backup.

### Incidents

Status page on Better Stack; post-mortem for any outage > 30 min.
