# syntax=docker/dockerfile:1.7
# Image du frontend ItCamp (sortie standalone de Next.js), exécution non-root.

ARG NODE_IMAGE=node:26-bookworm-slim

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@9.15.9 && npm cache clean --force
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages/config/package.json packages/config/
COPY packages/content/package.json packages/content/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @itcamp/web...
COPY packages/config packages/config
COPY packages/content packages/content
COPY apps/web apps/web
RUN pnpm --filter @itcamp/content build && pnpm --filter @itcamp/web build

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=root:root /repo/apps/web/.next/standalone ./
COPY --from=build --chown=root:root /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
