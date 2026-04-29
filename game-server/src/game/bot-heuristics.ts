/**
 * BotEngine heuristikleri — pure functions.
 *
 * Bot AI'nin karar verirken kullandigi saf fonksiyonlar.
 * Gelecekte greedy'nin yerine MCTS/NN-based karar motoru gelecek — bu modulu genislet.
 */

import type { OkeyTile } from './game.logic';

export interface DiscardContext {
  hand: OkeyTile[];
  jokerColor: string | null;
  jokerValue: number | null;
}

/**
 * Secim heuristigi: en az faydali non-joker tasi sec.
 * - Pair (ayni renk+deger baska tas) varsa +50 puan usefulness (atma)
 * - Neighbor (ayni renk + komsu deger) varsa +20 usefulness
 * - Joker (real) ASLA atilmaz (hepsi non-joker'dan sec)
 * - Yuksek deger tuturken kucuk ceza (tile.value * 0.1)
 *
 * Return: atilacak tasin index'i (hand icinde). Joker disi tas yoksa 0 (son care — asla real joker atilmasin).
 */
export function pickBestDiscardIndex(ctx: DiscardContext): number {
  const { hand, jokerColor, jokerValue } = ctx;
  if (hand.length === 0) return -1;

  const nonJokersIndices: number[] = [];
  hand.forEach((t, i) => {
    const isJoker = !t.isFakeOkey && t.color === jokerColor && t.value === jokerValue;
    if (!isJoker) nonJokersIndices.push(i);
  });

  // Real joker disi hic tas yoksa (olasilikisz ama safety) → ilk tasi at
  if (nonJokersIndices.length === 0) return 0;

  let bestBadness = -Infinity;
  let pickedIdx = nonJokersIndices[0];

  for (const idx of nonJokersIndices) {
    const tile = hand[idx];
    let usefulness = 0;

    // Ayni deger + ayni renk baska tas varsa (pair) → bu tas lazim, atma
    const hasPair = hand.some(
      (other, k) => k !== idx && other.color === tile.color && other.value === tile.value,
    );
    if (hasPair) usefulness += 50;

    // Ayni renk + bir kom su deger varsa (run olasiligi) → atma
    const hasNeighbor = hand.some((other, k) => {
      if (k === idx) return false;
      if (other.color !== tile.color) return false;
      return Math.abs(other.value - tile.value) === 1;
    });
    if (hasNeighbor) usefulness += 20;

    // Yuksek deger taslarda hafif penalty (elden eksik puan kalsin)
    const badness = 1000 - usefulness + tile.value * 0.1;
    if (badness > bestBadness) {
      bestBadness = badness;
      pickedIdx = idx;
    }
  }

  return pickedIdx;
}
