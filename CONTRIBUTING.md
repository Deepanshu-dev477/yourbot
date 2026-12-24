# Contributing

## 1. Workflow

1. Pick an issue from the board (each maps to a ROADMAP checkbox).
2. Branch from `main`: `feat/<short-name>`, `fix/<short-name>`, `chore/<short-name>`.
3. Commit with Conventional Commits: `feat(widget): add bottom offset setting`.
4. Open a PR early as draft; fill in the template.
5. CI must pass; one approving review required; squash-merge.

## 2. Pull request template

```md
## What
## Why (issue link)
## How to test
## Screenshots (mobile 360px + desktop) — for UI changes
## Checklist
- [ ] Tests added/updated
- [ ] Tenant isolation considered (every query scoped by tenantId)
- [ ] Mobile checked at 360px
- [ ] Docs updated (API.md / WIDGET_INTEGRATION.md / CHANGELOG.md)
```

## 3. Coding standards

### TypeScript
- `strict: true`; no `any` (use `unknown` + zod parsing at boundaries).
- Validate every external input (request bodies, query params, env vars, branding JSON) with zod.
- Prefer small pure functions; keep files under ~300 lines.

### Backend
- Every DB access goes through a repository that takes `tenantId` first.
- API routes: `authenticate → validate → service → respond`. No business logic in route files.
- Errors thrown as `AppError(code, httpStatus)`; mapped to the shape in `docs/API.md`.
- Never log secrets, full tokens or full message content at `info` level.

### Frontend
- Follow `docs/UI_GUIDELINES.md`: mobile first, tokens only, `cva` variants.
- Logic in `chat-core` / hooks; components render.
- Every new UI component gets a Storybook story.
- Use semantic HTML and accessible Radix primitives.

### Naming
| Thing | Style |
| --- | --- |
| Files | `kebab-case.ts`, components `PascalCase.tsx` |
| DB tables/columns | `snake_case` |
| Env vars | `UPPER_SNAKE_CASE` |
| CSS variables | `--yb-*` |

## 4. Database changes

- Create a migration with `pnpm db:generate`; never edit applied migrations.
- Backward compatible only (expand → migrate → contract).
- New tenant tables must include `tenant_id`, an RLS policy, and an isolation test.

## 5. Definition of done

- [ ] Meets acceptance criteria in the issue
- [ ] Tests pass locally and in CI
- [ ] Works on 360 px mobile and desktop
- [ ] No new lint/type errors
- [ ] Docs and CHANGELOG updated
