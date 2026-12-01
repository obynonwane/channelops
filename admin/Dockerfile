# syntax=docker/dockerfile:1
# ChannelOps admin panel — Next.js 15 (standalone output). Build context: ./admin
#
# The deps and build stages run on the build machine's own CPU (BUILDPLATFORM): compiling under Arm emulation is
# slow and crashes. The JavaScript they produce is the same on every CPU. Only the last stage is for the image's CPU
# and it only copies files.
#
# NEXT_PUBLIC_* values are inlined at BUILD time (--build-arg).
# Runtime secrets (ADMIN_JWT_SECRET, SUPER_ADMIN_PASSWORD, ...) come from env vars.
# Set API_URL at runtime (e.g. http://api:3001): the login route calls the API from the server.

FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_NAME
ARG NEXT_PUBLIC_STRIPE_MODE
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME \
    NEXT_PUBLIC_STRIPE_MODE=$NEXT_PUBLIC_STRIPE_MODE \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build
# The standalone output carries sharp's binaries for the build machine's CPU. Drop them; the runtime stage adds the target's.
RUN rm -rf .next/standalone/node_modules/@img

# Production modules for the image's own CPU. The runner installs them without running any Arm code:
# npm picks the optional native packages for the target (sharp, msgpackr-extract), and no install scripts run.
FROM --platform=$BUILDPLATFORM node:22-alpine AS runtime-deps
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json ./
RUN set -e; \
    case "$TARGETARCH" in amd64) cpu=x64 ;; arm64) cpu=arm64 ;; *) echo "unsupported TARGETARCH $TARGETARCH" >&2; exit 1 ;; esac; \
    npm ci --omit=dev --ignore-scripts --os=linux --libc=musl --cpu="$cpu"

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3002 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=runtime-deps --chown=node:node /app/node_modules/@img ./node_modules/@img
USER node
EXPOSE 3002
CMD ["node", "server.js"]
