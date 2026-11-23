# syntax=docker/dockerfile:1
# ChannelOps admin panel — Next.js 15 (standalone output). Build context: ./admin
#
# NEXT_PUBLIC_* values are inlined at BUILD time (--build-arg).
# Runtime secrets (ADMIN_JWT_SECRET, SUPER_ADMIN_PASSWORD, ...) come from env vars.
# Set API_URL at runtime (e.g. http://api:3001): the login route calls the API from the server.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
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

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3002 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3002
CMD ["node", "server.js"]
