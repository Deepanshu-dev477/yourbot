# API Reference

Base URL: `https://api.yourbot.com` (production), `http://localhost:3000` (local).
All responses are JSON unless stated. Errors use the shape in §4.

## 1. Authentication

| API | Auth | Where it's used |
| --- | --- | --- |
| Public `/api/v1/*` | `X-YourBot-Key: pk_live_…` + allowed `Origin` | Widget, React package, WebView |
| Public, signed-in users | above + `X-YourBot-User: <JWT>` | Student / admin answers |
| Server `/api/v1/server/*` | `Authorization: Bearer sk_live_…` | Client's backend only |
| Dashboard `/api/dashboard/*` | Session cookie (Auth.js) | Dashboard UI |

### User token (JWT)

Signed by the client's backend with its secret key (HS256), lifetime ≤ 1 hour:

```json
{ "sub": "student-1042", "role": "student", "name": "Asha", "iat": 1765900000, "exp": 1765903600 }
```

`role` ∈ `public | student | admin`. Rules the server enforces:

- Only `HS256`; `exp` is required and the lifetime (`exp − iat`) is at most 1 hour; 60 s clock leeway; `sub` ≤ 200 characters.
- The token must be signed with the secret key of the **same key pair** as the public key in `X-YourBot-Key`.
- An invalid or expired token is ignored: the request continues as `public`.
- A request **without an `Origin`** (mobile apps, server-side calls) is accepted only with a valid token; otherwise `403 origin_not_allowed`.
- A conversation is bound to the role and `sub` that started it. Continuing it with another role or user → `404 not_found`.
- Keys created before user tokens existed can't verify them: rotate the key once (Dashboard → Install).

A working example: [`examples/admin-panel`](../examples/admin-panel/README.md).

## 2. Public endpoints

### `GET /api/v1/widget-config?key=pk_live_…`

Returns the tenant's branding. Cached at the CDN (`s-maxage=60, stale-while-revalidate=600`, `Vary: Origin`).
Requires an `Origin` header that matches the key's allowed domains. Allowed domains are exact origins
(`https://college.edu`) or wildcard subdomains (`https://*.college.edu`, which does not match the apex).

```json
{
  "version": 7,
  "primaryColor": "#4F46E5",
  "headerBg": "#1E1B4B",
  "launcher": { "iconType": "preset", "presetIcon": "graduation", "position": "right", "bottomOffset": 20, "label": "Ask us" },
  "header": { "logoUrl": "https://cdn.yourbot.com/t/abc/logo.png", "title": "Admissions Assistant", "subtitle": "Usually replies instantly" },
  "mode": "light",
  "radius": "rounded",
  "welcomeMessage": "Hi! Ask me about courses, fees or admissions.",
  "suggestedQuestions": ["What courses do you offer?", "What are the B.Sc fees?"]
}
```

### `POST /api/v1/chat`

Request:

```json
{ "conversationId": "c_9f2…", "message": "What subjects are in BSc CS semester 3?", "surface": "web" }
```

Headers: `X-YourBot-Key: pk_live_…` and an allowed `Origin` (requests without an `Origin` are refused until
signed-in mobile users arrive in Phase 5). `message`: 1–2,000 characters. `conversationId` is optional; omit it
to start a new conversation. An unknown id, one from another workspace, or one started with a different role
returns `404 not_found`. `surface` ∈ `web | react | mobile | admin` (default `web`).

Errors before the stream starts use the normal JSON error shape and status (401, 403, 404, 400, 429). Once the
stream has started the status is 200, so a later failure arrives as an event and the stream ends:

```
event: error
data: {"code":"internal_error","message":"Something went wrong. Please try again."}
```

Response: `text/event-stream`

```
event: meta
data: {"conversationId":"c_9f2…","messageId":"m_71a…"}

event: delta
data: {"text":"Semester 3 of B.Sc Computer Science covers "}

event: delta
data: {"text":"Data Structures, DBMS, …"}

event: sources
data: [{"documentId":"d_12","title":"BSc CS Syllabus 2026","url":"https://college.edu/syllabus.pdf","snippet":"Semester 3: …"}]

event: done
data: {"answered":true}
```

`meta.messageId` is the id of the assistant message (use it for feedback). `sources` lists the documents the
answer cited, in citation order; `url` is the crawled page or source URL, else `null`. `answered` is `false` when
nothing in the knowledge base was relevant or the answer cited nothing; the text then says the assistant doesn't
have that information.

### `POST /api/v1/feedback`

```json
{ "messageId": "m_71a…", "rating": 1, "comment": "Helpful" }
```

`rating` is `1` (helpful) or `-1` (not helpful); `comment` ≤ 1,000 characters. Rating the same answer again
replaces the earlier rating. Same authentication as chat (key + allowed origin, or a valid user token).
30 requests / minute per IP.

→ `204 No Content`; `404 not_found` when `messageId` isn't an answer in this workspace; `400` for any other rating.

### `GET /api/v1/conversations/:id/messages`

Restores a conversation after page reload (same anonymous id or user token required).

### Chat page and assets

| Path | Purpose |
| --- | --- |
| `GET /embed?key=pk_live_…&surface=web\|mobile` | The chat UI for the widget iframe and mobile WebViews. Sent with `Content-Security-Policy: frame-ancestors 'self' <allowed domains>`. Its chat requests come from our own origin and are accepted for the key. |
| `GET /assets/tenants/<id>/branding/<file>.png` | Uploaded logos and icons, `Cache-Control: immutable`. Nothing else in storage is public. |
| `GET /v1/widget.js` | The loader script (≤ 15 KB gzipped). |

## 3. Server endpoints (client backend, secret key)

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/server/documents` | Push a document (text or file URL) programmatically |
| `DELETE` | `/api/v1/server/documents/:id` | Remove a document and its chunks |
| `POST` | `/api/v1/server/faqs` | Bulk upsert FAQ pairs |
| `POST` | `/api/v1/server/chat` | Ask a question server-side (no origin check) |

## 4. Dashboard endpoints (session)

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/dashboard/uploads` | Issue a presigned upload URL: `{ fileName, size }` → `{ storageKey, upload: { url, headers, expiresAt } }`. PDF, DOCX, CSV, TXT, MD; ≤ 20 MB |
| `GET/POST` | `/api/dashboard/documents` | List / create. Body: `{ type: "file", storageKey, title, audience }` after uploading, or `{ type: "faq", title, audience, items: [{ q, a }] }` (≤ 500) |
| `PATCH/DELETE` | `/api/dashboard/documents/:id` | `{ audience }` (applies to existing chunks, no re-indexing) or `{ action: "resync" }`; delete removes chunks and the original file |
| `POST` | `/api/dashboard/crawl` | Start a URL crawl: `{ url, audience, title? }` |
| `GET/PUT` | `/api/dashboard/branding` | Read / publish branding (zod-validated). Image URLs must be the tenant's own uploaded assets. "Powered by" can only be hidden on the Pro plan |
| `POST` | `/api/dashboard/branding/upload` | Multipart `file` + `kind` (`logo`/`icon`): PNG, WebP or SVG ≤ 200 KB → `{ url }` of a processed PNG |
| — | Install page (server actions, owner only) | Rotate keys (old key keeps working 24 h), **Stop now** for an old key whose secret leaked, set allowed origins. No JSON endpoint |
| `GET` | `/api/health` | Uptime check, no auth: `{ status: "ok" \| "degraded" \| "down", database, redis, worker }`, `503` when down |
| `GET` | `/api/dashboard/analytics/unanswered?days=7\|30\|90` | CSV of questions the assistant couldn't answer, grouped by wording: `question,times_asked,last_asked_utc,conversation_id`. Cells starting with `= + - @` are prefixed with `'` so spreadsheets don't run them |

The Conversations and Analytics pages read the database directly (server components), so they have no JSON
endpoints yet.
| `POST` | `/api/dashboard/playground` | Test chat without origin checks: chat body + `role` (`public \| student \| admin`); same SSE stream; 30/min per workspace |

## 5. Errors

```json
{ "error": { "code": "origin_not_allowed", "message": "This domain is not allowed for this key." } }
```

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | Body failed validation |
| 401 | `invalid_key` | Missing, unknown or revoked key |
| 403 | `origin_not_allowed` | Origin not in allowlist |
| 403 | `forbidden` | Role not allowed for this action |
| 404 | `not_found` | Resource missing or not in tenant |
| 413 | `file_too_large` | Upload over limit (20 MB documents, 200 KB icons) |
| 429 | `rate_limited` | Per-key / per-IP limit hit (`Retry-After` header) |
| 429 | `quota_exceeded` | Monthly question quota used |
| 500 | `internal_error` | Unexpected; logged to Sentry with request id |

## 6. Rate limits (default)

| Scope | Limit |
| --- | --- |
| Per public key | 60 chat requests / minute |
| Per IP | 15 chat requests / minute |
| Per IP | 30 feedback requests / minute |
| Per secret key | 300 requests / minute |
| Message length | 2,000 characters |

Limits are fixed one-minute windows in Redis. If Redis is unreachable, requests are let through and the error
is logged, so a Redis outage does not take chat offline.

## 7. Versioning

The API and widget are versioned by path (`/v1`). Breaking changes ship under `/v2`; `/v1` is kept for at least 6 months after `/v2` launches.
