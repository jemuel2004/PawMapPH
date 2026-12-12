# PawMap PH — REST API and background worker (one image, two commands).
#
# Build from the repository root, because the API uses the shared workspace and the lockfile:
#   docker build -f backend/Dockerfile -t pawmap-backend .
#
# Run:
#   API      docker run -p 4000:4000 --env-file backend/.env.production pawmap-backend
#   worker   docker run --env-file backend/.env.production pawmap-backend node dist/worker.js
#   migrate  docker run --env-file backend/.env.production pawmap-backend node dist/migrate.js
#   Render   sh render-start.sh  (migrations, then the worker and the API in one container; see render.yaml)

ARG NODE_VERSION=22
# pg_dump / pg_restore must be the same major version as the database server (or newer): 18 serves
# PostgreSQL 18 (Neon) as well as 17 (Docker Compose and the GitHub checks).
ARG PG_MAJOR=18

# --- Dependencies (all, for building) -------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace backend --include-workspace-root=false

# --- Build: bundle src/ into dist/ ------------------------------------------------
FROM deps AS build
COPY shared shared
COPY backend backend
RUN npm run build --workspace backend

# --- Runtime ---------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ARG PG_MAJOR

# PostgreSQL client tools for Settings → Backup and recovery.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
      > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends "postgresql-client-${PG_MAJOR}" \
 && apt-get purge -y curl && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    PG_BIN_DIR=/usr/lib/postgresql/${PG_MAJOR}/bin

WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace backend --include-workspace-root=false && npm cache clean --force

WORKDIR /app/backend
COPY --from=build /app/backend/dist ./dist
COPY backend/src/database/migrations ./src/database/migrations
COPY backend/render-start.sh ./

# Uploaded files, backups and downloaded datasets. Mount volumes here in production.
RUN mkdir -p storage backups data && chown -R node:node storage backups data
USER node

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server.js"]
