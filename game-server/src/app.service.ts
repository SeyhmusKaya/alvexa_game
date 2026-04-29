import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Redis } from 'ioredis';
import { User } from './game/entity/user.entity';

export interface HealthReport {
  status: 'ok' | 'degraded' | 'down';
  service: string;
  timestamp: string;
  uptimeSec: number;
  node: string;
  env: string;
  memory: { rss: string; heapUsed: string; heapTotal: string };
  deps: {
    database: { status: 'ok' | 'fail'; latencyMs?: number; error?: string };
    redis: { status: 'ok' | 'fail' | 'not-configured'; latencyMs?: number; error?: string };
  };
}

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);
  private redis?: Redis | null;

  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {
    // Lazy Redis client — sadece REDIS_URL set ise bag kurar
    if (process.env.REDIS_URL) {
      try {
        this.redis = new Redis(process.env.REDIS_URL, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          connectTimeout: 2000,
        });
        this.redis.on('error', (err) => this.logger.warn(`Redis ping error: ${err.message}`));
      } catch (err) {
        this.logger.error('Redis init failed:', err);
        this.redis = null;
      }
    }
  }

  getHello(): string {
    return 'Hello World!';
  }

  async getMe(): Promise<User | null> {
    const user = await this.userRepository.findOne({ where: { username: 'admin' } });
    if (user) return user;
    return this.userRepository.findOne({ where: {} });
  }

  /**
   * Detayli health raporu — DB + Redis ping ile birlikte.
   * Monitoring/readiness probe: status='ok' → 200, 'degraded' → 200, 'down' → 503.
   */
  async getHealth(): Promise<HealthReport> {
    const mem = process.memoryUsage();

    // DB ping — timeout 1500ms
    const dbPing = await this.pingDb();
    // Redis ping — timeout 1500ms (yoksa 'not-configured')
    const redisPing = await this.pingRedis();

    let status: HealthReport['status'] = 'ok';
    if (dbPing.status === 'fail') status = 'down';
    else if (redisPing.status === 'fail') status = 'degraded';

    return {
      status,
      service: 'alvexa-game-server',
      timestamp: new Date().toISOString(),
      uptimeSec: Math.floor(process.uptime()),
      node: process.version,
      env: process.env.NODE_ENV || 'development',
      memory: {
        rss: Math.round(mem.rss / 1024 / 1024) + 'MB',
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024) + 'MB',
        heapTotal: Math.round(mem.heapTotal / 1024 / 1024) + 'MB',
      },
      deps: {
        database: dbPing,
        redis: redisPing,
      },
    };
  }

  private async pingDb(): Promise<HealthReport['deps']['database']> {
    const start = Date.now();
    try {
      await Promise.race([
        this.dataSource.query('SELECT 1'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500)),
      ]);
      return { status: 'ok', latencyMs: Date.now() - start };
    } catch (err: any) {
      return { status: 'fail', error: err?.message || String(err) };
    }
  }

  private async pingRedis(): Promise<HealthReport['deps']['redis']> {
    if (!this.redis) return { status: 'not-configured' };
    const start = Date.now();
    try {
      await Promise.race([
        this.redis.ping(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500)),
      ]);
      return { status: 'ok', latencyMs: Date.now() - start };
    } catch (err: any) {
      return { status: 'fail', error: err?.message || String(err) };
    }
  }
}
