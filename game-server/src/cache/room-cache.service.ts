/**
 * RoomCacheService — Redis hot-cache layer for GameRoom state.
 *
 * Mimarisi:
 *  - In-memory Map<string, GameRoom> birincil state kaynagi olmaya devam eder.
 *  - Redis, DB'den daha hizli yeniden yukleme saglar (sunucu restart'i).
 *  - Redis down/unreachable ise tum metodlar sessizce devam eder (no-throw).
 *
 * Non-serializable alanlar DAHIL EDILMEZ:
 *   timer, onAutoRestart, onTimeout, disconnectTimers, pendingStart
 *
 * skippedPlayers (Set<number>) → JSON array olarak saklanir, geri donusturulur.
 */

import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { GameRoom } from '../game/game.types';

/** TTL saniye cinsinden (1 saat) */
const ROOM_TTL_SECONDS = 3600;
const KEY_PREFIX = 'room:';

/**
 * Redis'e kaydedilebilir alan listesi.
 * Non-serializable alanlar (timer, callbacks, disconnectTimers) haric.
 */
const SERIALIZABLE_FIELDS: Array<keyof GameRoom> = [
  'id',
  'players',
  'deck',
  'discardPiles',
  'indicator',
  'jokerColor',
  'jokerValue',
  'turnIndex',
  'dealerIndex',
  'isGameStarted',
  'settings',
  'currentRound',
  'maxSeriesOpenValue',
  'maxPairOpenCount',
  'lastCalculatedRound',
  'currency',
  'pot',
  'turnDuration',
  'turnStartTime',
  '_timeoutRevertInfo',
  // skippedPlayers Set -> Array olarak ozel islenir
];

@Injectable()
export class RoomCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(RoomCacheService.name);
  private client: Redis | null = null;
  private isReady = false;

  constructor(private readonly configService: ConfigService) {
    const url = this.configService.get<string>('REDIS_URL', 'redis://localhost:6379');

    try {
      this.client = new Redis(url, {
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        lazyConnect: true,
      });

      this.client.on('ready', () => {
        this.isReady = true;
        this.logger.log('RoomCacheService: Redis connected and ready.');
      });

      this.client.on('error', (err: Error) => {
        // Sadece ilk kez veya arada bir logla — spam engelle
        if (this.isReady) {
          this.logger.warn(`RoomCacheService: Redis error — ${err.message}`);
        }
        this.isReady = false;
      });

      this.client.on('close', () => {
        this.isReady = false;
      });

      // Baglantıyı baslatmayı dene (basarisiz olsa da atla)
      this.client.connect().catch((err: Error) => {
        this.logger.warn(`RoomCacheService: Redis initial connect failed — ${err.message}. Cache disabled.`);
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`RoomCacheService: Could not create Redis client — ${msg}. Cache disabled.`);
      this.client = null;
    }
  }

  // ---------------------------------------------------------------------------
  // LIFECYCLE
  // ---------------------------------------------------------------------------

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        // Sessizce yoksay
      }
    }
  }

  // ---------------------------------------------------------------------------
  // HELPERS
  // ---------------------------------------------------------------------------

  private roomKey(roomId: string): string {
    return `${KEY_PREFIX}${roomId}`;
  }

  /**
   * GameRoom nesnesinden yalnizca serializable alanlari alir.
   * skippedPlayers Set → Array donusumu dahil.
   */
  private serialize(room: GameRoom): string {
    const obj: Record<string, unknown> = {};

    for (const field of SERIALIZABLE_FIELDS) {
      if (field in room) {
        obj[field] = (room as unknown as Record<string, unknown>)[field];
      }
    }

    // skippedPlayers: Set<number> → number[]
    obj['skippedPlayers'] = room.skippedPlayers
      ? Array.from(room.skippedPlayers)
      : [];

    return JSON.stringify(obj);
  }

  /**
   * JSON string'i Partial<GameRoom>'a donusturur.
   * skippedPlayers Array → Set<number> donusumu dahil.
   * Non-serializable alanlar (timer vb.) baslatilmaz.
   */
  private deserialize(json: string): Partial<GameRoom> {
    const parsed = JSON.parse(json) as Record<string, unknown>;

    // skippedPlayers: number[] → Set<number>
    const skippedArr = parsed['skippedPlayers'];
    if (Array.isArray(skippedArr)) {
      parsed['skippedPlayers'] = new Set<number>(skippedArr as number[]);
    } else {
      parsed['skippedPlayers'] = new Set<number>();
    }

    // disconnectTimers: in-memory only, bos Map ile basla
    (parsed as Record<string, unknown>)['disconnectTimers'] = new Map<string, NodeJS.Timeout>();

    return parsed as Partial<GameRoom>;
  }

  // ---------------------------------------------------------------------------
  // PUBLIC API
  // ---------------------------------------------------------------------------

  /**
   * Oda state'ini Redis'e yazar. TTL: 3600s.
   * Fire-and-forget kullanim icin — hata loglanir ama throw edilmez.
   */
  async setRoom(room: GameRoom): Promise<void> {
    if (!this.client || !this.isReady) return;

    try {
      const key = this.roomKey(room.id);
      const value = this.serialize(room);
      await this.client.set(key, value, 'EX', ROOM_TTL_SECONDS);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`RoomCacheService.setRoom failed for ${room.id}: ${msg}`);
    }
  }

  /**
   * Oda state'ini Redis'ten alir.
   * Cache miss veya Redis hatasi → null doner.
   */
  async getRoom(roomId: string): Promise<Partial<GameRoom> | null> {
    if (!this.client || !this.isReady) return null;

    try {
      const key = this.roomKey(roomId);
      const value = await this.client.get(key);
      if (!value) return null;
      return this.deserialize(value);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`RoomCacheService.getRoom failed for ${roomId}: ${msg}`);
      return null;
    }
  }

  /**
   * Tek bir odayi Redis'ten siler.
   */
  async deleteRoom(roomId: string): Promise<void> {
    if (!this.client || !this.isReady) return;

    try {
      await this.client.del(this.roomKey(roomId));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`RoomCacheService.deleteRoom failed for ${roomId}: ${msg}`);
    }
  }

  /**
   * Tum "room:*" keylerini SCAN ile alir, mget ile parse eder.
   * Redis down ise bos dizi doner.
   */
  async getAllRooms(): Promise<Partial<GameRoom>[]> {
    if (!this.client || !this.isReady) return [];

    try {
      const keys: string[] = [];
      let cursor = '0';

      // SCAN ile tum room: keylerini topla
      do {
        const [nextCursor, found] = await this.client.scan(
          cursor,
          'MATCH',
          `${KEY_PREFIX}*`,
          'COUNT',
          100,
        );
        cursor = nextCursor;
        keys.push(...found);
      } while (cursor !== '0');

      if (keys.length === 0) return [];

      const values = await this.client.mget(...keys);
      const rooms: Partial<GameRoom>[] = [];

      for (const value of values) {
        if (!value) continue;
        try {
          rooms.push(this.deserialize(value));
        } catch {
          // Bozuk JSON'u atla
        }
      }

      return rooms;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`RoomCacheService.getAllRooms failed: ${msg}`);
      return [];
    }
  }
}
