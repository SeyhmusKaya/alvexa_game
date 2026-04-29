import {
  calculateRoundScores,
  type OkeyTile,
  type OkeyColor,
  type PlayerScoreInput,
} from './game.logic';

const JC: OkeyColor = 'red';
const JV = 6;

function tile(id: number, color: OkeyColor, value: number, isFakeOkey = false): OkeyTile {
  return { id, color, value, isFakeOkey };
}

function player(
  id: string,
  hand: OkeyTile[],
  openedSets: OkeyTile[][] = [],
  openedPairs: OkeyTile[][] = [],
): PlayerScoreInput {
  return { id, hand, openedSets, openedPairs };
}

describe('calculateRoundScores', () => {
  describe('Kazanan bonusu', () => {
    it('Kazanana -101 delta vermeli', () => {
      const players = [
        player('w', []),
        player('a', [tile(1, 'blue', 5)]),
        player('b', [tile(2, 'black', 7)]),
        player('c', [tile(3, 'yellow', 3)]),
      ];
      const results = calculateRoundScores(players, 'w', JC, JV);
      const winner = results.find((r) => r.id === 'w')!;
      expect(winner.delta).toBe(-101);
    });

    it('Kazanan yoksa (deck bitmesi) kimseye -101 uygulanmamali', () => {
      const players = [
        player('a', [tile(1, 'blue', 5)]),
        player('b', [tile(2, 'black', 7)]),
      ];
      const results = calculateRoundScores(players, null, JC, JV);
      results.forEach((r) => expect(r.delta).toBeGreaterThan(0));
    });
  });

  describe('El acamamanin cezasi (PENALTY_NO_OPEN = 202)', () => {
    it('Hic el acamayan oyuncuya 202 ceza vermeli', () => {
      const players = [
        player('w', []),
        player('a', [tile(1, 'blue', 5)]), // hic acamadi
      ];
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(202);
    });

    it('Birden fazla acamayan oyuncuya her birine 202 ceza vermeli', () => {
      const players = [
        player('w', []),
        player('a', [tile(1, 'blue', 5)]),
        player('b', [tile(2, 'black', 7)]),
        player('c', [tile(3, 'yellow', 3)]),
      ];
      const results = calculateRoundScores(players, 'w', JC, JV);
      ['a', 'b', 'c'].forEach((id) => {
        expect(results.find((r) => r.id === id)!.delta).toBe(202);
      });
    });
  });

  describe('Seri acacin kalan tasi degerleri', () => {
    it('Seri acmis oyuncu kalan taslarin toplami kadar ceza almali', () => {
      const hand = [tile(1, 'blue', 5), tile(2, 'blue', 8)]; // 5 + 8 = 13
      const opened = [[tile(3, 'red', 1), tile(4, 'red', 2), tile(5, 'red', 3)]];
      const players = [player('w', []), player('a', hand, opened)];
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(13);
    });

    it('Sahte okey 10 puan sayilmali', () => {
      const hand = [tile(1, 'joker', 0, true)]; // fake okey = 10
      const opened = [[tile(2, 'red', 1), tile(3, 'red', 2), tile(4, 'red', 3)]];
      const players = [player('w', []), player('a', hand, opened)];
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(10);
    });
  });

  describe('Cift acacin kalan tasi - ceza x2', () => {
    it('Cift acmis oyuncunun kalan tasi toplami iki katina cikmali', () => {
      const hand = [tile(1, 'blue', 5), tile(2, 'blue', 3)]; // 5 + 3 = 8, x2 = 16
      const pairs = [[tile(3, 'red', 7), tile(4, 'red', 7)]];
      const players = [player('w', []), player('a', hand, [], pairs)];
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(16);
    });
  });

  describe('Elde joker kalma cezasi (+101)', () => {
    it('El acmis oyuncu elde real joker tutarsa +101 ek ceza almali', () => {
      const joker = tile(99, JC, JV); // real joker (value = JV = 6)
      const hand = [tile(1, 'blue', 4), joker]; // handSum = 4 + 6 = 10, +101 joker ceza
      const opened = [[tile(2, 'red', 1), tile(3, 'red', 2), tile(4, 'red', 3)]];
      const players = [player('w', []), player('a', hand, opened)];
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(4 + JV + 101);
    });

    it('Hic el acmamissa joker cezasi uygulanmamali (202 yeterli)', () => {
      const joker = tile(99, JC, JV);
      const players = [player('w', []), player('a', [joker])]; // hic acmadi
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(202);
    });
  });

  describe('Co-op modu', () => {
    it('Kazanan takiminin her iki oyuncusu -101 almali', () => {
      const players = [
        player('p0', []), // P0 kazandi
        player('p1', [tile(1, 'blue', 5)]),
        player('p2', [tile(2, 'black', 3)]),
        player('p3', [tile(3, 'yellow', 7)]),
      ];
      const results = calculateRoundScores(players, 'p0', JC, JV, true);
      // Takim 1: p0 + p2 -- kazanan takimi, her ikisi de -101 almali
      expect(results.find((r) => r.id === 'p0')!.delta).toBe(-101);
      expect(results.find((r) => r.id === 'p2')!.delta).toBe(-101);
    });

    it('Kaybeden takimin skoru p1 + p3 toplamina esit olmali', () => {
      const hand1 = [tile(1, 'blue', 5)]; // hic acmadi -> 202
      const hand3 = [tile(2, 'black', 3)]; // hic acmadi -> 202
      const players = [
        player('p0', []),
        player('p1', hand1),
        player('p2', [tile(5, 'yellow', 1)]),
        player('p3', hand3),
      ];
      const results = calculateRoundScores(players, 'p0', JC, JV, true);
      // p1 + p3 hic acmadi: 202 + 202 = 404
      expect(results.find((r) => r.id === 'p1')!.delta).toBe(404);
      expect(results.find((r) => r.id === 'p3')!.delta).toBe(404);
    });
  });

  describe('Null oyuncu slotlari', () => {
    it('null oyuncuyu atlayip diger oyunculari hesaplamali', () => {
      const players: (PlayerScoreInput | null)[] = [
        player('w', []),
        null,
        player('a', [tile(1, 'blue', 5)]),
        null,
      ];
      const results = calculateRoundScores(players, 'w', JC, JV);
      expect(results).toHaveLength(2);
      expect(results.find((r) => r.id === 'w')!.delta).toBe(-101);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(202);
    });
  });

  describe('Ozel ceza sabitleri', () => {
    it('Ozellestirilmis ceza sabitleri kullanilabilmeli', () => {
      const players = [
        player('w', []),
        player('a', [tile(1, 'blue', 5)]),
      ];
      const results = calculateRoundScores(
        players,
        'w',
        JC,
        JV,
        false,
        { winnerBonusMul: 1, loserHandMul: 1 },
        {
          winnerBonus: -50,
          noOpenPenalty: 100,
          jokerInHandPenalty: 50,
        },
      );
      expect(results.find((r) => r.id === 'w')!.delta).toBe(-50);
      expect(results.find((r) => r.id === 'a')!.delta).toBe(100);
    });
  });
});
