# syntax=docker/dockerfile:1
# ChannelOps worker — BullMQ processors. No HTTP port. Build context: ./worker

# The deps and build stages run on the build machine's own CPU (BUILDPLATFORM): compiling under Arm emulation is
# slow and crashes. The JavaScript they produce is the same on every CPU. Only the last stage is for the image's CPU
# and it only copies files.

FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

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
ENV NODE_ENV=production
# ffmpeg makes the small preview picture of a photo or video sent from a linked WhatsApp number.
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
CMD ["node", "dist/index.js"]
