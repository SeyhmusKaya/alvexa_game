# Alvexa — 101 Okey B2B Game Platform

> B2B game provider platform — first product: **101 Okey** (4-player, real-money / chip-based, multiplayer)
> Ezugi / Pragmatic Play benzeri operator entegrasyon modeli — Seamless Wallet API + Launch URL

[![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs)](https://nestjs.com)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socket.io)](https://socket.io)
[![Phaser](https://img.shields.io/badge/Phaser-3.90-009688)](https://phaser.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## 🇹🇷 Türkçe

**Alvexa**, Türkiye'deki online casino operatörlerine entegre olabilen B2B oyun provider platformudur. İlk ürün **101 Okey** — geleneksel 4 oyunculu Türk taş oyununun multiplayer/real-money versiyonu. Ezugi ve Pragmatic Play benzeri operator entegrasyon modeli ile birden fazla casino sitesi tek bir cüzdan altyapısından oyun açabilir.

**Öne çıkan özellikler:**
- **Server-authoritative** oyun mimarisi — tüm kritik state sunucuda
- **Idempotent finansal işlemler** — wallet debit/credit/rollback (double-charge önleme)
- **Çoklu operator** — Seamless Wallet API + Launch URL
- **Bot AI** — oyuncu sayısı yetmediğinde devreye giren oyun motoru
- **Multi-instance scale** — Redis adapter ile yatay ölçek

## 🇬🇧 English

**Alvexa** is a B2B game provider platform that integrates with online casino operators. First product: **101 Okey** — the classic 4-player Turkish tile game in a real-money multiplayer version. Modeled after Ezugi and Pragmatic Play's integration pattern, multiple casino operators can launch games via a unified wallet infrastructure.

**Highlights:**
- Server-authoritative game architecture — all critical state on the server
- Idempotent financial operations (wallet debit/credit/rollback with double-charge prevention)
- Multi-operator support via Seamless Wallet API + Launch URL
- Bot AI fallback when human players are insufficient
- Horizontal scaling via Redis Socket.IO adapter

```
   ┌────────────────────┐      ┌────────────────────┐
   │   Operator Site    │      │  Alvexa Admin UI   │
   │  (casino-x.com)    │      │  /admin/*          │
   └────────┬───────────┘      └─────────┬──────────┘
            │                            │
            │  X-Api-Key                 │  JWT + admin role
            │  /wallet/* /operators/*    │  /admin/users|rooms|stats
            ▼                            ▼
   ┌───────────────────────────────────────────────┐
   │  Game Server (NestJS + Socket.IO)             │
   │  - Auth (JWT access 15m + refresh 7d)         │
   │  - WebSocket gateway (101 Okey oyun akisi)    │
   │  - Seamless Wallet + Operator + Launch flow   │
   │  - MySQL (TypeORM) + Redis (socket.io adapter)│
   │  - Prometheus /metrics + /health + Sentry     │
   └───────────────────────────────────────────────┘
            │
            ▼
   ┌────────────────────┐
   │  Okey Client       │
   │  (Phaser 3 + Vite) │
   │  nginx static serve│
   └────────────────────┘
```

## Tech Stack

| Katman | Teknoloji | Versiyon |
|--------|-----------|----------|
| Backend | NestJS 11 + Socket.IO 4 + TypeORM 0.3 + MySQL 8 | Node 20 |
| Frontend | Phaser 3.90 + Vite 7 + TypeScript 5 | — |
| Auth | `@nestjs/jwt` + `bcrypt` | access 15m + refresh 7d |
| Cache/Scale | Redis 7 (`@socket.io/redis-adapter`) | multi-instance |
| Monitoring | Prometheus `prom-client` + Sentry `@sentry/node` | — |
| Testing | Jest (unit + integration + WS E2E) + k6 (load) | 109 test |
| Deploy | Docker (multi-stage) + docker-compose + GHA | ghcr.io release |

## Proje Yapisi

```
alvexa_game/
├── game-server/              NestJS backend (socket.io + REST)
│   ├── src/
│   │   ├── auth/             JWT register/login/refresh + JwtAuthGuard + @Roles
│   │   ├── admin/            /admin/users|rooms|stats (admin only)
│   │   ├── bonus/            /bonus/daily + claim (24h cooldown)
│   │   ├── operator/         Operator CRUD + Launch token/consume
│   │   ├── wallet/           Seamless Wallet API (debit/credit/rollback, idempotent)
│   │   ├── metrics/          Prometheus /metrics (5 custom + Node defaults)
│   │   ├── game/
│   │   │   ├── game.service.ts    Stateful oda/oyuncu/tur yonetimi
│   │   │   ├── game.gateway.ts    WebSocket handler (@SubscribeMessage)
│   │   │   ├── game.logic.ts      Saf oyun kurallari
│   │   │   ├── scoring-engine.ts  Skor hesaplama (pure)
│   │   │   ├── bot-heuristics.ts  Bot AI decision heuristic
│   │   │   └── entity/            User, Transaction, GameHistory, Room, Operator, SessionToken
│   │   ├── instrument.ts     Sentry setup (main.ts'den once import)
│   │   ├── redis-io.adapter.ts    Socket.IO Redis adapter
│   │   ├── data-source.ts    TypeORM migration data source
│   │   └── main.ts           Bootstrap + CORS + graceful shutdown
│   ├── Dockerfile            Multi-stage alpine + non-root + HEALTHCHECK
│   └── src/migrations/       TypeORM migrations
├── games-frontend/okey-client/   Phaser 3 oyun istemcisi
│   ├── src/game/
│   │   ├── scenes/           SplashScene, LobbyScene, Okey101Scene
│   │   ├── managers/         DiscardManager, TurnManager, SoundManager, ActionButtons
│   │   ├── ui/               ChatPanel, LoginModal, SettingsModal, HowToPlayModal, GameResultOverlay
│   │   └── NetworkManager.ts Socket.IO client + JWT handshake
│   ├── Dockerfile            Vite build → nginx serve
│   └── nginx.conf            SPA fallback + gzip + immutable cache
├── alvexa-company/           React sirket sitesi + eski Admin CMS
├── docker-compose.yml        mysql + redis + game-server + okey-client
├── .env.example              Tum env degiskenleri orneği
├── .github/workflows/        ci.yml + release.yml (ghcr.io push)
├── load-tests/               k6 scripts (health, auth)
├── ops/grafana/              Dashboard JSON + alert rules
└── CLAUDE.md                 Detayli teknik dokuman (Claude + gelistirici)
```

## Getting Started (Local Dev)

### Ön koşullar
- Node 20+
- Docker + Docker Compose
- MySQL 8 (veya compose ile ayağa kalkar)

### Hızlı başlangıç — Docker Compose

```bash
cp .env.example .env
# .env'deki JWT_SECRET, DB_PASSWORD vs. güçlü değerlerle doldur

docker compose up -d

# Servisleri kontrol et:
curl http://localhost:3000/health     # backend (mysql + redis ping)
curl http://localhost:8080            # frontend (nginx SPA)
```

### Native (npm)

```bash
# 1. Backend
cd game-server
npm install
cp .env.example .env  # veya root'tan kopyala
npm run start:dev     # http://localhost:3000

# 2. Frontend (yeni terminal)
cd games-frontend/okey-client
npm install
npm run dev            # http://localhost:5173 veya 3001/3002
```

### Testler

```bash
cd game-server
npm test              # 109 unit + integration + WS E2E
npm run test:cov      # coverage raporu

# Load testler (k6 gerekli)
k6 run load-tests/health.k6.js
k6 run load-tests/auth-register-login.k6.js
```

### Migration

```bash
cd game-server
# Yeni migration olustur (entity degisikligi sonrasi)
npm run migration:generate -- -n AddSomeColumn

# Calistir (prod'da NODE_ENV=production + migration:run)
NODE_ENV=production npm run migration:run
```

## API Endpointleri

### Public
| Method | Path | Aciklama |
|--------|------|----------|
| GET | `/health` | Liveness + readiness (DB + Redis ping) |
| GET | `/healthz` | Hizli liveness (uptime) |
| GET | `/metrics` | Prometheus scrape |
| POST | `/auth/register` | Kayit (bcrypt + JWT) |
| POST | `/auth/login` | Giris |
| POST | `/auth/refresh` | Token yenile |
| GET | `/launch/consume?token=...` | Operator launch flow tuketim |

### JWT gerekli (`Authorization: Bearer`)
| Method | Path | Rol |
|--------|------|-----|
| GET | `/auth/me` | any |
| GET | `/bonus/daily` | any |
| POST | `/bonus/daily/claim` | any |

### Admin (`@Roles('admin')`)
| Method | Path | Aciklama |
|--------|------|----------|
| GET | `/admin/users?limit=50` | Son N user |
| GET | `/admin/rooms` | Aktif oda listesi |
| GET | `/admin/stats` | Toplam istatistik |
| GET/POST | `/operators` | Operator CRUD |
| POST | `/operators/launch-tokens` | Launch token uret |

### Operator (`X-Api-Key: <plain>`)
| Method | Path |
|--------|------|
| GET | `/wallet/balance?playerId=X` |
| POST | `/wallet/debit` |
| POST | `/wallet/credit` |
| POST | `/wallet/rollback` |

### WebSocket events
Detayli liste: [CLAUDE.md §6](CLAUDE.md#6-websocket-protocol)

## Mimari Notlari

- **Server authoritative**: Oyun state tamamen backend'de; client sadece render
- **Atomic finansal**: saveGameResult + wallet ops `manager.transaction()` + `pessimistic_write` lock
- **Idempotency**: Wallet debit/credit'te aynı `idempotencyKey` → no-op (double-charge koruma)
- **Graceful shutdown**: SIGTERM → timer cleanup → room persist → app.close()
- **Rate limit**: HTTP throttle (10/s global) + WS per-event cooldown middleware
- **Multi-instance**: Redis Socket.IO adapter → pub/sub across N servers

## Deploy

### Docker Compose (staging/single host)

```bash
docker compose up -d --scale game-server=2  # 2 instance load balancing
```

### GHA CI/CD
- `ci.yml`: her push/PR → lint + test + build
- `release.yml`: `v*.*.*` tag push → GHCR image push (`ghcr.io/{repo}/game-server:latest`)

### Kubernetes (orneq yapilanma)
- game-server Deployment (replicas=3)
- Redis StatefulSet veya managed (ElastiCache/Cloud Memorystore)
- MySQL Cloud SQL / RDS
- Ingress: path `/api/*` → game-server, `/*` → nginx frontend
- Prometheus scrape `/metrics`, Grafana dashboard [ops/grafana/alvexa-dashboard.json](ops/grafana/alvexa-dashboard.json)

## Monitoring

- **Logs**: NestJS Logger (context tabanli, prod'da JSON formata dönüş planlı)
- **Metrics**: `alvexa_active_sockets`, `alvexa_games_played_total`, `alvexa_wallet_ops_total{type}`, `alvexa_auth_ops_total{type,status}`, `alvexa_ws_events_total{event}` + Node defaults
- **Alerts**: [ops/grafana/alerts.yml](ops/grafana/alerts.yml) — 8 rule (critical/warning/info)
- **Errors**: Sentry (PII scrubbed — password/apiKey/token redact)

## Admin Kullanici Atama

Register sonrasi kullaniciya `admin` rolu vermek icin:

```sql
UPDATE users SET role = 'admin' WHERE username = 'seyhkaya';
```

## Operator Ekleme (B2B)

```bash
# Admin token ile
curl -X POST http://localhost:3000/operators \
  -H "Authorization: Bearer <admin-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Casino X","slug":"casino-x"}'

# Response'da PLAIN apiKey doner — bir daha gosterilmez, mutlaka sakla
# {
#   "operator": { "id": "...", "slug": "casino-x", ... },
#   "apiKey": "abc123def456...",
#   "warning": "API key'i guvenli bir yerde saklayin. Tekrar gosterilmeyecek."
# }

# Operator artik Wallet API kullanabilir:
curl http://localhost:3000/wallet/balance?playerId=X1 \
  -H "X-Api-Key: abc123def456..."
```

## Katki

Issue/PR acmadan once:
```bash
cd game-server && npm test && npx tsc --noEmit
cd games-frontend/okey-client && npx tsc --noEmit
```

CI zorunlu: `ci.yml` testler + build geçmeli.

## Lisans / License

[MIT](LICENSE) © 2026 Şeyhmus Kaya

---

## 👤 Author

**Şeyhmus Kaya** — Full-Stack Developer
[github.com/SeyhmusKaya](https://github.com/SeyhmusKaya) · seyhkaya21@gmail.com
