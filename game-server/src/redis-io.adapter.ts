import { IoAdapter } from '@nestjs/platform-socket.io';
import { INestApplicationContext, Logger } from '@nestjs/common';
import { ServerOptions } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';

/**
 * Socket.IO Redis adapter — multi-instance horizontal scaling.
 *
 * REDIS_URL env var set edilmisse Redis adapter aktif olur → N sunucu ayni oda'yi
 * paylasir (gateway'den gateway'e emit cross-instance propage eder).
 *
 * REDIS_URL yoksa default IoAdapter (in-memory). Dev/single-instance icin yeterlidir.
 *
 * Usage (main.ts):
 *   const redisAdapter = new RedisIoAdapter(app);
 *   await redisAdapter.connectToRedis();
 *   app.useWebSocketAdapter(redisAdapter);
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor?: ReturnType<typeof createAdapter>;

  constructor(app: INestApplicationContext) {
    super(app);
  }

  async connectToRedis(): Promise<void> {
    const url = process.env.REDIS_URL;
    if (!url) {
      this.logger.log('REDIS_URL not set — using in-memory Socket.IO adapter (single instance).');
      return;
    }

    this.logger.log(`Connecting Socket.IO adapter to Redis: ${url.replace(/:[^:@]+@/, ':***@')}`);

    const pubClient = new Redis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
    const subClient = pubClient.duplicate();

    pubClient.on('error', (err) => this.logger.error('Redis pub error:', err.message));
    subClient.on('error', (err) => this.logger.error('Redis sub error:', err.message));

    // Ready olmasini bekle (her iki client da)
    await Promise.all([
      new Promise<void>((resolve) => pubClient.once('ready', () => resolve())),
      new Promise<void>((resolve) => subClient.once('ready', () => resolve())),
    ]);

    this.adapterConstructor = createAdapter(pubClient, subClient);
    this.logger.log('Socket.IO Redis adapter ready — multi-instance mode active.');
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const server = super.createIOServer(port, options);
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }
    return server;
  }
}
