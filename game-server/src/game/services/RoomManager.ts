/**
 * RoomManager — Oda CRUD, DB persist, oyuncu ekleme/cikarma.
 * game.service.ts'den cikartilmistir. GameService bu servise delege eder.
 */

import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Socket } from 'socket.io';

import { User } from '../entity/user.entity';
import { Room } from '../entity/room.entity';
import { INITIAL_CHIPS } from '../game.constants';
import { parseBetAmount, LEAGUES } from '../league.constants';
import type { Player, GameSettings, GameRoom } from '../game.types';
import { RoomCacheService } from '../../cache/room-cache.service';

@Injectable()
export class RoomManager {
  private readonly logger = new Logger(RoomManager.name);
  private rooms: Map<string, GameRoom> = new Map();

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Room)
    private readonly roomRepository: Repository<Room>,
    @Optional()
    private readonly roomCache?: RoomCacheService,
  ) {}

  // ---------------------------------------------------------------------------
  // MAP ACCESS
  // ---------------------------------------------------------------------------

  /** Oda ID'si ile odayi dondur, bulunamazsa null. */
  getRoom(roomId: string): GameRoom | null {
    return this.rooms.get(roomId) ?? null;
  }

  /** Tum oda Map'ine erisim (GameService'in diger metodlari icin). */
  getAllRoomsMap(): Map<string, GameRoom> {
    return this.rooms;
  }

  /** Lobi icin oda listesi (sadece gerekli alanlar). */
  getRooms(): any[] {
    const roomList: any[] = [];
    this.rooms.forEach((room) => {
      const realPlayerCount = room.players.filter(p => p !== null && !p.isBot).length;
      roomList.push({
        id: room.id,
        players: realPlayerCount,
        maxPlayers: 4,
        betAmount: room.settings.betAmount,
        gameMode: room.settings.gameMode,
        settings: room.settings,
        isGameStarted: room.isGameStarted,
        currency: room.currency,
      });
    });
    return roomList;
  }

  // ---------------------------------------------------------------------------
  // LEAGUE HELPERS (rooms map bağımlı)
  // ---------------------------------------------------------------------------

  getLeaguesWithStats() {
    const list = [...LEAGUES].sort((a, b) => a.order - b.order);
    return list.map(league => {
      let activeRooms = 0;
      let onlinePlayers = 0;
      let availableTables = 0;
      this.rooms.forEach(room => {
        const bet = parseBetAmount(room.settings?.betAmount);
        if (bet < league.minBet || bet > league.maxBet) return;
        const reals = room.players.filter(p => p !== null && !p.isBot).length;
        if (reals > 0) activeRooms++;
        onlinePlayers += reals;
        if (!room.isGameStarted && room.players.filter(p => p !== null).length < 4) availableTables++;
      });
      return { ...league, activeRooms, onlinePlayers, availableTables };
    });
  }

  getRoomsByLeague(leagueId: string): any[] {
    const league = LEAGUES.find(l => l.id === leagueId);
    if (!league) return [];
    const result: any[] = [];
    this.rooms.forEach(room => {
      const bet = parseBetAmount(room.settings?.betAmount);
      if (bet < league.minBet || bet > league.maxBet) return;
      const reals = room.players.filter(p => p !== null && !p.isBot).length;
      result.push({
        id: room.id,
        players: reals,
        maxPlayers: 4,
        betAmount: room.settings.betAmount,
        bet,
        gameMode: room.settings.gameMode,
        settings: room.settings,
        isGameStarted: room.isGameStarted,
        currency: room.currency,
        leagueId: league.id,
      });
    });
    return result;
  }

  // ---------------------------------------------------------------------------
  // ROOM CREATION
  // ---------------------------------------------------------------------------

  /** Saf GameRoom nesnesi olusturur (DB'ye kaydetmez). */
  createRoomObject(roomId: string, settings?: GameSettings, currency: string = 'TL'): GameRoom {
    const defaultSettings: GameSettings = {
      betAmount: '5-100 TL',
      gameMode: 'Standard',
      isCoop: false,
      isAssisted: true,
      isFolded: false,
      totalRounds: 1,
    };

    return {
      id: roomId,
      players: [null, null, null, null],
      deck: [],
      discardPiles: [[], [], [], []],
      indicator: null,
      jokerColor: null,
      jokerValue: null,
      turnIndex: 0,
      dealerIndex: 0,
      isGameStarted: false,
      settings: settings || defaultSettings,
      currentRound: 1,
      maxSeriesOpenValue: 0,
      maxPairOpenCount: 0,
      skippedPlayers: new Set<number>(),
      turnStartTime: 0,
      timer: null,
      currency,
      pot: 0,
      disconnectTimers: new Map(),
    };
  }

  /** Oda olusturur, bellegde saklar ve DB'ye persist eder. */
  async createRoom(roomId: string, settings?: GameSettings, currency: string = 'TL'): Promise<void> {
    const room = this.createRoomObject(roomId, settings, currency);
    this.rooms.set(roomId, room);
    await this.saveRoomToDB(roomId);
    this.logger.log(`Created and saved room ${roomId} to database`);
  }

  // ---------------------------------------------------------------------------
  // DB PERSIST
  // ---------------------------------------------------------------------------

  /** Odayi MySQL'e persist eder ve Redis cache'i gunceller (fire-and-forget). */
  async saveRoomToDB(roomId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // Redis cache — fire-and-forget (hot path'i bloke etme)
    if (this.roomCache) {
      this.roomCache.setRoom(room).catch((err: Error) =>
        this.logger.warn(`Redis cache update failed for ${roomId}: ${err.message}`),
      );
    }

    try {
      const settingsToSave = { ...room.settings, savedPot: room.pot };

      const dbRoom = {
        id: room.id,
        players: JSON.stringify(room.players),
        deck: JSON.stringify(room.deck),
        discardPiles: JSON.stringify(room.discardPiles),
        indicator: room.indicator ? JSON.stringify(room.indicator) : undefined,
        jokerColor: room.jokerColor || undefined,
        jokerValue: room.jokerValue !== null ? room.jokerValue : undefined,
        turnIndex: room.turnIndex,
        isGameStarted: room.isGameStarted,
        settings: JSON.stringify(settingsToSave),
        currentRound: room.currentRound,
        maxSeriesOpenValue: room.maxSeriesOpenValue,
        maxPairOpenCount: room.maxPairOpenCount,
        currency: room.currency,
      };

      await this.roomRepository.save(dbRoom as any);
    } catch (error) {
      this.logger.error(`Error saving room ${roomId} to database:`, error);
    }
  }

  /** Bircok odayi paralel kaydet (shutdown hook icin). */
  async saveAllRoomsToDB(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const [roomId] of this.rooms.entries()) {
      tasks.push(
        this.saveRoomToDB(roomId).catch(err =>
          this.logger.error(`Shutdown save failed ${roomId}:`, err),
        ),
      );
    }
    await Promise.allSettled(tasks);
  }

  // ---------------------------------------------------------------------------
  // INITIALIZATION
  // ---------------------------------------------------------------------------

  /** Sunucu baslarken Redis'ten (veya DB'den) eski odalari temizler, yeni default oda olusturur. */
  async initializeRooms(): Promise<void> {
    // 1. Redis'ten yukle (varsa ve Redis hazirsa)
    if (this.roomCache) {
      try {
        const cachedRooms = await this.roomCache.getAllRooms();
        if (cachedRooms.length > 0) {
          this.logger.log(`[Init] Redis cache hit: ${cachedRooms.length} room(s) found.`);
          // Socket'ler stale — player'lari disconnected yap, timer'lari baslatma
          for (const partial of cachedRooms) {
            if (!partial.id) continue;
            const room = this.createRoomObject(
              partial.id,
              partial.settings,
              partial.currency,
            );
            // Serializable alanlari uzerine yaz
            Object.assign(room, partial);
            // Non-serializable alanlar createRoomObject'ten gelenlerle devam eder
            // (timer=null, disconnectTimers=new Map(), skippedPlayers zaten Set)
            // Tum oyunculari disconnected yap (soketler stale)
            room.players = (partial.players ?? [null, null, null, null]).map((p) => {
              if (p === null) return null;
              return { ...p, disconnected: true };
            });
            this.rooms.set(room.id, room);
          }
          // default-room yoksa ekle
          if (!this.rooms.has('default-room')) {
            await this.createRoom('default-room', {
              betAmount: '5-100 TL',
              gameMode: 'Standard',
              isCoop: false,
              isAssisted: true,
              isFolded: false,
              totalRounds: 1,
            });
          }
          this.logger.log(`[Init] Restored ${this.rooms.size} rooms from Redis cache.`);
          return;
        } else {
          this.logger.log('[Init] Redis cache empty — falling back to DB cleanup + fresh start.');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`[Init] Redis getAllRooms failed: ${msg} — falling back to DB.`);
      }
    }

    // 2. Fallback: DB temizle + fresh default oda olustur
    try {
      const dbRooms = await this.roomRepository.find();
      let cleanedCount = 0;

      // AGGRESSIVE CLEANUP: Startup'ta TUM odalar (default-room dahil) siliniyor.
      // Sebep: Yeniden baslama → tum socket'ler stale, tum player state'leri artik
      // gecerli degil. Fresh-start ile 100% temiz bir state garantisi.
      for (const dbRoom of dbRooms) {
        await this.roomRepository.delete(dbRoom.id);
        cleanedCount++;
      }

      this.logger.log('Creating fresh default room...');
      await this.createRoom('default-room', {
        betAmount: '5-100 TL',
        gameMode: 'Standard',
        isCoop: false,
        isAssisted: true,
        isFolded: false,
        totalRounds: 1,
      });

      if (cleanedCount > 0) {
        this.logger.log(`[Init] Startup cleanup removed ${cleanedCount} stale rooms`);
      }
      this.logger.log(`Initialized ${this.rooms.size} rooms (fresh state)`);
    } catch (error) {
      this.logger.error('Error loading rooms from database:', error);
      // Fallback: create default room in memory only
      this.rooms.set(
        'default-room',
        this.createRoomObject('default-room', {
          betAmount: '5-100 TL',
          gameMode: 'Standard',
          isCoop: false,
          isAssisted: true,
          isFolded: false,
          totalRounds: 1,
        }),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // CLEANUP
  // ---------------------------------------------------------------------------

  /** Bot-only odalari sil (periyodik cagrilir). */
  async cleanupEmptyRooms(): Promise<number> {
    let deleted = 0;
    for (const [roomId, room] of this.rooms.entries()) {
      if (roomId === 'default-room') continue;
      const hasRealPlayers = room.players.some(p => p !== null && !p.isBot);
      if (hasRealPlayers) continue;
      if (room.timer) {
        clearTimeout(room.timer);
        room.timer = null;
      }
      room.disconnectTimers?.forEach(t => clearTimeout(t));
      this.rooms.delete(roomId);
      try {
        await this.roomRepository.delete(roomId);
      } catch (err) {
        this.logger.error(`Cleanup delete failed for ${roomId}:`, err);
      }
      if (this.roomCache) {
        this.roomCache.deleteRoom(roomId).catch((err: Error) =>
          this.logger.warn(`Redis cleanup delete failed for ${roomId}: ${err.message}`),
        );
      }
      deleted++;
    }
    if (deleted > 0) this.logger.log(`[Cleanup] Removed ${deleted} empty rooms`);
    return deleted;
  }

  /** Tum timer'lari temizle (shutdown icin). */
  clearAllTimers(): void {
    for (const room of this.rooms.values()) {
      if (room.timer) {
        clearTimeout(room.timer);
        room.timer = null;
      }
      room.disconnectTimers?.forEach(t => clearTimeout(t));
    }
  }

  // ---------------------------------------------------------------------------
  // PLAYER EVICTION
  // ---------------------------------------------------------------------------

  /**
   * Kullanici baska bir odada takili kaldiysa (eski session'dan disconnect olmus),
   * oradan cikar. Yoksa ayni kullanici ayni anda iki odada bulunabilir.
   */
  async evictFromOtherRooms(
    clientSocketId: string,
    userId: string,
    targetRoomId: string,
  ): Promise<void> {
    for (const [otherRoomId, otherRoom] of this.rooms.entries()) {
      if (otherRoomId === targetRoomId) continue;

      const idxByUserId = userId
        ? otherRoom.players.findIndex(p => p && !p.isBot && p.userId === userId)
        : -1;
      const idxBySocket = otherRoom.players.findIndex(p => p && p.id === clientSocketId);
      const idx = idxByUserId !== -1 ? idxByUserId : idxBySocket;
      if (idx === -1) continue;

      const p = otherRoom.players[idx]!;
      this.logger.log(`[evictFromOtherRooms] ${p.name} (${userId}) terk ediyor: ${otherRoomId}`);

      // Disconnect timer temizle
      const oldSocketId = p.id;
      if (oldSocketId && otherRoom.disconnectTimers.has(oldSocketId)) {
        clearTimeout(otherRoom.disconnectTimers.get(oldSocketId)!);
        otherRoom.disconnectTimers.delete(oldSocketId);
      }

      // Oyuncuyu slottan cikar
      otherRoom.players[idx] = null;

      // Oda bot-only kaldiysa kapat
      const hasActiveHuman = otherRoom.players.some(
        pp => pp !== null && !pp.isBot && !pp.disconnected,
      );
      if (!hasActiveHuman && otherRoomId !== 'default-room') {
        this.logger.log(`[evictFromOtherRooms] ${otherRoomId} odasi bot-only kaldi — kapatiliyor`);
        if (otherRoom.timer) { clearTimeout(otherRoom.timer); otherRoom.timer = null; }
        otherRoom.disconnectTimers?.forEach(t => clearTimeout(t));
        otherRoom.disconnectTimers.clear();
        this.rooms.delete(otherRoomId);
        await this.roomRepository.delete(otherRoomId).catch(e => this.logger.error('Delete fail:', e));
        if (this.roomCache) {
          this.roomCache.deleteRoom(otherRoomId).catch((err: Error) =>
            this.logger.warn(`Redis evict delete failed for ${otherRoomId}: ${err.message}`),
          );
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // BOT-ONLY ROOM RESET
  // ---------------------------------------------------------------------------

  /** Bot-only bir odaya insan oyuncu girdiginde, eski bot state'ini sifirla. */
  resetBotOnlyRoomIfNeeded(room: GameRoom): void {
    const hasRealHuman = room.players.some(p => p !== null && !p.isBot);
    if (hasRealHuman) return;
    if (room.isGameStarted) {
      // Oyun aktifti ama insan yok → tum bot state'ini sifirla
      this.logger.log(`[Reset] Room ${room.id} was bot-only + game active — wiping for fresh human`);
      if (room.timer) { clearTimeout(room.timer); room.timer = null; }
      room.disconnectTimers?.forEach(t => clearTimeout(t));
      room.disconnectTimers.clear();
      room.isGameStarted = false;
      room.pendingStart = false;
      room.deck = [];
      room.discardPiles = [[], [], [], []];
      room.indicator = null;
      room.jokerColor = null;
      room.jokerValue = null;
      room.turnIndex = 0;
      room.dealerIndex = 0;
      room.currentRound = 1;
      room.maxSeriesOpenValue = 0;
      room.maxPairOpenCount = 0;
      room.skippedPlayers = new Set<number>();
      room.lastCalculatedRound = undefined;
      room.pot = 0;
    }
    // Her kosulda bot slotlarini null yap — yeni insan temiz baslasin
    room.players = [null, null, null, null];
  }

  // ---------------------------------------------------------------------------
  // JOIN ROOM
  // ---------------------------------------------------------------------------

  /**
   * Oyuncuyu odaya ekler.
   * Reconnect, oda olusturma, currency check, bot slot doldurma dahil.
   */
  async joinRoom(
    client: Socket,
    roomId: string,
    playerName: string,
    userId: string = '',
    roomSettings?: GameSettings,
  ): Promise<{ playerIndex?: number; room?: GameRoom; error?: string }> {
    // STEP 0: Ayni kullanici baska bir odada asili kaldiysa oradan cikar
    if (userId) {
      await this.evictFromOtherRooms(client.id, userId, roomId);
    }

    // 1. Fetch / create User
    let dbUser: User | null = null;
    let userCurrency = 'TL';

    try {
      dbUser = await this.usersRepository.findOne({ where: { username: playerName } });
      if (dbUser) {
        userCurrency = dbUser.currency || 'TL';
      } else {
        // New user (or first time) -> Create with default TL
        dbUser = this.usersRepository.create({
          username: playerName,
          chips: INITIAL_CHIPS,
          currency: 'TL',
          wins: 0,
          losses: 0,
        });
        await this.usersRepository.save(dbUser);
      }
      userCurrency = dbUser.currency;
    } catch (err) {
      this.logger.error('DB Error in joinRoom user fetch:', err);
      // Fallback user
      dbUser = { id: 0, username: playerName, chips: 1000, currency: 'TL', wins: 0, losses: 0 } as User;
    }

    let room = this.rooms.get(roomId);

    // 2. ONCE bot-only oda resetini yap (reconnect check'ten once).
    //    Sebep: Kullanici daha once convertToBot olduysa, userId bot'ta duruyor olabilir.
    //    resetBotOnly tum bot-only state'i null'a cekerek o stale bot'u da temizler.
    if (room) {
      this.resetBotOnlyRoomIfNeeded(room);
    }

    // 3. Reconnect check — SADECE insan oyuncular icin (bot'lar reconnect kabul etmez)
    if (room && userId) {
      const existingPlayer = room.players.find(p => p && !p.isBot && p.userId === userId);
      if (existingPlayer) {
        this.logger.log(
          `Player reconnected: ${playerName} (${userId}). Old Socket: ${existingPlayer.id} -> New: ${client.id}`,
        );
        existingPlayer.id = client.id;
        existingPlayer.disconnected = false;
        return { playerIndex: room.players.indexOf(existingPlayer), room };
      }
    }

    // 4. Create Room if not exists
    if (!room) {
      if (!roomSettings) {
        this.logger.log(`Creating new room ${roomId} with default settings (Fallback)`);
        await this.createRoom(roomId, undefined, userCurrency);
      } else {
        this.logger.log(`Creating new room ${roomId} with custom settings`, roomSettings);
        await this.createRoom(roomId, roomSettings, userCurrency);
      }
      room = this.rooms.get(roomId)!;
    } else {
      // Room exists: Validate Currency
      if (room.currency !== userCurrency) {
        return {
          error: `Bu masa ${room.currency} para birimindedir. Sizin para biriminiz: ${userCurrency}`,
        };
      }
    }

    // 5. Check if already joined by socket ID (fallback)
    const existing = room.players.find(p => p?.id === client.id);
    if (existing) return { playerIndex: room.players.indexOf(existing), room };

    // FEE CHECK (deduction happens in startGame)
    let betAmount = 100;
    if (room.settings.betAmount) {
      const parts = room.settings.betAmount.split('-');
      const val = parseInt(parts[0]);
      if (!isNaN(val)) betAmount = val;
    }

    if (dbUser) {
      // Negatif balance korumasi (BUG-003 fix)
      if (dbUser.chips < betAmount) {
        return {
          error: `Yetersiz bakiye. Bu masaya katilmak icin en az ${betAmount} TL gereklidir. Mevcut bakiyeniz: ${dbUser.chips} TL.`,
        };
      }
    }

    // 6. Find empty slot
    const emptyIndex = room.players.findIndex(p => p === null);
    if (emptyIndex === -1) {
      this.logger.log(`Room ${roomId} is full`);
      return { error: 'Room is full' };
    }

    const newPlayer: Player = {
      id: client.id,
      userId: userId || `anon-${client.id}`,
      name: dbUser!.username,
      isBot: false,
      hand: [],
      openedSets: [],
      openedPairs: [],
      score: 0,
      chips: dbUser!.chips,
      roundScores: [],
    };

    room.players[emptyIndex] = newPlayer;

    // Save to database
    await this.saveRoomToDB(roomId);

    // Bot slotlarini doldur (oyunu baslatma -- gateway countdown sonrasi baslatacak)
    for (let i = 0; i < 4; i++) {
      if (!room.players[i]) {
        room.players[i] = {
          id: `bot-${i}`,
          userId: `bot-user-${i}`,
          name: `Bot ${i + 1}`,
          isBot: true,
          hand: [],
          openedSets: [],
          openedPairs: [],
          score: 0,
          chips: 1000,
          roundScores: [],
        };
      }
    }

    return { playerIndex: emptyIndex, room };
  }

  // ---------------------------------------------------------------------------
  // DELETE ROOM
  // ---------------------------------------------------------------------------

  /** Odayi bellekten, DB'den ve Redis cache'ten sil. */
  async deleteRoom(roomId: string): Promise<void> {
    this.rooms.delete(roomId);
    await this.roomRepository.delete(roomId).catch(e => this.logger.error('Delete fail:', e));
    if (this.roomCache) {
      this.roomCache.deleteRoom(roomId).catch((err: Error) =>
        this.logger.warn(`Redis cache delete failed for ${roomId}: ${err.message}`),
      );
    }
  }

  /** Sadece bellekten sil (DB/Redis'e dokunma). */
  deleteRoomFromMemory(roomId: string): void {
    this.rooms.delete(roomId);
  }
}
