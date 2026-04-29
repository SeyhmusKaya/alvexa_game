/**
 * game.types.ts — Oyun core tipleri (Player, GameRoom, GameSettings).
 * Bu dosya game.service.ts'den cikarilmistir; cikti davranisi ayni kalir.
 * Import edenler: game.service.ts, game.gateway.ts (gerektiginde).
 */

import type { OkeyTile } from './game.logic';

// --- PLAYER ------------------------------------------------------------

export interface Player {
  id: string; // socket id (transient)
  userId: string; // persistent user id
  name: string;
  isBot: boolean;
  hand: OkeyTile[];
  openedSets: OkeyTile[][];
  openedPairs: OkeyTile[][];
  score: number;
  chips: number;

  roundScores: number[];
  disconnected?: boolean;
  disconnectTime?: number;
  _lastChatMs?: number; // Gateway-level chat rate limit timestamp
  pickedTileId?: number; // ID of tile picked from left discard
  pickedFromJokerDiscard?: boolean; // Open Okey: alinan tas atilmis joker idi mi
  openedFromClosed?: boolean; // Closed finish tracking: tek hamlede tum eli acti mi
  skipOpenThisCycle?: boolean; // Folded: bu turda pas gecti mi
  hasOpenedSeries?: boolean;
  hasOpenedPairs?: boolean;
  hasDrawnThisTurn?: boolean; // Bu turda tas cekti mi / pick discard yapti mi?

  /**
   * Bu turda yapilan son geri-alinabilir aksiyon. GERI AL (undo) sadece bunu iade eder.
   *  - 'open'           → openSeries/openPairs sonrasi; undo = tum acilmis taslari hand'e geri topla + 101 ceza
   *  - 'process'        → tek manuel drag ile islem; undo = sadece o tasi geri al
   *  - 'batch_process'  → ISLE butonu ile birden fazla tas islendi; undo YOK (izin verme)
   * Her advanceTurn / discard / round-start'ta temizlenir.
   */
  lastAction?:
    | { type: 'open' }
    | {
        type: 'process';
        tile: OkeyTile;
        tileId: number;
        targetPlayerId: string;
        targetSetIndex: number;
        position: 'start' | 'end';
        previousSet: OkeyTile[];
      }
    | { type: 'batch_process' };
}

// --- SETTINGS ----------------------------------------------------------

export interface GameSettings {
  betAmount: string; // e.g. "5-100 TL"
  gameMode: 'Standard' | 'Medium' | 'Ultra' | 'Ultra+' | 'Luxury';
  isCoop: boolean;
  isAssisted: boolean;
  isFolded: boolean;
  totalRounds: number;
}

// --- ROOM --------------------------------------------------------------

export interface GameRoom {
  id: string;
  players: (Player | null)[];
  deck: OkeyTile[];
  discardPiles: OkeyTile[][];
  indicator: OkeyTile | null;
  jokerColor: string | null;
  jokerValue: number | null;
  turnIndex: number;
  dealerIndex: number; // Dealer (22 tas sahibi)
  isGameStarted: boolean;

  settings: GameSettings;
  currentRound: number;
  maxSeriesOpenValue: number; // For Folded mode
  maxPairOpenCount: number;   // For Folded mode
  lastCalculatedRound?: number; // Prevent double calculation

  // Folded mode: pas gec state
  skippedPlayers: Set<number>;

  // Auto-start debounce
  pendingStart?: boolean;

  // Timer
  timer?: NodeJS.Timeout | null;
  turnDuration?: number;
  turnStartTime?: number;
  onTimeout?: (room: GameRoom) => void;
  /** Auto-restart (game-over sonrasi): gateway'in yeni oyun icin broadcast yapmasini saglar (BUG-006 fix) */
  onAutoRestart?: (room: GameRoom) => void;
  currency: string;

  // Reconnection & Pot
  pot: number;
  disconnectTimers: Map<string, NodeJS.Timeout>; // PlayerId -> Timeout

  /** Set by TurnEngine on timeout-auto-revert; consumed by Gateway.onTurnTimeout */
  _timeoutRevertInfo?: { playerIndex: number; tile: OkeyTile };
}
