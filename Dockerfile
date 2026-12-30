# syntax=docker/dockerfile:1.7
#
# One image for the whole studio: the iii engine (pinned 0.9.0), the Node.js
# and Python Motia workers, and the built Next.js studio. `npm start` runs them
# together; only the studio's port (3001) is meant to be reachable, and only
# through a reverse proxy. See docs/deployment.md.
#
#   docker build -t content-studio .

ARG NODE_VERSION=24
ARG PYTHON_VERSION=3.12

FROM node:${NODE_VERSION}-bookworm-slim AS node

FROM python:${PYTHON_VERSION}-slim-bookworm

# Node.js from the official image, so both runtimes match .nvmrc and .python-version.
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 10001 studio \
 && useradd --system --uid 10001 --gid studio --create-home --home-dir /home/studio --shell /usr/sbin/nologin studio

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    III_TELEMETRY_ENABLED=false \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    WEB_HOST=0.0.0.0 \
    WEB_PORT=3001

WORKDIR /app

# Dependencies first, so code changes do not reinstall them. The full Node
# install is kept: migrations and the owner-account script run through tsx.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
RUN npm ci --include=dev --no-audit --no-fund

COPY requirements.txt ./
COPY scripts/setup-python.mjs scripts/setup-python.mjs
RUN node scripts/setup-python.mjs

# The engine is downloaded from its GitHub release and checked against the
# SHA-256 digests pinned in the script.
COPY scripts/setup-iii.mjs scripts/setup-iii.mjs
RUN node scripts/setup-iii.mjs

COPY . .
RUN npm run build \
 && npm run build:web \
 && rm -rf apps/web/.next/cache \
 && mkdir -p data/iii apps/web/.next/cache \
 && chown -R studio:studio data apps/web/.next/cache

USER studio
EXPOSE 3001

# Healthy when the API answers its health check (database reachable, config valid).
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3111/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "scripts/start.mjs", "--migrate"]
