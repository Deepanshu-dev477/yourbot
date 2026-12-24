# Go live: step-by-step

This guide takes YourBot from your laptop to a live chatbot on a client's website.

- **Part A** sets up production. You do it **once**.
- **Part B** onboards **each client**.
- **Part C** is what to watch after launch.

`DEPLOYMENT.md` has the background on each service. This guide is the order to do things in.

The examples use `yourbot.com` with these two addresses. Replace them with your own domain everywhere.

| Address | What it serves |
| --- | --- |
| `app.yourbot.com` | Dashboard and API |
| `cdn.yourbot.com` | `widget.js` and logos. Same Vercel project, second domain |

---

## Before you start

You need:

- [ ] A domain you control, with access to its DNS settings.
- [ ] The code on GitHub. Nothing is committed yet; run `git add -A`, `git commit` and push to a **private** repository. Check that `.env` is **not** in the commit (it's in `.gitignore`).
- [ ] A payment card. Most services below have free tiers, but Anthropic needs billing, and Voyage needs a card to lift its very low free rate limits.
- [ ] About half a day for Part A.

Keep every secret in a password manager as you create it. Never paste a secret into chat, email or a Git commit.

---

## Part A — Set up production (once)

### Step 1. Create the AI keys

1. **Anthropic** (answers):
   1. Go to console.anthropic.com and sign up.
   2. Open **Settings → Billing** and add credit.
   3. Open **Settings → Limits** and set a monthly spend limit, for example $50.
   4. Open **Settings → API Keys → Create Key**. Save it as `ANTHROPIC_API_KEY` (starts with `sk-ant-`).
2. **Voyage AI** (search):
   1. Go to dash.voyageai.com and sign up.
   2. Add a payment method. Without one, uploads fail with "too many requests". The first 200M tokens are still free.
   3. Create a key. Save it as `VOYAGE_API_KEY` (starts with `pa-`).

✅ **Check:** both keys are saved in your password manager.

### Step 2. Database (Neon)

1. Go to neon.tech and create a project.
   - **Region:** Asia Pacific (Singapore), the closest to India.
   - **Postgres version:** 16.
2. Open the **SQL Editor** and run these statements, in this order. Use your own long random password, and save it.
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   CREATE ROLE yourbot_app LOGIN PASSWORD '<long-random-password>' NOSUPERUSER NOBYPASSRLS;
   ```
   > ⚠️ Create the role **before** the migrations in step 4. The migrations give it its permissions only if it already exists. If you skip this, the app gets "permission denied" errors.
3. Under **Connection details**, copy two connection strings:
   - **`DATABASE_URL`:** the **pooled** string, edited to use `yourbot_app` and its password. The app uses this one, so the database's tenant isolation (RLS) applies to it.
   - **`DATABASE_URL_UNPOOLED`:** the **direct** (non-pooled) string, with the owner role Neon created. Only migrations use this one.
4. Run the migrations from your computer.
   1. Put the two URLs in a temporary file, for example `.env.production.local`. Don't commit it.
   2. Run:
      ```bash
      pnpm --filter @yourbot/db exec tsx --env-file=../../.env.production.local src/migrate.ts
      ```
   3. Delete the temporary file afterwards.

✅ **Check:** in Neon's **Tables** view you see `tenants`, `documents`, `chunks`, `conversations` and `messages`.

### Step 3. Redis (Upstash)

1. Go to upstash.com and create a **Redis** database.
   - **Region:** Mumbai (ap-south-1), or the nearest available.
   - **TLS:** on.
2. Copy the **`rediss://`** connection URL (note the double s). Save it as `REDIS_URL`.

The job queue and the rate limits both use this connection. You don't need the REST URL or the REST token.

### Step 4. File storage (Cloudflare R2)

1. In the Cloudflare dashboard, open **R2 → Create bucket**. Name it, for example, `yourbot-prod`.
2. Open **R2 → Manage API tokens → Create token**.
   - **Permission:** Object Read & Write.
   - **Scope:** this bucket only.
   - Save the access key ID, the secret and the endpoint (`https://<account-id>.r2.cloudflarestorage.com`).
3. In the bucket's **Settings → CORS policy**, paste the rule below. The dashboard uploads files straight to R2, so without it uploads fail with a CORS error in the browser.
   ```json
   [
     {
       "AllowedOrigins": ["https://app.yourbot.com"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["Content-Type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

Your storage settings are:
```
STORAGE_DRIVER=s3
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=yourbot-prod
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

### Step 5. Google sign-in

Production sign-in is **Google only**. Email magic links aren't built yet, and the development login is switched off in production.

1. Go to console.cloud.google.com and create a project.
2. Open **APIs & Services → OAuth consent screen**.
   - **User type:** External.
   - Fill in the app name, support email and logo.
   - Add `yourbot.com` as an authorised domain.
   - **Publish** the app, so it isn't stuck in "Testing".
3. Open **Credentials → Create credentials → OAuth client ID**.
   - **Type:** Web application.
   - **Authorised JavaScript origins:** `https://app.yourbot.com`
   - **Authorised redirect URI:** `https://app.yourbot.com/api/auth/callback/google`
4. Save the client ID as `AUTH_GOOGLE_ID` and the secret as `AUTH_GOOGLE_SECRET`.

> **Sign-up is open.** Anyone who signs in with Google gets their own empty workspace. They can't see other workspaces, but they do use your AI quota if they upload content and chat. Until invites or a sign-up allowlist exist, keep an eye on the workspace list.

### Step 6. Generate the app's own secrets

Run this twice, and save the outputs as `AUTH_SECRET` and `API_KEY_PEPPER`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

> ⚠️ **Never change `API_KEY_PEPPER` after launch.** Every client's API key would stop working, and so would their signed-in-user tokens.

### Step 7. Deploy the web app (Vercel)

1. Go to vercel.com, click **Add New → Project**, and import the GitHub repository.
2. Project settings:
   - **Framework:** Next.js
   - **Root directory:** `apps/web`
   - **Install command:** `pnpm install --frozen-lockfile`
   - **Build command:** `cd ../.. && pnpm turbo build --filter=@yourbot/web`

     This builds `widget.js` first and copies it into the app. The plain `next build` would leave `/v1/widget.js` missing.
   - **Region:** Mumbai (`bom1`), under **Settings → Functions**.
3. Add these under **Settings → Environment Variables → Production**:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_APP_URL` | `https://app.yourbot.com` |
   | `NEXT_PUBLIC_CDN_URL` | `https://cdn.yourbot.com` |
   | `YB_API_URL`, `YB_APP_URL` | both `https://app.yourbot.com`. Built into `widget.js`, so it calls the API and opens the chat on the app domain |
   | `AUTH_SECRET` | from step 6 |
   | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | from step 5 |
   | `DATABASE_URL` | pooled URL with `yourbot_app` (step 2) |
   | `DATABASE_URL_UNPOOLED` | direct URL with the owner role (step 2) |
   | `REDIS_URL` | `rediss://…` (step 3) |
   | `ANTHROPIC_API_KEY` | from step 1 |
   | `LLM_MODEL` | `claude-haiku-5-5` |
   | `VOYAGE_API_KEY` | from step 1 |
   | `EMBEDDING_MODEL` | `voyage-4-lite` |
   | `STORAGE_DRIVER` and the `S3_*` settings | from step 4 |
   | `API_KEY_PEPPER` | from step 6 |
   | `ALERT_WEBHOOK_URL` | optional: a Slack or Discord webhook for spend alerts |
   | `DAILY_SPEND_ALERT_USD` | `5`. You get an alert when one workspace spends more than this in a day |
   | `RATE_LIMIT_CHAT_PER_KEY` | optional. Defaults to 60 chats a minute per client; raise it for busy days such as admissions |

4. Click **Deploy**.
5. Under **Settings → Domains**, add `app.yourbot.com` **and** `cdn.yourbot.com` to the same project. Add the DNS records Vercel shows at your domain registrar.

✅ **Check:**
- `https://app.yourbot.com/api/health` shows `"status":"degraded"`. That's expected, because the worker isn't running yet.
- `https://cdn.yourbot.com/v1/widget.js` downloads a JavaScript file.

### Step 8. Deploy the worker (DigitalOcean)

The worker reads uploaded files, runs OCR on scanned PDFs and creates embeddings.

1. Create a droplet.
   - **Region:** Bangalore.
   - **Image:** Ubuntu 24.04.
   - **Size:** **2 GB RAM or more**. OCR needs it.
   - **Login:** an SSH key, not a password.
2. Sign in over SSH and install Docker:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. Create the settings file `/etc/yourbot/worker.env` and lock it down with `chmod 600`. It holds:
   ```
   NODE_ENV=production
   DATABASE_URL=<same pooled yourbot_app URL as Vercel>
   REDIS_URL=<same rediss:// URL>
   VOYAGE_API_KEY=...
   EMBEDDING_MODEL=voyage-4-lite
   STORAGE_DRIVER=s3
   S3_...=<same storage settings as Vercel>
   OCR_ENABLED=true
   WORKER_CONCURRENCY=2
   ```
4. Copy the repository to the droplet (`git clone`), then build and start the worker:
   ```bash
   docker build -f apps/worker/Dockerfile -t yourbot-worker:1 .
   WORKER_IMAGE=yourbot-worker:1 docker compose -f deploy/worker/compose.yml up -d
   docker compose -f deploy/worker/compose.yml logs -f
   ```

✅ **Check:**
- The logs show `[worker] listening on "ingest"`.
- `https://app.yourbot.com/api/health` now shows `"status":"ok"`.

`DEPLOYMENT.md` → "Worker on the VPS" covers updates and restarts.

### Step 9. Monitoring, alerts and backups

1. **Uptime:** in Better Stack (or UptimeRobot), add two monitors:
   - `https://app.yourbot.com/api/health`, every minute; alert when it isn't 200.
   - `https://cdn.yourbot.com/v1/widget.js`, every 5 minutes.
2. **Spend:**
   - Check that `ALERT_WEBHOOK_URL` is set in Vercel.
   - Set spend limits in the Anthropic console (step 1) and in the Voyage dashboard.
3. **Backups:**
   1. In GitHub, open **Settings → Secrets and variables → Actions**.
   2. Add `BACKUP_DATABASE_URL` (the unpooled owner URL) and `BACKUP_PASSPHRASE` (a long random phrase; keep it in your password manager, because without it backups can't be opened).
   3. Add `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_ENDPOINT` and `BACKUP_S3_BUCKET`. Use a **separate** bucket from the one for client files.
   4. Run the **Backup** workflow once by hand under **Actions** and check that it succeeds.
   5. Do the restore drill in `DEPLOYMENT.md` §7 once, so you know restoring works.

### Step 10. Smoke test production

Run this test with your own Google account before you show it to any client.

1. Open `https://app.yourbot.com` and sign in with Google. A workspace is created for you.
2. Open **Knowledge**, add one FAQ one question and answer. It should reach **Ready** within a minute. If it stays at "Processing", see the troubleshooting section.
3. Open **Playground** and ask the question in different words. You should get the answer with its source.
4. Ask something unrelated, such as "What's the weather in Paris?". The bot should say it doesn't know.

✅ When all four work, production is ready for clients.

---

## Part B — Take a client live

Do these steps for every client. Plan about 1–2 hours per client, plus the client's own time.

### Step 1. Collect from the client

- [ ] Their website address(es), for example `https://www.college.edu`. Include every subdomain the bot should appear on.
- [ ] The content: PDFs, Word files, spreadsheets, web pages and FAQs.
- [ ] For each item, **who may see it**:
  - **Everyone:** public visitors.
  - **Students:** signed-in students only.
  - **Admins:** staff only.
- [ ] Logo (PNG or SVG), brand colour, the bot's name and a welcome message.
- [ ] 30–50 real questions people ask them, with the correct answers, for testing in step 6.
- [ ] Whether the bot should know who is signed in on their site (a student or admin portal). If yes, their developer does step 7b.
- [ ] Written permission to use their content and website for the bot.

### Step 2. Create the client's workspace

Each client needs **their own workspace**, and it is created by signing in.

1. Sign in at `https://app.yourbot.com` with a Google account for this client. Ideally that's the client's own account. Otherwise, use a dedicated account you control, such as `yourbot.college@gmail.com`.
2. The workspace and its keys are created automatically.

> Don't put two clients in one workspace. Each workspace's content, chats and keys are kept separate.

### Step 3. Add the content

Open **Knowledge**.

1. **Upload files** (PDF, Word, CSV, text, up to the size limit shown).
   - Set **Who can see this** for each file.
   - Scanned PDFs are read with OCR, up to 60 pages per file.
2. **Add website** for public pages.
   - It reads up to 200 pages, 2 links deep, on the same site, and follows the site's `robots.txt`.
   - It can't read pages behind a login. Upload those as files instead.
3. **FAQ** for short facts: fees, dates, contact numbers.
4. Wait until every item shows **Ready**. If one shows **Failed**, read its reason, fix the file and click **Re-sync**.

### Step 4. Branding

Open **Branding**.

1. Set the bot's name, colours, logo or launcher icon, welcome message and up to 4 suggested questions.
2. Check the preview at both phone and desktop sizes.
3. Click **Publish**. Live sites pick up the change within about a minute.

### Step 5. Install settings

Open **Install**.

1. **Allowed domains:** add every address the widget runs on.
   - Exact sites: `https://www.college.edu`, `https://college.edu`.
   - All subdomains: `https://*.college.edu`.

   The widget **refuses to load anywhere else**. This stops other sites from using the client's key and quota.
2. **Copy the install code.** It looks like this:
   ```html
   <script src="https://cdn.yourbot.com/v1/widget.js" data-key="pk_live_..." async></script>
   ```
   The `pk_live_` key is public, so it's safe on a web page.
3. **Only if step 7b applies** (signed-in users):
   1. Click **Rotate** once, to get a **secret key** (`sk_live_…`). It's shown once.
   2. Send it to the client's developer through a password manager or another secure channel, **never** by plain email or chat.
   3. It belongs only on their server.

### Step 6. Test before the client sees it

1. **Playground:** ask the client's questions as **Public**, **Student** and **Admin**.
   - Answers should be correct and show sources.
   - Public must never get student or admin content.
2. **Eval:**
   1. Put the client's questions in a file, `evals/<client>.jsonl`. `evals/example.jsonl` shows the format.
   2. Find the workspace ID in Neon's SQL Editor: `SELECT id, name, created_at FROM tenants ORDER BY created_at DESC;`
   3. Run it against production:
      ```bash
      pnpm eval evals/<client>.jsonl --tenant <workspace-id>
      ```
   4. **Go-live bar:** at least **85%** of questions answered correctly, and at least **95%** of off-topic questions correctly refused.
   5. If it falls short, add or fix content (usually an FAQ), re-sync and run it again.

### Step 7. Put it on the client's site

**7a. Every client: the widget.** The full guides for every platform are at `https://app.yourbot.com/docs`. Send the client that link together with their install code.

| Client's site | What they do |
| --- | --- |
| Plain HTML | Paste the `<script>` line just before `</body>` on every page, or in the shared footer |
| WordPress | Use a "header and footer scripts" plugin and paste it in the footer box |
| React or Next.js | Use `<ChatWidget publicKey="pk_live_…" />` from `@yourbot/react` |
| Mobile app | Open the embed page in a WebView, as the React Native and Flutter guides describe |

**7b. Only for signed-in users (student or admin portals).**

1. The client's **server** creates a short-lived token for each signed-in user. The token is signed with their `sk_live_` secret and states the user's ID and role (`student` or `admin`).
2. The page passes the token to the widget.
3. Point their developer to section 4, "Admin panel", of `/docs` and to the runnable example `examples/admin-panel`.

> **Never** put the secret key in browser code or a mobile app.

### Step 8. Check the live site

On the client's real site, after they've installed it:

- [ ] The chat button appears, and the chat opens and answers on a desktop browser.
- [ ] It works on a real **Android** phone and a real **iPhone**: it opens full screen, the keyboard doesn't cover the input, and the back button or swipe closes it.
- [ ] It works in a private or incognito window as a public visitor.
- [ ] Signed-in users (7b only) get their extra content; public visitors don't.
- [ ] The conversation appears in your dashboard under **Chats**.
- [ ] The browser console shows no errors. "Domain not allowed" means step 5.1 is missing that exact address.

### Step 9. Launch and hand over

1. Tell the client it's live, and share:
   - how to reach you for content changes;
   - what the bot can't do: it answers only from their content and can't read pages behind a login.
2. Note the launch date, and the client's plan and monthly question limit.

---

## Part C — After launch

| How often | What to do |
| --- | --- |
| Daily, first week | Read **Chats**. Look for wrong answers and "couldn't answer" chats |
| Weekly | **Analytics → Export unanswered** (CSV). Add FAQs for the common ones, and send the list to the client |
| Weekly | Check the usage card against the client's plan limit |
| When content changes | Upload the new file, delete the old one, or **Re-sync** a website |
| When a secret may have leaked | **Install → Rotate**, then **Stop now** on the old key |
| Monthly | Run the restore drill. Check the Anthropic and Voyage bills against your alerts |
| Before busy days (admissions, results) | Raise `RATE_LIMIT_CHAT_PER_KEY` in Vercel and redeploy |

---

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Widget doesn't appear; console says domain not allowed (403) | The page's exact address isn't in **Allowed domains** | Add it, with `https://` and the `www.` variant if used |
| Widget doesn't appear; `widget.js` returns 404 | The build skipped the widget | Use the build command from Part A step 7 and redeploy |
| Upload fails with a CORS error | The R2 CORS rule is missing or has the wrong origin | Part A step 4.3 |
| Documents stay at **Processing** | The worker isn't running | `docker compose -f deploy/worker/compose.yml logs`; check `/api/health` |
| Documents **Failed** with "too many requests" | Voyage rate limit; no payment method on the Voyage account | Add a card in Voyage, then **Re-sync** |
| "permission denied" errors in the Vercel logs | `yourbot_app` was created after the migrations | Run `GRANT` statements as in `packages/db/migrations/0001_rls.sql`, or re-create the role and re-run that migration |
| Google sign-in error `redirect_uri_mismatch` | The OAuth redirect URI doesn't match exactly | Part A step 5.3 |
| The bot says "I don't know" to things in the content | Content missing or poorly worded, or the item is limited to another audience | Check the item's audience; add an FAQ with the user's wording |
| Signed-in users only get public answers | The token is missing, expired or signed with an old key | Rotate once (step 5.3), and give the developer the new secret |
| `/api/health` shows `degraded` | Redis unreachable, or no worker connected | Check the Upstash status and the worker logs |

---

## Known limits at launch

- **Sign-in:** Google only. Sign-up is open, so anyone with a Google account can create a workspace.
- **Error tracking:** Sentry isn't connected yet. Use the Vercel logs and the worker's `docker logs`.
- **Dashboard security header:** the dashboard has no Content-Security-Policy header yet (recorded in `SECURITY.md`). The widget and API aren't affected.
- **Rate limit:** 60 chats a minute per client by default. The load test (`loadtest/chat.js`) hasn't been run against production-sized traffic yet; run it against a staging copy first.
- **Chat page size:** the embedded chat page is 146 KB of JavaScript, against a 120 KB target. It loads fine on 4G, but may be slow on 2G.
- **Mobile apps:** there's no React Native demo app yet. The WebView guides in `/docs` work.

---

## Go-live checklist

**Platform (once)**
- [ ] Anthropic key, with billing and a spend limit
- [ ] Voyage key, with a payment method
- [ ] Neon: `vector` extension, `yourbot_app` role created **before** migrations, migrations run
- [ ] Upstash Redis `rediss://` URL
- [ ] R2 bucket, API token and CORS rule
- [ ] Google OAuth client, with the consent screen published
- [ ] `AUTH_SECRET` and `API_KEY_PEPPER` generated and saved
- [ ] Vercel: env vars, turbo build command, `app.` and `cdn.` domains
- [ ] Worker droplet running; `/api/health` shows `ok`
- [ ] Uptime monitors, spend alerts, backup secrets, one backup run and one restore drill
- [ ] Smoke test passed (Part A step 10)

**Each client**
- [ ] Content, audiences, branding and domains collected, plus permission
- [ ] Workspace created; every content item **Ready**
- [ ] Branding published
- [ ] Allowed domains set; install code sent
- [ ] Playground checked as all three roles
- [ ] Eval at least 85% correct and at least 95% correct refusals
- [ ] Signed-in users: secret shared securely; tokens working
- [ ] Live site checked on desktop, Android and iPhone
- [ ] Client told; monitoring started
