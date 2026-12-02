# syntax=docker/dockerfile:1
# ChannelOps web — Next.js 15. Build context: ./web
#
# The deps and build stages run on the build machine's own CPU (BUILDPLATFORM): compiling under Arm emulation is
# slow and crashes. The JavaScript they produce is the same on every CPU. Only the last stage is for the image's CPU
# and it only copies files.
#
# NEXT_PUBLIC_* values are inlined into the browser bundle at BUILD time,
# so pass them with --build-arg (or build.args in compose).
# Set INTERNAL_API_URL at runtime (e.g. http://api:3001) for the server's own calls to the API.

FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_CHANNELOPS_BASE_DOMAIN
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY \
    NEXT_PUBLIC_CHANNELOPS_BASE_DOMAIN=$NEXT_PUBLIC_CHANNELOPS_BASE_DOMAIN \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Production modules for the image's own CPU. The runner installs them without running any Arm code:
# npm picks the optional native packages for the target (sharp, msgpackr-extract), and no install scripts run.
# --omit=dev: the build tools (eslint, vitest, jsdom, playwright, typescript) are not needed to serve the site.
FROM --platform=$BUILDPLATFORM node:22-alpine AS runtime-deps
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json ./
RUN set -e; \
    case "$TARGETARCH" in amd64) cpu=x64 ;; arm64) cpu=arm64 ;; *) echo "unsupported TARGETARCH $TARGETARCH" >&2; exit 1 ;; esac; \
    npm ci --omit=dev --ignore-scripts --os=linux --libc=musl --cpu="$cpu"

# web/next.config.ts sets outputFileTracingRoot to the parent dir, so
# `output: 'standalone'` would nest the server under a monorepo path.
# We run `next start` instead, which needs node_modules and .next. The config file is not copied: Next reads a
# .ts config through the typescript package, which the production modules leave out. Options that only apply at
# runtime cannot go in next.config.ts for that reason.
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=runtime-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
