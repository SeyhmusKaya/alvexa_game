import { Injectable, OnModuleInit } from '@nestjs/common';
import * as promClient from 'prom-client';

/**
 * Prometheus metric'leri — GameService + Gateway taraftan counter/gauge update edilir.
 * /metrics endpoint'i Prometheus scrape'i icin text-based format doner.
 *
 * Default metrics: Node process stats (GC, memory, CPU), HTTP duration vs.
 * Custom metrics:
 *  - alvexa_active_rooms (gauge) — aktif oda sayisi
 *  - alvexa_active_sockets (gauge) — baglanti sayisi
 *  - alvexa_games_played_total (counter) — her round sonunda artar
 *  - alvexa_wallet_ops_total{type=debit|credit|rollback} (counter) — seamless wallet
 *  - alvexa_ws_events_total{event} (counter) — event sayaci
 */
@Injectable()
export class MetricsService implements OnModuleInit {
  public readonly registry = new promClient.Registry();

  public readonly activeRooms = new promClient.Gauge({
    name: 'alvexa_active_rooms',
    help: 'Suanki aktif oda sayisi',
    registers: [this.registry],
  });

  public readonly activeSockets = new promClient.Gauge({
    name: 'alvexa_active_sockets',
    help: 'Suanki WebSocket baglanti sayisi',
    registers: [this.registry],
  });

  public readonly gamesPlayed = new promClient.Counter({
    name: 'alvexa_games_played_total',
    help: 'Tamamlanan oyun sayisi',
    registers: [this.registry],
  });

  public readonly walletOps = new promClient.Counter({
    name: 'alvexa_wallet_ops_total',
    help: 'Seamless wallet islem sayisi',
    labelNames: ['type'] as const,
    registers: [this.registry],
  });

  public readonly wsEvents = new promClient.Counter({
    name: 'alvexa_ws_events_total',
    help: 'WebSocket event sayaci',
    labelNames: ['event'] as const,
    registers: [this.registry],
  });

  public readonly authOps = new promClient.Counter({
    name: 'alvexa_auth_ops_total',
    help: 'Register/login/refresh sayaci',
    labelNames: ['type', 'status'] as const,
    registers: [this.registry],
  });

  onModuleInit() {
    // Node default metrikleri (GC, memory, CPU) ayni registry'ye ekle
    promClient.collectDefaultMetrics({
      register: this.registry,
      prefix: 'alvexa_',
    });
  }

  /** Prometheus text format doner — /metrics endpoint icin */
  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  /** Content-Type header */
  get contentType(): string {
    return this.registry.contentType;
  }
}
