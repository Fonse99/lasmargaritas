# syntax=docker/dockerfile:1
# Node.js 24.22.3, Debian bookworm-slim
FROM node@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /home/node
ENV NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node package.json package-lock.json ./
USER node
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 npm ci
COPY --chown=node:node next.config.mjs tsconfig.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts/password.mjs scripts/password.d.mts scripts/prepare-scanner.mjs scripts/build-pwa.mjs scripts/pwa-worker.mjs ./scripts/
COPY --chown=node:node public ./public
RUN npm run build

# Node.js 24.22.3, Debian bookworm-slim
FROM node@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=10000
COPY --from=build --chown=node:node /home/node/.next/standalone ./
COPY --from=build --chown=node:node /home/node/.next/static ./.next/static
COPY --from=build --chown=node:node /home/node/public ./public
COPY --chown=node:node db/migrations ./db/migrations
COPY --chown=node:node scripts/database.mjs scripts/password.mjs ./scripts/
USER node
EXPOSE 10000
CMD ["node", "server.js"]
