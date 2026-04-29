import { randomInt } from 'crypto';

export type OkeyColor = 'yellow' | 'blue' | 'black' | 'red' | 'joker';

export interface OkeyTile {
  id: number;
  color: OkeyColor;
  value: number; // 1–13, 0 for fake okey
  isFakeOkey?: boolean;
}

export interface OkeyInitialDeal {
  playersHands: OkeyTile[][]; // 4 hands
  deck: OkeyTile[];
  indicator: OkeyTile;
  jokerColor: OkeyColor;
  jokerValue: number;
}

const COLORS: OkeyColor[] = ['yellow', 'blue', 'black', 'red'];

function createAllTiles(): OkeyTile[] {
  const tiles: OkeyTile[] = [];
  let id = 1;

  // Normal tiles (104 total)
  for (const color of COLORS) {
    for (let value = 1; value <= 13; value++) {
      for (let set = 0; set < 2; set++) {
        tiles.push({
          id: id++,
          color,
          value,
          isFakeOkey: false,
        });
      }
    }
  }

  // 2 Fake Okeys
  for (let i = 0; i < 2; i++) {
    tiles.push({
      id: id++,
      color: 'joker',
      value: 0,
      isFakeOkey: true,
    });
  }

  return tiles;
}

function shuffle<T>(array: T[]): T[] {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function secureRandomInt(minInclusive: number, maxExclusive: number): number {
  return randomInt(minInclusive, maxExclusive);
}

export interface DealOptions {
  dealerIndex?: number; // 0..3, dealer gets 22 tiles
}

export function createInitialDeal(options: DealOptions = {}): OkeyInitialDeal & { dealerIndex: number } {
  const tiles = shuffle(createAllTiles());

  // Indicator selection (cannot be fake okey)
  const indicatorIndex = tiles.findIndex((t) => !t.isFakeOkey);
  if (indicatorIndex === -1) {
    throw new Error('No valid indicator found');
  }

  const indicator = tiles.splice(indicatorIndex, 1)[0];

  // Joker: indicator + 1, same color, 13 wraps to 1
  const jokerColor = indicator.color;
  const jokerValue = indicator.value === 13 ? 1 : indicator.value + 1;

  const dealerIndex =
    typeof options.dealerIndex === 'number' && options.dealerIndex >= 0 && options.dealerIndex < 4
      ? options.dealerIndex
      : secureRandomInt(0, 4);

  const playersHands: OkeyTile[][] = [[], [], [], []];

  // Base 21 per player
  for (let i = 0; i < 21; i++) {
    for (let p = 0; p < 4; p++) {
      const t = tiles.pop();
      if (t) playersHands[p].push(t);
    }
  }

  // Dealer gets 22nd tile
  const extra = tiles.pop();
  if (extra) playersHands[dealerIndex].push(extra);

  return {
    playersHands,
    deck: tiles,
    indicator,
    jokerColor,
    jokerValue,
    dealerIndex,
  };
}

export function sortTiles(tiles: OkeyTile[]): OkeyTile[] {
    const colorOrder: OkeyColor[] = ["yellow", "blue", "black", "red", "joker"];
  
    return [...tiles].sort((a, b) => {
      const ca = colorOrder.indexOf(a.color);
      const cb = colorOrder.indexOf(b.color);
      if (ca !== cb) return ca - cb;
      if (a.value !== b.value) return a.value - b.value;
      return a.id - b.id;
    });
}

// Helper to get effective value of a tile (considering joker)
export function getTileEffectiveValue(tile: OkeyTile, jokerValue: number): number {
    if (tile.isFakeOkey) return jokerValue;
    return tile.value;
}

export function isRealJoker(tile: OkeyTile, jokerColor: OkeyColor, jokerValue: number): boolean {
    return tile.color === jokerColor && tile.value === jokerValue;
}

/**
 * Returns 'group' or 'run' for an open set to be extensible.
 * Used by processTile / joker swap logic.
 */
export function getSetType(tiles: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): 'group' | 'run' | null {
    const check = isValidSeries(tiles, jokerColor, jokerValue);
    if (!check.isValid) return null;
    return check.type === 'group' ? 'group' : 'run';
}

/**
 * Locates a REAL joker tile inside any of the opened sets/groups/pairs/runs
 * at a given player. Returns ref info for swap validation.
 */
export function findJokerInSet(set: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): number {
    return set.findIndex(t => isRealJoker(t, jokerColor, jokerValue));
}

/**
 * Determines what tile value/color a joker is currently representing
 * inside a given valid set.
 */
export function jokerRepresentation(
    set: OkeyTile[],
    jokerIndex: number,
    jokerColor: OkeyColor,
    jokerValue: number,
): { color: OkeyColor; value: number } | null {
    const check = isValidSeries(set, jokerColor, jokerValue);
    if (!check.isValid) return null;

    if (check.type === 'group') {
        // Same value, joker takes the shared value with a color that's NOT present
        const normals = set.filter((_, i) => i !== jokerIndex && !isRealJoker(set[i], jokerColor, jokerValue));
        if (normals.length === 0) return null;
        const firstVal = normals[0].isFakeOkey ? jokerValue : normals[0].value;
        const usedColors = new Set(normals.map(t => (t.isFakeOkey ? jokerColor : t.color)));
        const missing = COLORS.find(c => !usedColors.has(c));
        if (!missing) return null;
        return { color: missing, value: firstVal };
    }

    // Run
    // Find first non-wild normal to anchor
    const firstNormalIdx = set.findIndex((t, i) => i !== jokerIndex && !isRealJoker(t, jokerColor, jokerValue));
    if (firstNormalIdx === -1) return null;
    const anchor = set[firstNormalIdx];
    const anchorVal = anchor.isFakeOkey ? jokerValue : anchor.value;
    const anchorColor = anchor.isFakeOkey ? jokerColor : anchor.color;
    const represented = anchorVal + (jokerIndex - firstNormalIdx);
    if (represented < 1 || represented > 13) return null;
    return { color: anchorColor, value: represented };
}

export function calculateSeriesPoints(tiles: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): number {
    const check = isValidSeries(tiles, jokerColor, jokerValue);
    if (!check.isValid) return 0;

    const cards = tiles; // alias
    const wildcards = cards.filter(t => isRealJoker(t, jokerColor, jokerValue));
    // Fake Okey is NOT a wildcard in this logic, it just assumes a specific value.
    // However, if we filter it out of 'normals', we must treat it as 'normal' with substituted value.
    
    // Actually, for calculation, we can treat Fake Okey as a normal tile with value=jokerValue-1? No.
    // Fake Okey Value = jokerValue (if jokerValue is the value of the wildcard).
    // Wait. `jokerValue` in arguments is the value of the wildcard (e.g. 2 if indicator is 1).
    // So Fake Okey has value `jokerValue` and color `jokerColor`.
    
    // Logic below separates 'normals' (fixed identity) vs 'wildcards' (flexible).
    // Real Joker is Flexible. Fake Okey is Fixed (conceptually).
    
    const normals = cards.filter(t => !isRealJoker(t, jokerColor, jokerValue));
    // normals includes Fake Okey? Yes.
    
    if (normals.length === 0) {
        // All real jokers
        return cards.length * 10;
    }

    let sum = 0;

    if (check.type === 'group') {
        // Group: All normals must have same value. 
        // We find the value from the first normal.
        // If first normal is Fake Okey, its value is `jokerValue`.
        let firstVal = normals[0].value;
        if (normals[0].isFakeOkey) firstVal = jokerValue;
        
        sum = cards.length * firstVal;
    } else {
        // Run
        // Find first NON-WILDCARD tile to serve as anchor.
        const firstNormalIdx = cards.findIndex(t => !isRealJoker(t, jokerColor, jokerValue));
        const anchorTile = cards[firstNormalIdx];
        
        // Determine anchor value
        let anchorVal = anchorTile.value;
        if (anchorTile.isFakeOkey) anchorVal = jokerValue;

        sum = cards.reduce((acc, _, i) => {
            let val = anchorVal - (firstNormalIdx - i);
            if (val < 1) val = 1; 
            if (val > 13) val = 13;
            // Strict logic: no wrapping
            return acc + val;
        }, 0);
    }

    return sum;
}

export function isValidSeries(tiles: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): { isValid: boolean; type?: 'group' | 'concatenation' } {
    if (tiles.length < 3) return { isValid: false };

    const isWild = (t: OkeyTile) => isRealJoker(t, jokerColor, jokerValue);
    const normals = tiles.filter(t => !isWild(t));

    // Case: All Jokers
    if (normals.length === 0) return { isValid: true, type: 'group' }; 

    // Check Group (Same Value)
    // First, determine the 'target value' from the first normal tile
    let firstVal = normals[0].value;
    if (normals[0].isFakeOkey) firstVal = jokerValue;
    
    const isGroupInputs = normals.every(t => {
        let val = t.value;
        if (t.isFakeOkey) val = jokerValue;
        return val === firstVal;
    });
    
    if (isGroupInputs) {
        const colors = new Set(normals.map(t => t.isFakeOkey ? jokerColor : t.color));
        if (colors.size === normals.length) {
            return { isValid: true, type: 'group' };
        }
    }

    // Check Run (Same Color, Consecutive)
    // Determine target color from first normal
    let firstColor = normals[0].color;
    if (normals[0].isFakeOkey) firstColor = jokerColor;
    
    const isRunInputs = normals.every(t => {
        let col = t.color;
        if (t.isFakeOkey) col = jokerColor;
        return col === firstColor;
    });
    
    if (isRunInputs) {
        for (let k = 0; k < normals.length - 1; k++) {
            const cur = normals[k];
            const next = normals[k+1];
            
            // Get effective values/indices
            const idxCur = tiles.indexOf(cur);
            const idxNext = tiles.indexOf(next);
            const dist = idxNext - idxCur;
            
            let vCur = cur.value; if (cur.isFakeOkey) vCur = jokerValue;
            let vNext = next.value; if (next.isFakeOkey) vNext = jokerValue;
            
            const valDiff = vNext - vCur;
             
            if (valDiff !== dist) return { isValid: false };
        }

        // Bounds Check (Strict 1..13)
        const firstNormalIdx = tiles.findIndex(t => !isWild(t));
        const anchor = tiles[firstNormalIdx];
        
        let baseVal = anchor.value; 
        if (anchor.isFakeOkey) baseVal = jokerValue;
        
        const startVal = baseVal - firstNormalIdx;
        const endVal = startVal + tiles.length - 1;

        if (startVal < 1 || endVal > 13) return { isValid: false };
        
        return { isValid: true, type: 'concatenation' };
    }

    return { isValid: false };
}

export function isValidPair(tiles: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): boolean {
    if (tiles.length !== 2) return false;

    const t1 = tiles[0];
    const t2 = tiles[1];

    const isWild = (t: OkeyTile) => isRealJoker(t, jokerColor, jokerValue) || t.isFakeOkey;

    // Two wildcards? Always valid pair.
    if (isWild(t1) && isWild(t2)) return true;

    // One wildcard? Always valid pair.
    if (isWild(t1) || isWild(t2)) return true;

    // Normal check: Same color AND Same value
    if (t1.color === t2.color && t1.value === t2.value) return true;

    return false;
}

// --- BOT HELPER LOGIC ---

export function findBestSets(hand: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): { sets: OkeyTile[][]; totalScore: number } {
  // 1. Separate Wildcards (Real Jokers)
  const realJokers: OkeyTile[] = [];
  const normalTiles: OkeyTile[] = [];

  hand.forEach(t => {
      if (isRealJoker(t, jokerColor, jokerValue)) {
          realJokers.push(t);
      } else {
          normalTiles.push(t);
      }
  });

  // Sort normals deeply
  const sortedNormals = sortTiles(normalTiles);

  const foundSets: OkeyTile[][] = [];
  const usedTileIds = new Set<number>();

  // Helper to check if tile used
  const isUsed = (t: OkeyTile) => usedTileIds.has(t.id);
  const markUsed = (tiles: OkeyTile[]) => tiles.forEach(t => usedTileIds.add(t.id));

  // A. Find "Pure" Groups (Same Value, Different Colors) without Jokers
  // Map value -> tiles
  const byValue = new Map<number, OkeyTile[]>();
  sortedNormals.forEach(t => {
      const val = t.isFakeOkey ? jokerValue : t.value;
      if (!byValue.has(val)) byValue.set(val, []);
      byValue.get(val)!.push(t);
  });

  // Check each value bucket for groups >= 3
  byValue.forEach((tiles, val) => {
      // Filter distinct colors
      const distinctColorTiles: OkeyTile[] = [];
      const seenColors = new Set<string>();
      
      tiles.forEach(t => {
          const col = t.isFakeOkey ? jokerColor : t.color;
          if (!seenColors.has(col)) {
              seenColors.add(col);
              distinctColorTiles.push(t);
          }
      });

      if (distinctColorTiles.length >= 3) {
           // Found a pure group!
           // Check availability
           const available = distinctColorTiles.filter(t => !isUsed(t));
           if (available.length >= 3) {
               foundSets.push(available);
               markUsed(available);
           }
      }
  });

  // B. Find "Pure" Runs (Same Color, Consecutive) without Jokers
  // Map color -> tiles
  const byColor = new Map<string, OkeyTile[]>();
  sortedNormals.forEach(t => {
      if (isUsed(t)) return;
      const col = t.isFakeOkey ? jokerColor : t.color;
      if (!byColor.has(col)) byColor.set(col, []);
      byColor.get(col)!.push(t);
  });

  // Check each color bucket
  byColor.forEach((tiles, col) => {
      // Sort by value
      tiles.sort((a, b) => {
          const va = a.isFakeOkey ? jokerValue : a.value;
          const vb = b.isFakeOkey ? jokerValue : b.value;
          return va - vb;
      });

      // Find consecutive segments
      let currentRun: OkeyTile[] = [];
      
      for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          const val = t.isFakeOkey ? jokerValue : t.value;

          if (currentRun.length === 0) {
              currentRun.push(t);
          } else {
              const last = currentRun[currentRun.length - 1];
              const lastVal = last.isFakeOkey ? jokerValue : last.value;
              
              if (val === lastVal + 1) {
                  currentRun.push(t);
              } else if (val === lastVal) {
                  // Duplicate value (same color, same val) - ignore for run
                  continue;
              } else {
                  // Break in sequence
                  if (currentRun.length >= 3) {
                      foundSets.push([...currentRun]);
                      markUsed(currentRun);
                  }
                  currentRun = [t];
              }
          }
      }
      if (currentRun.length >= 3) {
          foundSets.push([...currentRun]);
          markUsed(currentRun);
      }
  });

  // C. Utilize Jokers to complete "Almost" Sets
  if (realJokers.length > 0) {
       const remaining = sortedNormals.filter(t => !isUsed(t));
       const remainByValue = new Map<number, OkeyTile[]>();
       remaining.forEach(t => {
            const val = t.isFakeOkey ? jokerValue : t.value;
            if (!remainByValue.has(val)) remainByValue.set(val, []);
            remainByValue.get(val)!.push(t);
       });

       remainByValue.forEach((tiles, val) => {
           if (realJokers.length === 0) return;
           
           // Filter distinct colors
           const unique = new Map<string, OkeyTile>();
           tiles.forEach(t => {
               const col = t.isFakeOkey ? jokerColor : t.color;
               if (!unique.has(col)) unique.set(col, t);
           });
           
           const distinct = Array.from(unique.values());
           if (distinct.length === 2 && realJokers.length >= 1) {
               // Form group: T1, T2, Joker
               const joker = realJokers.pop()!;
               const set = [distinct[0], distinct[1], joker];
               foundSets.push(set);
               markUsed([distinct[0], distinct[1]]); 
           }
       });
  }

  // Calculate Total Score
  let totalScore = 0;
  foundSets.forEach(set => {
      totalScore += calculateSeriesPoints(set, jokerColor, jokerValue);
  });

  return { sets: foundSets, totalScore };
}

export function findBestPairs(hand: OkeyTile[], jokerColor: OkeyColor, jokerValue: number): { pairs: OkeyTile[][]; pairCount: number } {
    const realJokers: OkeyTile[] = [];
    const normals: OkeyTile[] = [];
    
    hand.forEach(t => {
        if (isRealJoker(t, jokerColor, jokerValue)) realJokers.push(t);
        else normals.push(t);
    });

    const pairs: OkeyTile[][] = [];
    const usedIds = new Set<number>();
    
    // 1. Find Natural Pairs (Identical)
    const sorted = sortTiles(normals);
    
    for (let i = 0; i < sorted.length - 1; i++) {
        if (usedIds.has(sorted[i].id)) continue;
        
        const t1 = sorted[i];
        const t2 = sorted[i+1];
        
        if (t1.color === t2.color && t1.value === t2.value) {
            pairs.push([t1, t2]);
            usedIds.add(t1.id);
            usedIds.add(t2.id);
            i++; // skip next
        }
    }
    
    // 2. Use Jokers for loose tiles
    while (realJokers.length > 0) {
        if (realJokers.length >= 2) {
             const j1 = realJokers.pop()!;
             const j2 = realJokers.pop()!;
             pairs.push([j1, j2]);
        } else if (realJokers.length === 1) {
             const j1 = realJokers.pop()!;
             const loose = sorted.find(t => !usedIds.has(t.id));
             if (loose) {
                 pairs.push([loose, j1]);
                 usedIds.add(loose.id);
             }
        }
    }

    return { pairs, pairCount: pairs.length };
}

// ---- Skor Hesaplama ----

export interface PlayerScoreInput {
  id: string;
  hand: OkeyTile[];
  openedSets: OkeyTile[][];
  openedPairs: OkeyTile[][];
}

export interface ScoreResult {
  id: string;
  delta: number;
}

export interface FinishContext {
  winnerBonusMul: number;   // Winner -101 * mul
  loserHandMul: number;     // Each loser's remaining-hand-sum * mul (applied AFTER pairs x2 if any)
}

/**
 * Bir round sonu icin oyuncu basi puan deltalarini hesaplar.
 * Saf fonksiyon -- yan etkisi yok, test edilebilir.
 *
 * @param players 4 oyuncu (null gecilirse atlanir)
 * @param winnerId Eli bitiren oyuncunun id'si, yoksa null (deste bitti/round iptal)
 * @param jokerColor Joker rengi
 * @param jokerValue Joker degeri
 * @param isCoop Co-op modu aktif mi
 * @param finishCtx Biti\u015f tipi carpanlari
 * @param penalties Temel ceza sabitleri
 */
export function calculateRoundScores(
  players: (PlayerScoreInput | null)[],
  winnerId: string | null,
  jokerColor: OkeyColor,
  jokerValue: number,
  isCoop = false,
  finishCtx: FinishContext = { winnerBonusMul: 1, loserHandMul: 1 },
  penalties = {
    winnerBonus: -101,
    noOpenPenalty: 202,
    jokerInHandPenalty: 101,
  },
): ScoreResult[] {
  const deltas = new Map<string, number>();

  if (winnerId) {
    deltas.set(winnerId, penalties.winnerBonus * finishCtx.winnerBonusMul);
  }

  players.forEach((p) => {
    if (!p || (winnerId && p.id === winnerId)) return;

    const hasOpenedSeries = p.openedSets.length > 0;
    const hasOpenedPairs = p.openedPairs.length > 0;

    let penalty: number;
    if (hasOpenedSeries || hasOpenedPairs) {
      let handSum = p.hand.reduce((sum, t) => sum + (t.isFakeOkey ? 10 : t.value), 0);
      if (hasOpenedPairs) handSum *= 2;          // Loser ac\u0131l\u0131\u015f \u00e7ift ise kendi cezas\u0131 x2
      handSum *= finishCtx.loserHandMul;          // Finish tipi \u00e7arpan\u0131 (double okey x4, closed x2, vs)
      penalty = handSum;

      const hasRealJoker = p.hand.some(
        (t) => !t.isFakeOkey && t.color === jokerColor && t.value === jokerValue,
      );
      if (hasRealJoker) penalty += penalties.jokerInHandPenalty;
    } else {
      penalty = penalties.noOpenPenalty * finishCtx.loserHandMul;
    }

    deltas.set(p.id, penalty);
  });

  if (isCoop) {
    const [p0, p1, p2, p3] = players;
    const winnerIdResolved = winnerId;

    const applyTeam = (a: PlayerScoreInput | null, b: PlayerScoreInput | null) => {
      if (!a && !b) return;
      const aWins = a && a.id === winnerIdResolved;
      const bWins = b && b.id === winnerIdResolved;
      let teamDelta: number;
      if (aWins || bWins) {
        teamDelta = penalties.winnerBonus * finishCtx.winnerBonusMul;
      } else {
        const da = (a && deltas.get(a.id)) || 0;
        const db = (b && deltas.get(b.id)) || 0;
        teamDelta = da + db;
      }
      if (a) deltas.set(a.id, teamDelta);
      if (b) deltas.set(b.id, teamDelta);
    };

    applyTeam(p0, p2);
    applyTeam(p1, p3);
  }

  return players
    .filter((p): p is PlayerScoreInput => p !== null)
    .map((p) => ({ id: p.id, delta: deltas.get(p.id) ?? 0 }));
}
