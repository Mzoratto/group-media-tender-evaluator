# syntax=docker/dockerfile:1
# The app as one container (slice 13): Next.js standalone output, no host-specific code. Configuration comes from the
# environment at run time (DATABASE_URL, DATABASE_URL_UNPOOLED, CRON_SECRET; see .env.example). No secret is needed to
# build, and none is copied into the image (.dockerignore keeps every .env file out).

ARG NODE_IMAGE=node:24.18-bookworm-slim

# 1. Dependencies, cached until package-lock.json changes.
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 2. Build: .next/standalone holds the server and only the files it needs (including the seed data the demo reset reads).
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The database module reads DATABASE_URL when it loads; the build never connects, so a placeholder for this step only
# (not kept in the image). The real URL comes from the environment at run time.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run build

# 3. Runtime: the standalone server, its static files and nothing else, as a non-root user.
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app --no-create-home app
COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
# Ready once the database answers (a Neon branch may take a few seconds to wake).
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/db').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]
