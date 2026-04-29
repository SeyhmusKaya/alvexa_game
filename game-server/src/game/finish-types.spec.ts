import { calculateRoundScores, OkeyColor, OkeyTile, PlayerScoreInput } from './game.logic';
import { FINISH_MULTIPLIERS, FinishType } from './game.constants';

const JC: OkeyColor = 'red';
const JV = 5;

const tile = (id: number, color: OkeyColor, value: number, fake = false): OkeyTile => ({
  id, color, value, isFakeOkey: fake,
});

const player = (
  id: string,
  hand: OkeyTile[],
  openedSets: OkeyTile[][] = [],
  openedPairs: OkeyTile[][] = [],
): PlayerScoreInput => ({ id, hand, openedSets, openedPairs });

describe('calculateRoundScores - FinishType multipliers', () => {
  const opened: OkeyTile[][] = [[tile(99, 'blue', 4), tile(100, 'blue', 5), tile(101, 'blue', 6)]];

  it('NORMAL: winner -101, loser kalan tas toplami', () => {
    const players = [player('w', []), player('l', [tile(1, 'blue', 7)], opened)];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.NORMAL]);
    expect(res.find(r => r.id === 'w')!.delta).toBe(-101);
    expect(res.find(r => r.id === 'l')!.delta).toBe(7);
  });

  it('CLOSED: winner -202 (bonus x2), loser hand x2', () => {
    const players = [player('w', []), player('l', [tile(1, 'blue', 7)], opened)];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.CLOSED]);
    expect(res.find(r => r.id === 'w')!.delta).toBe(-202);
    expect(res.find(r => r.id === 'l')!.delta).toBe(14);
  });

  it('DOUBLE_OKEY: winner -202, loser hand x4', () => {
    const players = [player('w', []), player('l', [tile(1, 'blue', 7)], opened)];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.DOUBLE_OKEY]);
    expect(res.find(r => r.id === 'w')!.delta).toBe(-202);
    expect(res.find(r => r.id === 'l')!.delta).toBe(28);
  });

  it('OPEN_OKEY: winner -202, loser hand x2', () => {
    const players = [player('w', []), player('l', [tile(1, 'blue', 7)], opened)];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.OPEN_OKEY]);
    expect(res.find(r => r.id === 'w')!.delta).toBe(-202);
    expect(res.find(r => r.id === 'l')!.delta).toBe(14);
  });

  it('PAIRS: winner -101, loser x2 (acmamissa 202 olarak kalir)', () => {
    const players = [player('w', []), player('l', [tile(1, 'blue', 7)], opened)];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.PAIRS]);
    expect(res.find(r => r.id === 'w')!.delta).toBe(-101);
    expect(res.find(r => r.id === 'l')!.delta).toBe(14);
  });

  it('Pairs-opened LOSER + DOUBLE_OKEY: x2 * x4 = x8', () => {
    const pairs: OkeyTile[][] = [[tile(50, 'blue', 7), tile(51, 'blue', 7)]];
    const players = [player('w', []), player('l', [tile(1, 'blue', 3)], [], pairs)];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.DOUBLE_OKEY]);
    // 3 * 2 (pairs-opened) * 4 (double okey) = 24
    expect(res.find(r => r.id === 'l')!.delta).toBe(24);
  });

  it('Acamamis LOSER + CLOSED: 202 * 2 = 404', () => {
    const players = [player('w', []), player('l', [tile(1, 'blue', 3)])];
    const res = calculateRoundScores(players, 'w', JC, JV, false, FINISH_MULTIPLIERS[FinishType.CLOSED]);
    expect(res.find(r => r.id === 'l')!.delta).toBe(404);
  });
});
