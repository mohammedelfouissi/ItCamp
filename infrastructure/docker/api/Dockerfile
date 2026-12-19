# syntax=docker/dockerfile:1.7
# Image de l'API ItCamp : build multi-stage, exécution non-root (SR-SC).

ARG NODE_IMAGE=node:26-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true SCARF_ANALYTICS=false
# OpenSSL est requis par le moteur de migration Prisma.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@9.15.9 && npm cache clean --force
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages/config/package.json packages/config/
COPY packages/content/package.json packages/content/
COPY database/package.json database/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @itcamp/api... --filter @itcamp/database...
COPY packages/config packages/config
COPY packages/content packages/content
COPY database database
COPY apps/api apps/api
# URL factice : `prisma generate` n'ouvre aucune connexion, mais la configuration exige la variable.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @itcamp/database build \
 && pnpm --filter @itcamp/content build \
 && pnpm --filter @itcamp/api build \
 && pnpm --filter @itcamp/api deploy --prod /out

# Migrations, rôles et permissions de référence (idempotent), compte SQL de l'application : exécutée une fois par le service `migrate` du docker-compose.
FROM build AS migrate
WORKDIR /repo/database
USER node
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/seeds/seed.js && node dist/scripts/app-role.js"]

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=root:root /out ./
USER node
EXPOSE 4000
STOPSIGNAL SIGTERM
CMD ["node", "dist/main.js"]

# Worker des médias : même code, FFmpeg en plus (paquet Debian signé), pas de port exposé.
FROM ${NODE_IMAGE} AS worker
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=root:root /out ./
USER node
STOPSIGNAL SIGTERM
CMD ["node", "dist/worker.js"]
