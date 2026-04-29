# Load Tests (k6)

Alvexa game server icin performans ve kapasite testleri.

## Kurulum

- [k6](https://k6.io/docs/get-started/installation/) kur
- Game server calisir durumda olmali (varsayilan `http://localhost:3000`)

## Calistirma

```bash
# Default (localhost:3000)
k6 run load-tests/health.k6.js

# Farkli host
BASE_URL=https://staging.alvexa.com k6 run load-tests/health.k6.js

# Cloud / summary json
k6 run --out json=results.json load-tests/health.k6.js

# Auth flow (50 VU, 5 iter = 50 register)
k6 run load-tests/auth-register-login.k6.js
# Sonra DB temizligi:
#   mysql> DELETE FROM users WHERE username LIKE 'k6_%';
```

## Scripts

### `health.k6.js`
Basit smoke: `/health` endpoint'i 50 VU ile 30sn yuk altinda test eder.
**Eşikler**: p95 < 200ms, p99 < 500ms, error < %1.

### `auth-register-login.k6.js`
Register → /auth/me → refresh akisi. Her VU kendi username olusturur.
**Eşikler**: p95 < 500ms, checks > %95.

## Gelecek scripts

- `ws-join-game.k6.js` — socket.io-client ile 100 concurrent player, tam oyun cyclesi
- `wallet-throughput.k6.js` — Seamless Wallet debit/credit throughput
- `room-creation-scale.k6.js` — 500 oda olusumu performansi

## Onerilen hedefler (prod)

| Metrik | Hedef |
|---|---|
| /health p99 | < 50ms |
| /auth/login p95 | < 200ms (bcrypt 10 rounds) |
| WS event round-trip | < 100ms |
| Concurrent WS connections | 5000+ |
| Aktif oda kapasitesi | 1000+ (tek instance) |
| Throughput (rps) | > 500 (tek instance) |
