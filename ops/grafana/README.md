# Grafana Dashboard — Alvexa Game Server

## Import

1. Grafana UI → **Dashboards** → **Import**
2. Upload JSON: `alvexa-dashboard.json`
3. Prometheus datasource sec (`uid: prometheus`)

## Prometheus scrape config

Prometheus `prometheus.yml` icine:

```yaml
scrape_configs:
  - job_name: 'alvexa-game-server'
    scrape_interval: 15s
    static_configs:
      - targets: ['game-server:3000']  # docker-compose network icinden
    metrics_path: /metrics
```

Multi-instance icin Kubernetes service discovery veya DNS SRV kullan.

## Paneller

| Panel | Metrik | Aciklama |
|---|---|---|
| Active WebSocket Connections | `alvexa_active_sockets` | Anlik baglanti sayisi, threshold'lu |
| Games Played (rate/5m) | `alvexa_games_played_total` | Dakikalik oyun sayisi |
| Wallet Ops /sec | `alvexa_wallet_ops_total{type}` | debit/credit/rollback throughput |
| Sockets over time | `alvexa_active_sockets` | Instance bazinda trend |
| Heap Used (MB) | `alvexa_process_heap_bytes` | Memory leak tespiti |
| Event Loop Lag (p99) | `alvexa_nodejs_eventloop_lag_p99_seconds` | Node event loop saglıgı |
| Auth Ops | `alvexa_auth_ops_total{type,status}` | register/login basari oranlari |
| WS Events (top 10) | `alvexa_ws_events_total{event}` | En cok tetiklenen event'ler |

## Alert ornekleri (gelecek)

```yaml
# Socket baglantisi 5000 uzerindeyken warning
- alert: HighSocketCount
  expr: sum(alvexa_active_sockets) > 5000
  for: 5m
  labels: { severity: warning }

# DB ping fail → critical
- alert: DatabaseDown
  expr: up{job="alvexa-game-server"} == 0
  for: 1m
  labels: { severity: critical }

# Event loop lag > 100ms p99 → warning
- alert: EventLoopLag
  expr: alvexa_nodejs_eventloop_lag_p99_seconds > 0.1
  for: 10m
  labels: { severity: warning }
```
