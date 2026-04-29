/**
 * ScoringEngine — 101 Okey round sonu skor hesaplamasi.
 *
 * Bu dosya game.service.ts'den `calculateScores` metodunu cikardi.
 * Stateful GameService'in bir parcasi degil; pure fonksiyon olarak calisir,
 * GameRoom ve Player state'lerini mutate ederek sonuc uretir.
 *
 * Cikti:
 *  - Her oyuncunun `roundScores` array'ine bu turun delta'sini push eder
 *  - `p.score += delta` uygular
 *  - `room.lastCalculatedRound = room.currentRound` (double-calc koruma)
 *
 * Kurallar:
 *  - Kazanan: WINNER_BONUS * finishType.winnerBonusMul (ornek closed = x2)
 *  - Kaybeden (acmis): elindeki taslarin toplami * finishType.loserHandMul
 *                      + cift ise extra x2 + joker tutuyorsa +101
 *  - Kaybeden (acmamis): PENALTY_NO_OPEN (202) * loserHandMul
 *  - Co-op: 0&2 ve 1&3 takim skoru toplanir
 */

import type { GameRoom } from './game.types';
import {
  PENALTY_NO_OPEN,
  JOKER_IN_HAND_PENALTY,
  WINNER_BONUS,
  FinishType,
  FINISH_MULTIPLIERS,
} from './game.constants';

export function calculateScoresFor(
  room: GameRoom,
  winnerId: string | null,
  finishType: FinishType = FinishType.NORMAL,
): void {
  // Double execution guard — ayni round iki kez hesaplanmasin
  if (room.lastCalculatedRound === room.currentRound) {
    return;
  }
  room.lastCalculatedRound = room.currentRound;

  const winner = winnerId ? room.players.find((p) => p && p.id === winnerId) : null;
  const mult = FINISH_MULTIPLIERS[finishType] || FINISH_MULTIPLIERS[FinishType.NORMAL];
  // Local delta map: playerId -> delta (puan farki, sonra score'a eklenecek)
  const roundDeltas = new Map<string, number>();

  if (winner) {
    roundDeltas.set(winner.id, WINNER_BONUS * mult.winnerBonusMul);
  }

  room.players.forEach((p) => {
    if (!p) return;
    if (winnerId && p.id === winnerId) return; // Kazanan zaten yukarida

    const hasOpenedSeries = p.openedSets.length > 0;
    const hasOpenedPairs = p.openedPairs.length > 0;
    let penalty = 0;

    if (hasOpenedSeries || hasOpenedPairs) {
      // Elindeki taslarin toplami (fake okey = 10 puan)
      let handSum = p.hand.reduce((sum, t) => sum + (t.isFakeOkey ? 10 : t.value), 0);

      // Cift actiysa kendi cezasi x2 (klasik okey kurali)
      if (hasOpenedPairs) handSum *= 2;

      // FinishType multiplier (double_okey x4, closed x2 vs.)
      handSum *= mult.loserHandMul;

      penalty = handSum;

      // Real joker kaldiysa +101
      const hasRealJoker = p.hand.some(
        (t) => !t.isFakeOkey && t.color === room.jokerColor && t.value === room.jokerValue,
      );
      if (hasRealJoker) penalty += JOKER_IN_HAND_PENALTY;
    } else {
      // Acamadiysa sabit 202 * multiplier
      penalty = PENALTY_NO_OPEN * mult.loserHandMul;
    }

    roundDeltas.set(p.id, penalty);
  });

  // --- CO-OP: takim skoru toplama ---
  if (room.settings.isCoop) {
    const resolvedWinnerId = winner ? winner.id : null;

    // Team 1: P0 + P2
    const p0 = room.players[0];
    const p2 = room.players[2];
    const p0IsWinner = p0 && p0.id === resolvedWinnerId;
    const p2IsWinner = p2 && p2.id === resolvedWinnerId;
    let team1Delta = 0;
    if (p0IsWinner || p2IsWinner) {
      team1Delta = WINNER_BONUS;
    } else {
      team1Delta =
        ((p0 && roundDeltas.get(p0.id)) || 0) + ((p2 && roundDeltas.get(p2.id)) || 0);
    }
    if (p0) roundDeltas.set(p0.id, team1Delta);
    if (p2) roundDeltas.set(p2.id, team1Delta);

    // Team 2: P1 + P3
    const p1 = room.players[1];
    const p3 = room.players[3];
    const p1IsWinner = p1 && p1.id === resolvedWinnerId;
    const p3IsWinner = p3 && p3.id === resolvedWinnerId;
    let team2Delta = 0;
    if (p1IsWinner || p3IsWinner) {
      team2Delta = WINNER_BONUS;
    } else {
      team2Delta =
        ((p1 && roundDeltas.get(p1.id)) || 0) + ((p3 && roundDeltas.get(p3.id)) || 0);
    }
    if (p1) roundDeltas.set(p1.id, team2Delta);
    if (p3) roundDeltas.set(p3.id, team2Delta);
  }

  // Apply + history push
  room.players.forEach((p) => {
    if (!p) return;
    const delta = roundDeltas.get(p.id) || 0;
    if (!p.roundScores) p.roundScores = [];
    p.roundScores.push(delta);
    p.score += delta;
  });
}
