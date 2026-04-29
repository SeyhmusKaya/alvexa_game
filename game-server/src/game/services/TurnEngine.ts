/**
 * TurnEngine — Tur zamanlayicisi, tur ilerleme ve timeout handling.
 *
 * game.service.ts'den cikartilmistir. Sorumluluklar:
 *  - startTurnTimer  : Oda icin tur sayacini baslatir (room.timer)
 *  - extendTurnTimer : Seri/cift acma sonrasi ek sure ekler
 *  - advanceTurn     : turnIndex'i bir sonraki oyuncuya tasir + flag'leri sifirlar
 *  - handleTimeout   : Tur suresinin dolmasi halinde otomatik oynama + gateway notify
 *
 * `revertPickDiscard` ve `playBotTurn` GameService'e geri-cagirma (callback) seklinde
 * verilir — circular import olmasin diye.
 */

import { Injectable, Logger } from '@nestjs/common';
import { startTurnTimer as ttStart, extendTurnTimer as ttExtend } from '../turn-timer';
import { TIMER_EXTENSION_MS } from '../game.constants';
import type { GameRoom } from '../game.types';
import type { OkeyTile } from '../game.logic';

export interface TurnEngineCallbacks {
  /**
   * Yandan alinan tasi geri birak.
   * GameService.revertPickDiscard delegesi.
   */
  revertPickDiscard(
    roomId: string,
    playerId: string,
    userId?: string,
  ): { success?: boolean; tile?: OkeyTile; playerIndex?: number };

  /**
   * Bot turunu oynat.
   * GameService.playBotTurn delegesi.
   */
  playBotTurn(room: GameRoom, playerIndex: number): void;
}

@Injectable()
export class TurnEngine {
  private readonly logger = new Logger(TurnEngine.name);

  // ---------------------------------------------------------------------------
  // PUBLIC API
  // ---------------------------------------------------------------------------

  /**
   * Tur sayacini baslatir. Mevcut timer varsa once temizlenir.
   * `onTimeout` callback'i room.onTimeout'a yazilir — gateway'in fire etmesi icin.
   */
  startTurnTimer(
    room: GameRoom,
    cbs: TurnEngineCallbacks,
    onTimeout?: (room: GameRoom) => void,
  ): void {
    if (onTimeout) room.onTimeout = onTimeout;
    ttStart(room, () => this.handleTimeout(room, cbs));
  }

  /**
   * Seri veya cift acildiginda mevcut timer'a ek sure ekler.
   * Varsayilan ek: TIMER_EXTENSION_MS (15 saniye).
   */
  extendTurnTimer(
    room: GameRoom,
    cbs: TurnEngineCallbacks,
    extraMs: number = TIMER_EXTENSION_MS,
  ): void {
    ttExtend(room, extraMs, () => this.handleTimeout(room, cbs));
  }

  /**
   * turnIndex'i bir sonrakine tasir, yeni oyuncunun draw flag'ini sifirlar,
   * ve tur sayacini yeniden baslatir.
   */
  advanceTurn(room: GameRoom, cbs: TurnEngineCallbacks): void {
    const current = room.players[room.turnIndex];
    if (current) current.lastAction = undefined;

    room.turnIndex = (room.turnIndex + 1) % 4;

    const nextPlayer = room.players[room.turnIndex];
    if (nextPlayer) {
      nextPlayer.hasDrawnThisTurn = false;
    }

    if (room.onTimeout) {
      this.startTurnTimer(room, cbs, room.onTimeout);
    }
  }

  // ---------------------------------------------------------------------------
  // PRIVATE
  // ---------------------------------------------------------------------------

  /**
   * Tur suresi doldugunda:
   *  1. Yandan alinmis tas varsa otomatik geri birak (ceza 0)
   *  2. Bot gibi oyna (cek + at)
   *  3. Gateway'e bildir (room.onTimeout)
   */
  private handleTimeout(room: GameRoom, cbs: TurnEngineCallbacks): void {
    this.logger.log(`Turn timeout — room ${room.id}, player ${room.turnIndex}`);

    const timeoutPlayer = room.players[room.turnIndex];
    if (timeoutPlayer?.pickedTileId) {
      const revert = cbs.revertPickDiscard(
        room.id,
        timeoutPlayer.id,
        timeoutPlayer.userId,
      );
      if (revert.success && revert.tile && typeof revert.playerIndex === 'number') {
        room._timeoutRevertInfo = {
          playerIndex: revert.playerIndex,
          tile: revert.tile,
        };
      }
    }

    cbs.playBotTurn(room, room.turnIndex);

    if (room.onTimeout) {
      room.onTimeout(room);
    }
  }
}
