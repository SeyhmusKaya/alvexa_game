# Multi-stage Dockerfile — NestJS game server
# Build: docker build -t alvexa/game-server .
# Run:   docker run -p 3000:3000 --env-file .env alvexa/game-server

# ─── Stage 1: Build ────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

# Dependency layer cache icin package.json'lari once kopyala
COPY package*.json ./
RUN npm ci --no-audit --no-fund

# Kaynak kod + build
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ─── Stage 2: Runtime ──────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app

# Guvenlik: root degil, 'node' user ile calistir
ENV NODE_ENV=production

# Prod bagimliliklari (dev olmadan)
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
 && npm cache clean --force

# Build ciktisi
COPY --from=builder /app/dist ./dist

# Healthcheck endpoint mevcut (app.controller.ts /health)
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

EXPOSE 3000

# Non-root user (Node 20 alpine'de hazir)
USER node

CMD ["node", "dist/main.js"]
