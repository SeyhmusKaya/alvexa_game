/**
 * DisconnectHandler — oyuncu kopma/yeniden-baglanma ve bot donusumu logic'i.
 *
 * GameService'den cikarildi. Sorumluluklar:
 *  - removePlayer     : WebSocket disconnect sonrasi oyuncuyu odadan kaldir (grace period baslatma dahil)
 *  - convertToBot     : Grace period dolunca oyuncuyu bot'a cevir
 *  - cancelGracePeriod: Reconnect aninda calistirilan grace period timer'ini iptal et
 *  - handleReconnect  : joinRoom'da gelen reconnect kontrolu
 *
 * Bagimliliklari azaltmak icin "playBotTurn" ve "saveRoomToDB" geri-cagirma (callback)
 * seklinde DisconnectHandler'a verilir — boylece GameService <-> DisconnectHandler arasiyla
 * circular import olusmuyor.
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Room } from '../entity/room.entity';
import { DISCONNECT_GRACE_PERIOD_MS } from '../game.constants';
import type { GameRoom, Player } from '../game.types';

export interface DisconnectHandlerCallbacks {
  /**
   * Odayi DB'ye kaydet.
   * GameService.saveRoomToDB delegesi.
   */
  saveRoomToDB(roomId: string): Promise<void>;

  /**
   * Botun sirasini oynat.
   * GameService.playBotTurn delegesi.
   * Circular bag olusturmamak icin callback olarak verilir.
   */
  playBotTurn(room: GameRoom, playerIndex: number): void;
}

/**
 * removePlayer'in donus tipi — gateway'in broadcast kararini verebilmesi icin.
 */
export interface RemovePlayerResult {
  roomId: string;
  playerIndex: number;
  /** Oyun aktifken koptu → grace period baslatildi veya oda kapatildi */
  disconnected: boolean;
  /** Oda tamamen kapatildi (bot-only kaldi) */
  roomClosed?: boolean;
}

@Injectable()
export class DisconnectHandler {
  private readonly logger = new Logger(DisconnectHandler.name);

  constructor(
    @InjectRepository(Room)
    private readonly roomRepository: Repository<Room>,
  ) {}

  // ---------------------------------------------------------------------------
  // PUBLIC API
  // ---------------------------------------------------------------------------

  /**
   * Bir socket ID'nin hangi odada oldugunu bulup oyuncuyu kaldirir.
   *
   * Senaryo 1 — Oyun aktifse:
   *   - Oyuncuyu `disconnected = true` olarak isaretle
   *   - DISCONNECT_GRACE_PERIOD_MS sonra `convertToBot` cagir
   *   - Oda tamamen bot-only kaldiysa hemen kapat
   *
   * Senaryo 2 — Oyun baslamadiysa:
   *   - Oyuncuyu slottan kaldir
   *   - Oda bot-only kaldiysa hemen kapat
   *
   * @param rooms    GameService'in bellekteki oda haritasi (referans ile)
   * @param clientId Socket.IO socket ID'si
   * @param cbs      saveRoomToDB / playBotTurn geri cagirmalari
   * @returns        Silme sonucu veya null (bu socket hicbir odada degilse)
   */
  async removePlayer(
    rooms: Map<string, GameRoom>,
    clientId: string,
    cbs: DisconnectHandlerCallbacks,
  ): Promise<RemovePlayerResult | null> {
    for (const [roomId, room] of rooms.entries()) {
      const playerIndex = room.players.findIndex((p) => p?.id === clientId);
      if (playerIndex === -1) continue;

      const player = room.players[playerIndex];
      if (!player) continue;

      this.logger.log(`Player ${player.name} disconnected from room ${roomId}`);

      // --- SCENARIO 1: Oyun aktif → Grace period ---
      if (room.isGameStarted) {
        this.logger.log(`Game active. ${player.name} marked as disconnected.`);
        player.disconnected = true;
        player.disconnectTime = Date.now();

        // Varsa eski timer'i temizle (duplicate safety)
        if (room.disconnectTimers.has(clientId)) {
          clearTimeout(room.disconnectTimers.get(clientId)!);
        }

        // Herhangi bir insan oyuncu kaldi mi?
        const hasActiveHuman = room.players.some(
          (p) => p !== null && !p.isBot && !p.disconnected,
        );

        if (!hasActiveHuman && roomId !== 'default-room') {
          // Hic insan kalmadi → oda bot-only, hemen kapat
          this.logger.log(
            `[removePlayer] Last human left ${roomId}. Closing bot-only table.`,
          );
          this._closeRoom(rooms, room, roomId);
          return { roomId, playerIndex, disconnected: true, roomClosed: true };
        }

        // Diger insanlar hala bagli → grace period baslatiyoruz
        const timer = setTimeout(() => {
          this.convertToBot(rooms, roomId, playerIndex, cbs);
        }, DISCONNECT_GRACE_PERIOD_MS);
        room.disconnectTimers.set(clientId, timer);

        return { roomId, playerIndex, disconnected: true };
      }

      // --- SCENARIO 2: Oyun baslamadi → Aninda kaldir ---
      this.logger.log(`Game not started. Removing ${player.name} immediately.`);
      room.players[playerIndex] = null;

      const hasActiveHuman = room.players.some(
        (p) => p !== null && !p.isBot && !p.disconnected,
      );

      if (!hasActiveHuman && roomId !== 'default-room') {
        this.logger.log(
          `[removePlayer] Waiting room ${roomId} has no humans — deleting.`,
        );
        this._closeRoom(rooms, room, roomId);
        return { roomId, playerIndex, disconnected: false, roomClosed: true };
      }

      await cbs.saveRoomToDB(roomId);
      return { roomId, playerIndex, disconnected: false };
    }

    return null;
  }

  /**
   * Grace period timer'ini iptal et.
   * joinRoom'da reconnect tespit edildiginde, bot'a donusturme timer'i temizlenir.
   *
   * @param room     Ilgili GameRoom
   * @param socketId Kopan oyuncunun eski socket ID'si
   */
  cancelGracePeriod(room: GameRoom, socketId: string): void {
    if (room.disconnectTimers.has(socketId)) {
      clearTimeout(room.disconnectTimers.get(socketId)!);
      room.disconnectTimers.delete(socketId);
      this.logger.log(
        `[cancelGracePeriod] Grace period cancelled for socket ${socketId} in room ${room.id}`,
      );
    }
  }

  /**
   * Bir oyuncunun odaya geri baglandigini isler.
   * Ayni userId ile kayitli, kopuk (disconnected) olmayan bir insan oyuncu varsa
   * socket ID'sini gunceller ve grace period timer'ini iptal eder.
   *
   * @param room      Hedef GameRoom
   * @param newSocketId Yeni socket ID'si
   * @param userId    Oyuncunun kalici kullanici ID'si
   * @returns  {playerIndex, player} veya null (bu odada boyle bir oyuncu yoksa)
   */
  handleReconnect(
    room: GameRoom,
    newSocketId: string,
    userId: string,
  ): { playerIndex: number; player: Player } | null {
    if (!userId) return null;

    const existingPlayer = room.players.find(
      (p) => p !== null && !p.isBot && p.userId === userId,
    );
    if (!existingPlayer) return null;

    const oldSocketId = existingPlayer.id;
    this.logger.log(
      `Player reconnected: ${existingPlayer.name} (${userId}). ` +
        `Old Socket: ${oldSocketId} -> New: ${newSocketId}`,
    );

    // Grace period timer'ini iptal et
    this.cancelGracePeriod(room, oldSocketId);

    existingPlayer.id = newSocketId;
    existingPlayer.disconnected = false;

    return { playerIndex: room.players.indexOf(existingPlayer), player: existingPlayer };
  }

  // ---------------------------------------------------------------------------
  // PRIVATE HELPERS
  // ---------------------------------------------------------------------------

  /**
   * Grace period doldu: Oyuncuyu bot'a donustur.
   * Yalnizca timer callback'i tarafindan cagrilir.
   */
  private convertToBot(
    rooms: Map<string, GameRoom>,
    roomId: string,
    playerIndex: number,
    cbs: DisconnectHandlerCallbacks,
  ): void {
    const room = rooms.get(roomId);
    if (!room) return;

    const player = room.players[playerIndex];
    if (!player) return;

    this.logger.log(
      `Grace period expired for ${player.name}. Converting to BOT.`,
    );

    // Oyuncu grace period icinde reconnect olmussa donusturme
    if (!player.disconnected) {
      this.logger.log(
        `Player ${player.name} reconnected in time. Aborting bot conversion.`,
      );
      return;
    }

    // Bot'a cevir
    player.isBot = true;
    player.name = `Bot ${playerIndex + 1}`;
    player.disconnected = false;
    player.id = `bot-replaced-${playerIndex}`;
    // userId'yi sanitize et — boylece bu kullanici tekrar baglandiginda
    // kendi bot kalitiyla eslesmez (reconnect check her zaman yeni slot acar).
    player.userId = `bot-replaced-user-${playerIndex}-${Date.now()}`;

    // Bu oyuncunun sirasi aktifse bot turunu tetikle
    if (room.isGameStarted && room.turnIndex === playerIndex) {
      this.logger.log(
        'Converted player was active turn. Triggering bot turn…',
      );
      cbs.playBotTurn(room, playerIndex);
    }

    // Odada hicbir gercek oyuncu kalmadiysa kapat
    const hasRealPlayers = room.players.some((p) => p !== null && !p.isBot);
    if (!hasRealPlayers && roomId !== 'default-room') {
      this.logger.log(
        `[Cleanup] Room ${roomId} has only bots after conversion. Deleting.`,
      );
      this._closeRoom(rooms, room, roomId);
      return;
    }

    cbs.saveRoomToDB(roomId);
  }

  /**
   * Odayi bellekten sil, tum timer'lari temizle, DB'den kaldir.
   * Hem removePlayer hem de convertToBot tarafindan kullanilir.
   */
  private _closeRoom(
    rooms: Map<string, GameRoom>,
    room: GameRoom,
    roomId: string,
  ): void {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    room.disconnectTimers?.forEach((t) => clearTimeout(t));
    room.disconnectTimers.clear();
    rooms.delete(roomId);
    this.roomRepository
      .delete(roomId)
      .catch((e) => this.logger.error(`Delete room fail [${roomId}]:`, e));
  }
}
