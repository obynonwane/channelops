# syntax=docker/dockerfile:1
# ChannelOps API — Hono + Drizzle. Build context: ./api

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Migrations are resolved at ../../migrations relative to dist/db, i.e. /app/migrations.
# The API runs them automatically on startup.
COPY migrations ./migrations
COPY package.json ./
USER node
ENV PORT=3001
EXPOSE 3001
CMD ["node", "dist/index.js"]
