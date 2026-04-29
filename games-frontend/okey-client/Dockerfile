# Multi-stage: Vite build → nginx static serve
# Build: docker build -t alvexa/okey-client .
# Run:   docker run -p 8080:80 alvexa/okey-client

# ─── Stage 1: Build ────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

# Dependency cache
COPY package*.json ./
RUN npm ci --no-audit --no-fund

# Kaynak kod + Vite build
COPY . .
RUN npm run build

# ─── Stage 2: nginx runtime ────────────────────────────────────
FROM nginx:1.27-alpine AS runtime

# Default nginx'i kaldir, kendi config'imizi koy
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Build ciktisi
COPY --from=builder /app/dist /usr/share/nginx/html

# Healthcheck — nginx'in ayakta oldugunu dogrular
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost/ || exit 1

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
