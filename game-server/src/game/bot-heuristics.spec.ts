import { pickBestDiscardIndex } from './bot-heuristics';
import type { OkeyTile } from './game.logic';

function tile(id: number, color: string, value: number, isFakeOkey = false): OkeyTile {
  return { id, color, value, isFakeOkey } as OkeyTile;
}

describe('Bot heuristics — pickBestDiscardIndex', () => {
  it('bos hand icin -1', () => {
    expect(pickBestDiscardIndex({ hand: [], jokerColor: 'red', jokerValue: 5 })).toBe(-1);
  });

  it('tek tas varsa onu dondurur (index 0)', () => {
    const hand = [tile(1, 'yellow', 3)];
    expect(pickBestDiscardIndex({ hand, jokerColor: 'red', jokerValue: 5 })).toBe(0);
  });

  it('joker tasini ASLA atmaz — non-joker arasindan secer', () => {
    // tile 0: real joker (red 5), tile 1: yellow 10
    const hand = [tile(0, 'red', 5), tile(1, 'yellow', 10)];
    const idx = pickBestDiscardIndex({ hand, jokerColor: 'red', jokerValue: 5 });
    expect(idx).toBe(1); // yellow 10 atilir, joker kalir
  });

  it('pair varsa o tasi atmaz (usefulness yuksek)', () => {
    // 5-sari 2 adet + 10-siyah 1 adet
    // 5-sari pair olustururken 10-siyah uzak → 10-siyah atilmali
    const hand = [
      tile(1, 'yellow', 5),
      tile(2, 'yellow', 5),
      tile(3, 'black', 10),
    ];
    const idx = pickBestDiscardIndex({ hand, jokerColor: 'red', jokerValue: 13 });
    expect(idx).toBe(2); // 10-siyah atilir
  });

  it('neighbor varsa o tasi atmaz', () => {
    // 5,6 sari (run potansiyeli) + 12 siyah (izole)
    const hand = [
      tile(1, 'yellow', 5),
      tile(2, 'yellow', 6),
      tile(3, 'black', 12),
    ];
    const idx = pickBestDiscardIndex({ hand, jokerColor: 'red', jokerValue: 13 });
    expect(idx).toBe(2); // izole 12-siyah atilir
  });

  it('hepsi izole ise yuksek degerli tasi atar (small value penalty)', () => {
    // 3 izole tas: degerler 2, 7, 13
    const hand = [
      tile(1, 'yellow', 2),
      tile(2, 'blue', 7),
      tile(3, 'black', 13),
    ];
    const idx = pickBestDiscardIndex({ hand, jokerColor: 'red', jokerValue: 6 });
    // En yuksek badness 13'te (value * 0.1 terimi)
    expect(hand[idx].value).toBe(13);
  });
});
