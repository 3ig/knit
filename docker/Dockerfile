# syntax=docker/dockerfile:1
# Production image for Knit.
#
# Build from the repository root (the build context):
#   docker build -f docker/Dockerfile -t knit .                       # the app (default target: runtime)
#   docker build -f docker/Dockerfile -t knit-tools --target tools .  # one-off `pnpm manage …` commands
#
# See docs/deployment.md.

ARG NODE_VERSION=24

# ── base: Node + pnpm ─────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NUXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

# ── deps: install from the lockfile (cached until a manifest changes) ─────────
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/cli/package.json packages/cli/
COPY layers/ layers/
# Keep only the layer manifests at this stage (sources come later, so code changes don't bust the cache).
RUN find layers -mindepth 2 -not -name package.json -not -type d -delete
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

# ── build: generate types and build the Nitro server ──────────────────────────
FROM deps AS build
COPY . .
# Install scripts were skipped above (sources weren't there yet): run dependency build scripts,
# then every workspace package's postinstall (each layer generates its .nuxt with `nuxt prepare`).
RUN pnpm rebuild && pnpm -r run postinstall
RUN pnpm build

# ── tools: the full workspace, for `pnpm manage` against the production database ──
#   docker run --rm -it -e DATABASE_URL=… knit-tools pnpm manage createsuperuser
FROM build AS tools
ENV NODE_ENV=production
CMD ["pnpm", "manage", "--help"]

# ── runtime: just the self-contained server ───────────────────────────────────
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production \
    NUXT_TELEMETRY_DISABLED=1 \
    HOST=0.0.0.0 \
    PORT=3000 \
    # Apply pending migrations on start (set to `never` to run them as a separate release step).
    NUXT_FRAMEWORK_AUTO_MIGRATE=always \
    # Persistent data when using the embedded PGlite database and local file storage.
    NUXT_FRAMEWORK_DATA_DIR=/data/pglite \
    NUXT_KNIT_STORAGE_DIR=/data/uploads \
    NUXT_KNIT_CACHE_BASE=/data/cache
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.output apps/web/.output
# The server reads migrations from here at startup (path fixed at build time).
COPY --from=build --chown=node:node /app/apps/web/server/database/migrations apps/web/server/database/migrations
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/_framework/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/.output/server/index.mjs"]
