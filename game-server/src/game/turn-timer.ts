import type { GameRoom } from './game.types';
import { TURN_DURATION_MS } from './game.constants';

/**
 * Saf tur timer yardimcilari — setTimeout orchestration.
 * Timeout'tan sonra ne yapilacagi (handleTurnTimeout) caller sorumlulugu.
 */

/**
 * Tur timer'ini baslatir. Mevcut timer varsa once temizler.
 * onFire: TURN_DURATION_MS gecince calisacak callback.
 */
export function startTurnTimer(room: GameRoom, onFire: () => void): void {
  clearTurnTimer(room);
  room.turnDuration = TURN_DURATION_MS;
  room.turnStartTime = Date.now();
  room.timer = setTimeout(onFire, TURN_DURATION_MS);
}

/**
 * Mevcut timer'a ek sure ekler (seri/cift acma bonusu icin).
 * Kalan sure + extraMs olacak sekilde yeniden kurar.
 */
export function extendTurnTimer(room: GameRoom, extraMs: number, onFire: () => void): void {
  if (!room.timer || !room.turnStartTime || !room.turnDuration) return;
  clearTimeout(room.timer);

  const elapsed = Date.now() - room.turnStartTime;
  const remaining = Math.max(0, room.turnDuration - elapsed);
  const newDuration = remaining + extraMs;

  room.turnDuration += extraMs;
  room.timer = setTimeout(onFire, newDuration);
}

/** Timer temizleme — graceful shutdown + round transition icin */
export function clearTurnTimer(room: GameRoom): void {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}
