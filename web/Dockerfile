# syntax=docker/dockerfile:1
# ChannelOps web — Next.js 15. Build context: ./web
#
# NEXT_PUBLIC_* values are inlined into the browser bundle at BUILD time,
# so pass them with --build-arg (or build.args in compose).
# Set INTERNAL_API_URL at runtime (e.g. http://api:3001) for the server's own calls to the API.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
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

# web/next.config.ts sets outputFileTracingRoot to the parent dir, so
# `output: 'standalone'` would nest the server under a monorepo path.
# We run `next start` instead, which needs node_modules and .next.
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/next.config.ts ./next.config.ts
USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
