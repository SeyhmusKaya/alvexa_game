# Changelog

Alvexa Game Server + Client.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) + [SemVer](https://semver.org/).

## [Unreleased]

### Added — Production Readiness Sprint (2026-04-19)

#### Backend — Security & Auth
- **JWT auth** — `@nestjs/jwt` + `bcrypt` (10 rounds), access 15m + refresh 7d, rotation on refresh
- **Endpoints**: `POST /auth/register` `/login` `/refresh`, `GET /auth/me` (JWT guard)
- **`JwtAuthGuard` + `@Roles('admin')`** decorator (src/auth/jwt-auth.guard.ts)
- **`BruteForceGuard`** — IP-based login protection (5 fail / 10m → 15m block, 429)
- **Token revocation** — `User.tokenVersion` + refresh payload `v` → admin force-logout invalidates
- **WS handshake JWT** — socket.handshake.auth.token → client.data.auth
- **Input validation** — 12 DTO + class-validator + ValidationPipe
- **Rate limiting** — HTTP throttler (short/medium/long) + WS middleware (per-event cooldown)
- **CSPRNG** — shuffle + dealer + bot discard → `crypto.randomInt`
- **Financial atomicity** — saveGameResult + wallet ops `manager.transaction()` + pessimistic_write lock
- **CORS whitelist** — localhost dev + prod env `CORS_ORIGIN` (comma-separated)

#### Backend — Provider Platform (Faz 8)
- **`Operator` entity** — slug + bcrypt apiKey hash + walletEndpoint + commission + status
- **`SessionToken` entity** — launch URL flow (5min TTL, one-shot consume)
- **`OperatorService`** — create (+ plain key return), verifyApiKey, launch token CRUD
- **`OperatorController`** — `/operators` CRUD + `/operators/launch-tokens` (admin only)
- **`LaunchController`** — `GET /launch/consume?token=...` (public, client-facing)
- **`WalletController`** — Seamless Wallet API: `/wallet/balance|debit|credit|rollback` (X-Api-Key guard)
- **Idempotency** — `Transaction.idempotencyKey` (unique partial index), double-charge protection
- **`OperatorWalletClient`** — true seamless HTTP proxy: `operator.walletEndpoint` set ise operator'un webhook'una POST. Retry (2x exponential backoff 100/200/400ms), 5s timeout, 4xx=no-retry/5xx=retry. Headers: `X-Alvexa-Operator-Id`, `X-Idempotency-Key`. WalletService hybrid mode: endpoint var → proxy + local cache mirror, yok → internal wallet.
- **Game flow → wallet settle** — `saveGameResult` operator-backed oyunculari (`username` pattern `op:{slug}:{playerId}`) algilar. Internal tx icinde chip mutation SKIP edilir; tx commit sonrasi `WalletService.credit/debit` ile settle. Idempotency key: `game:{roomId}:round:{N}:{username}`. Slug bazli operator cache (tek lookup per slug). Hata durumunda prominent log + manuel reconcile (idempotent retry ile). Non-operator kullanicilar icin mevcut internal chip mutation akisi aynen kalir.

#### Backend — Refactor
- **TurnEngine helpers extract** — `src/game/turn-timer.ts` icinde `startTurnTimer/extendTurnTimer/clearTurnTimer` pure helper'lari. GameService wrapper'lari fire callback olarak `handleTurnTimeout`'u kablolar. Raw `setTimeout` orchestration tek yere alindi, game.service.ts'den 30+ satir cikti.

#### Tests — E2E Coverage
- **Full game round E2E** — `src/game/full-round.e2e.spec.ts` (3 test): 4-bot oda kurulumu (deck/hand invariant 106 tas), deck tukenene kadar playBotTurn cycle, turn rotation.
- **Toplam**: 151 test / 16 suite (143→151).

#### Frontend — Refactor
- **Icon drawers extract** — `games-frontend/okey-client/src/game/ui/icons.ts` (144 satir) pure Phaser.Graphics drawers: `drawIconChat/Sound/Trophy/Exit/Settings`. Okey101Scene.ts 5480 → 5338 satir. Call site'lar `this.drawIconX` → direct import'a cevrildi.
- **Okey101Scene.ts tam parcalama** — 4853 satir → 1602 satir (%67 azalma). 7 manager + 1 handler çıkartıldı:
  - `managers/SoundManager.ts` — ses efektleri
  - `managers/DiscardManager.ts` — 4 atik yigini render/etkilesim
  - `managers/PlayerUI.ts` — 4 oyuncu karti, avatar, skor
  - `managers/TurnManager.ts` — timer bari, tur kontrolu
  - `managers/ActionButtons.ts` — seri/cift ac, isle, topla butonlari
  - `managers/BoardRenderer.ts` — masa grid, gosterge, deste, mod kolonu (~558 satir)
  - `managers/RackManager.ts` — istaka slotlari, drag-and-drop, tile render (~1287 satir)
  - `handlers/GameEventHandler.ts` — tum server event handler'lari (17 method, ~1043 satir)
  - Delegate wrapper temizligi: 9 one-liner metot kaldirildi, call site'lar dogrudan manager'a yonlendirildi

#### Observability & Logging
- **Winston structured logging** — `src/logger.ts` + `WinstonModule.createLogger`. Prod: JSON (timestamp + level + context + message + stack). Dev: nestLike renkli pretty. `LOG_LEVEL` env override; `NODE_ENV=production` → info, dev → debug.
- **Frontend Sentry** — `@sentry/browser`, `src/instrument.ts` (DSN opsiyonel, no-op fallback). PII scrubber (password/token/secret/auth keys). Global `error` + `unhandledrejection` handlers → `captureException`. Login/logout akisinda `setSentryUser`. Bootstrap'te persisted profile varsa context set. `VITE_SENTRY_DSN` + `VITE_SENTRY_ENV` env ile konfigure.
- **Audit trail** — `balanceBefore/After`, `operatorId` columns on Transaction

#### Backend — Bonuses
- **Daily bonus** — `GET /bonus/daily` (status) + `POST /bonus/daily/claim` (24h cooldown, +100 chip, atomic)
- **INITIAL_BONUS** — register → 1000 chip + transaction log (not on guest upgrade)

#### Backend — Admin
- **Admin API** — `/admin/users` `/admin/rooms` `/admin/stats`
- **Force-logout-all** — `POST /admin/users/:id/logout-all` (tokenVersion++)
- **Chip adjustment** — `POST /admin/users/:id/adjust-chips` (audit trail + pessimistic lock)
- **Room close** — `POST /admin/rooms/:id/close` (force cleanup)

#### Backend — Observability
- **Prometheus `/metrics`** — 5 custom + Node defaults
  - `alvexa_active_sockets` (gauge)
  - `alvexa_games_played_total` (counter)
  - `alvexa_wallet_ops_total{type}` (counter, debit/credit/rollback)
  - `alvexa_auth_ops_total{type,status}` (register/login/refresh × success/fail)
  - `alvexa_ws_events_total{event}` (counter)
- **Sentry** — opsiyonel DSN, PII scrubbing (auth/password/apiKey/token redact)
- **Enhanced `/health`** — DB + Redis ping + 503 on DB fail
- **`/healthz`** — hızlı liveness (k8s probe)
- **Grafana dashboard** — `ops/grafana/alvexa-dashboard.json` (8 panel)
- **Alert rules** — `ops/grafana/alerts.yml` (8 rule: GameServerDown, DatabaseUnreachable, HighSockets, EventLoopLag, HeapHigh, AuthFailureSpike, WalletRollbackSpike, NoGamesPlayed)

#### Backend — Scale & Ops
- **Redis Socket.IO adapter** — `@socket.io/redis-adapter` + `ioredis`, multi-instance ready
- **Graceful shutdown** — `enableShutdownHooks()` + SIGTERM/SIGINT handlers + `OnApplicationShutdown` hook (room persist + timer cleanup)
- **Migration infra** — `src/data-source.ts` + scripts (generate/run/revert/show)
- **Structured logging** — NestJS Logger (context-based)
- **ConfigModule + .env** — typed config access

#### Backend — Refactor (Faz 2)
- **`game.types.ts`** — Player, GameSettings, GameRoom interfaces extracted
- **`scoring-engine.ts`** — `calculateScoresFor` pure function (120 lines)
- **`bot-heuristics.ts`** — `pickBestDiscardIndex` pure function (tests: 6)
- **`services/RoomManager.ts`** — Oda CRUD, DB persist, joinRoom, evict, cleanup, league stats (544 lines); game.service.ts 488 satir azaldi
- **`services/DisconnectHandler.ts`** — Grace period, bot conversion, reconnect handling (287 lines); circular import yoktur (callback pattern)
- **`services/TurnEngine.ts`** — startTurnTimer, extendTurnTimer, advanceTurn, handleTimeout (116 lines); callback pattern ile revertPickDiscard/playBotTurn delegeleri

#### Client — UX
- **SplashScene** — premium yuklenme ekrani (halo pulse, parallax tiles, logo shimmer, progress bar + sparkles)
- **10+ animasyon** — cascade open, discard arc, turn pulse, timer flash, confetti, draw fly, pick fly, chat bubble, emoji pop
- **ChatPanel + ChatBubble** — in-scene konusma balonu + emoji panel
- **HintSystem** — lobide/oyun içi `hint_request/response`
- **SettingsModal** — ses/toggle/slider
- **HowToPlayModal** — 8 slide carousel (giris, gosterge, seri/cift, acma, sira, pick, isle, bitis)
- **LoginModal** — register/login toggle, localStorage token persist, guest upgrade
- **Daily bonus button** — lobide status + claim
- **GameResultOverlay** — complete redesign (hero glow, confetti, profit/loss card)
- **authFetch.ts** — 401 → auto-refresh → retry (tek-uçuşlu pattern)
- **Folded mode UI** — "Min X puan" pill + Pas Gec butonu
- **Geri Al (Undo)** — dispatch: open (101 ceza) / process (no penalty) / batch (reject)
- **Taş İşleme** — manuel drag + `TAŞLARI İŞLE` toplu (batch flag)

#### DevOps
- **Dockerfile** — backend (multi-stage alpine + non-root + HEALTHCHECK) + frontend (Vite → nginx)
- **docker-compose.yml** — mysql 8 + redis 7 + game-server + okey-client (healthcheck-gated)
- **GitHub Actions CI** — `ci.yml` (test + build), `release.yml` (ghcr.io push on tag)
- **k6 load tests** — `health.k6.js`, `auth-register-login.k6.js`

#### Docs
- **README.md** (root) — architecture diagram, getting started, API tables, operator ekleme
- **Swagger/OpenAPI** — `/docs` endpoint (BearerAuth + ApiKey schemes)

#### Testing
- **151 tests / 16 specs** — unit + integration + WS E2E (socket.io-client)
  - auth.service.spec (12): register/login/refresh/me/bcrypt
  - bonus.service.spec (8): status/claim/cooldown
  - operator.service.spec (12): CRUD, apiKey, launch tokens
  - wallet.service.spec (5): balance/credit/debit/idempotency
  - bot-heuristics.spec (6): discard heuristic
  - ws.e2e.spec (2): handshake + list_rooms
  - game-flow.integration.spec (7): end-to-end bot-driven rooms

### Security fixes (session closed)
- BUG-001 (fullStateDebug) — opponent hands leaked to all clients → serializeRoomForPlayer per-player hand masking
- BUG-002 (duplicate WS listeners)
- BUG-003 (negative chip) + financial audit (loser DB deduct + winner net + commission integrity)
- BUG-004 (winnerIds type inconsistency)
- BUG-006 (Gateway can't broadcast from Service) — `room.onAutoRestart` callback
- BUG-007 (game_started hand masking)

## Legacy — pre-session baseline
- NestJS 11 + Socket.IO 4 + TypeORM + MySQL
- Phaser 3.90 + Vite 7
- 101 Okey oyun mantigi (106 tas, dealer 22/21, finish types, folded mode schema, pick discard, swap joker)
- Lobby UI + room grid + leagues + filters
