# Security

## 1. Principles

- A tenant can never read another tenant's data.
- A user can never see content above their role.
- Secrets never reach the browser.
- Everything from outside (uploads, crawled pages, chat input) is untrusted.

## 2. Keys and tokens

| Item | Format | Stored as | Exposure |
| --- | --- | --- | --- |
| Public key | `pk_live_<24 random>` | Plain | Safe in browser; works only from allowed origins |
| Secret key | `sk_live_<32 random>` | SHA-256 hash (+ pepper), plus an AES-256-GCM encrypted copy (key derived from `API_KEY_PEPPER` with HKDF) | Shown once; server-side only. The encrypted copy exists only to verify user tokens (HS256 needs the secret itself) and is never returned by any API |
| User token | JWT HS256, signed with secret key | Not stored | ≤ 1 h expiry; verified on every request |
| Dashboard session | Auth.js, HTTP-only secure cookie | DB session | SameSite=Lax |

- Keys can be rotated; old key works for a 24 h grace period, then revoked.
- Mobile WebView requests (no `Origin`) require a valid user token.

## 3. Tenant isolation

1. Repository layer requires `tenantId` for every query (enforced by lint rule).
2. Postgres Row-Level Security on every tenant table (`SET LOCAL app.tenant_id`).
3. Object storage keys prefixed `tenants/<id>/`; signed URLs only.
4. CI test: two tenants, assert zero cross-tenant reads for every repository function.

## 4. Role-based content

- Audiences: `public < student < admin`.
- Role comes only from a verified JWT; browser-sent role fields are ignored.
- Retrieval filters by allowed audiences **in SQL**, not after retrieval.
- Test: student token never returns an admin chunk.

## 5. Threat model (MVP)

| Threat | Mitigation |
| --- | --- |
| Key copied to another site | Origin allowlist; rate limits; key rotation |
| Prompt injection in user message | System prompt rules; context-only answers; no tools/actions in MVP |
| Prompt injection inside uploaded docs / crawled pages | Context marked as data in prompt; output limited to text; eval set includes injection cases |
| Malicious file upload | Type + size checks, parsing in worker (isolated), no execution; SVG sanitised |
| XSS via answers or branding | Markdown rendered with sanitiser, no raw HTML; branding validated by zod |
| SSRF via URL crawl | Block private IP ranges, `localhost`, metadata IPs; follow redirects only to same domain |
| Abuse / cost attacks | Per-key and per-IP rate limits, monthly quotas, max message length, spend alerts |
| Clickjacking dashboard | `X-Frame-Options: DENY` on dashboard; `/embed` framable only by allowed origins (`frame-ancestors`) |
| Data leakage in logs | No secrets or full tokens in logs; PII fields redacted in Sentry |

### Review, December 2026 (Phase 6)

An independent read-only review covered keys and tokens, tenant isolation, uploads, the crawler, prompt
injection and output, headers and postMessage, and abuse. No critical or high issues. Findings and status:

| Finding | Severity | Status |
| --- | --- | --- |
| A chat aborted mid-answer wasn't counted against the quota or spend alerts | Medium | Fixed: the stopped turn is saved with estimated tokens (`answered` is empty, so it isn't counted as unanswered) |
| A leaked secret key couldn't be switched off before its 24 h grace period ended | Medium | Fixed: **Stop now** on the Install page for expiring keys |
| Worker loaded files without a size check; `.docx` unzipped without a limit (zip bomb) | Medium | Fixed: size re-checked before and after download; declared unpacked size of a `.docx` capped at 200 MB; ZIP64 refused. An archive that lies about its sizes is still bounded only by the worker container's memory limit |
| Two rotations at the same moment could leave a key that never expires | Low | Fixed: rotation is one transaction under a per-workspace lock |
| `https://*.example.com` also matched non-default ports | Low | Fixed: wildcards match their own port only |
| `/embed` opened as a top-level page (not in a frame) skips the domain allowlist | Low | Accepted: same reach as calling the API with a forged `Origin`; rate limits and quotas apply |
| No `Content-Security-Policy` on the dashboard yet | Low | Open: needs per-request nonces for Next.js scripts |

## 6. HTTP headers

- Dashboard: `Content-Security-Policy` (strict), `X-Frame-Options: DENY`, `Strict-Transport-Security`, `Referrer-Policy: strict-origin-when-cross-origin`.
- `/embed`: `frame-ancestors` set dynamically to the tenant's allowed origins.
- API: CORS allows only the tenant's allowed origins for `/api/v1/*`.

## 7. Privacy

- Store only what's needed: messages, anonymous id or client-provided user id.
- Tenants can delete conversations and all data (account deletion removes everything within 30 days).
- Publish a privacy policy and a data processing agreement for institutional clients.
- Follow India's Digital Personal Data Protection Act (DPDP) obligations for personal data; get legal review before launch.

## 8. Operational security

- Secrets in Vercel/host env vars, never in git (`.env` in `.gitignore`; secret scanning on).
- Least-privilege DB roles: app role cannot alter schema.
- Dependency updates via Renovate/Dependabot; `pnpm audit` in CI.
- Daily backups; restore tested monthly.
- 2FA required for all team accounts (GitHub, Vercel, Neon, providers).

## 9. Reporting a vulnerability

Email security@yourbot.com. We acknowledge within 2 business days.
