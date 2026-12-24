# Ingestion worker image (docs/DEPLOYMENT.md). Build from the repo root:
#   docker build -f apps/worker/Dockerfile -t yourbot-worker .
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@12.21.0
WORKDIR /app

# Only what the worker needs: workspace manifests, shared packages and the worker itself.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages ./packages
COPY apps/worker ./apps/worker
RUN pnpm install --frozen-lockfile --prod --filter "@yourbot/worker..."

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=base --chown=node:node /app /app
USER node
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/index.ts"]
