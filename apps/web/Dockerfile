# Web app image: dashboard, /api/v1, /embed, /docs and /v1/widget.js (docs/DEPLOYMENT.md).
# An alternative to Vercel for self-hosting. Build from the repo root:
#   docker build -f apps/web/Dockerfile -t yourbot-web \
#     --build-arg YB_APP_URL=https://app.yourbot.com --build-arg YB_API_URL=https://app.yourbot.com .
# Run with the same settings as Vercel (docs/GO_LIVE.md, step 7):
#   docker run -p 3000:3000 --env-file /etc/yourbot/web.env yourbot-web

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.21.0
WORKDIR /app

FROM base AS build
# Baked into widget.js so it calls the API and opens the chat on the app domain.
ARG YB_APP_URL=""
ARG YB_API_URL=""
ENV YB_APP_URL=$YB_APP_URL YB_API_URL=$YB_API_URL

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm install --frozen-lockfile --filter "@yourbot/web..."

# /docs is rendered from these Markdown files at build time.
COPY docs ./docs
COPY examples/admin-panel/README.md ./examples/admin-panel/README.md

# Placeholders so build-time env validation passes. Real values come from `docker run --env-file`;
# none of these reach the final image.
RUN NEXT_OUTPUT=standalone NODE_ENV=production \
    DATABASE_URL=postgres://build:build@localhost:5432/build \
    AUTH_SECRET=build-time-placeholder-secret \
    API_KEY_PEPPER=build-time-placeholder-pepper-0000000000 \
    sh -c "pnpm --filter @yourbot/widget-loader build && pnpm --filter @yourbot/web build"

FROM node:22-bookworm-slim AS runner
# AUTH_TRUST_HOST: outside Vercel, Auth.js must be told to trust the Host header set by your HTTPS proxy.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 AUTH_TRUST_HOST=true
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
COPY --from=build --chown=node:node /app/docs ./docs
COPY --from=build --chown=node:node /app/examples/admin-panel/README.md ./examples/admin-panel/README.md
USER node
WORKDIR /app/apps/web
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
