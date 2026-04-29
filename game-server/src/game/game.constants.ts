// game.constants.ts - Oyun sabit degerleri
// Magic number kullanmak yerine bu sabitleri import et

// --- TUR SURESI ---
export const TURN_DURATION_MS = 20_000;          // Normal tur suresi (ms)
export const TIMER_EXTENSION_MS = 15_000;         // Seri/cift actiktan sonra eklenen sure (ms)
export const BOT_TURN_DELAY_MS = 500;             // Bot hamle baslangic gecikmesi (ms)
export const BOT_ACTION_DELAY_MS = 1_500;         // Bot discard emit gecikmesi (ms)

// --- YENİDEN BASLAMA ---
export const RESTART_DELAY_MS = 5_000;            // Tur bittikten sonra yeni tura gecis gecikmesi (ms)
// Disconnect toleransı: tarayıcı refresh / kısa ağ hıçkırığı tolerans verelim.
// 15sn içinde reconnect olmazsa oyuncu masayı terk etmiş sayılır → bot devralır, masa
// bot-only kaldıysa kapatılır. Kullanıcı yeni bir "Hemen Oyna" ile gelirse eski odadan
// evictFromOtherRooms ile zaten çıkartılır (çakışma olmaz).
export const DISCONNECT_GRACE_PERIOD_MS = 15_000;

// --- SKOR / CEZA ---
export const SCORE_OPENING_MINIMUM = 101;         // Seri acma minimum puan
export const PAIRS_OPENING_MINIMUM = 5;           // Cift acma minimum cift sayisi
export const PENALTY_NO_OPEN = 202;               // Hic el acamamanin cezasi
export const PENALTY_OKEY_DISCARD = 101;          // Joker (okey) atmanin cezasi
export const WINNER_BONUS = -101;                 // Kazanana verilen bonus (negatif = puan dususu)
export const JOKER_IN_HAND_PENALTY = 101;         // Elde real joker kalirsa ceza

// --- TAS SAYILARI ---
export const TOTAL_TILES = 106;                   // Toplam tas sayisi
export const NORMAL_TILES = 104;                  // Normal tas sayisi (4 renk x 13 deger x 2 set)
export const FAKE_OKEY_COUNT = 2;                 // Sahte okey sayisi
export const PLAYER_COUNT = 4;                    // Oyuncu sayisi
export const INITIAL_HAND_SIZE = 21;              // Normal baslangic el sayisi
export const FIRST_PLAYER_HAND_SIZE = 22;         // Ilk oyuncunun baslangic el sayisi
export const TILE_MIN_VALUE = 1;                  // Minimum tas degeri
export const TILE_MAX_VALUE = 13;                 // Maksimum tas degeri

// --- FINANSAL ---
export const INITIAL_CHIPS = 1_000;               // Yeni oyuncuya verilen baslangic chip

// --- BOT ---
export const BOT_OPEN_DELAY_MS = 500;             // Bot el acma gecikme suresi (ms)

// --- RENKLER ---
export const TILE_COLORS = ['yellow', 'blue', 'black', 'red'] as const;
export type TileColor = typeof TILE_COLORS[number] | 'joker';

// --- BITIS TIPLERI ve CARPANLAR ---
export enum FinishType {
  NORMAL       = 'normal',         // Standart son tas ile bitme
  CLOSED       = 'closed',         // Elden bitme (hic acmadan tum eli tek hamlede acip bitirme) -> x2 odul / x2 ceza
  DOUBLE_OKEY  = 'double_okey',    // Son tas olarak joker atarak bitme -> x4 ceza
  OPEN_OKEY    = 'open_okey',      // Soldaki attigi joker'i alip bitme -> x2 odul / x2 ceza
  GOSTERGE     = 'gosterge',       // Son taslardan biri gosterge ise -> x2 odul / x2 ceza
  PAIRS        = 'pairs',          // Cift acilisla bitme -> rakiplerin el cezasi x2
}

export const FINISH_MULTIPLIERS: Record<FinishType, { winnerBonusMul: number; loserHandMul: number }> = {
  [FinishType.NORMAL]:      { winnerBonusMul: 1, loserHandMul: 1 },
  [FinishType.CLOSED]:      { winnerBonusMul: 2, loserHandMul: 2 },
  [FinishType.DOUBLE_OKEY]: { winnerBonusMul: 2, loserHandMul: 4 },
  [FinishType.OPEN_OKEY]:   { winnerBonusMul: 2, loserHandMul: 2 },
  [FinishType.GOSTERGE]:    { winnerBonusMul: 2, loserHandMul: 2 },
  [FinishType.PAIRS]:       { winnerBonusMul: 1, loserHandMul: 2 },
};

// --- FOLDED / PAS GEC ---
export const SKIP_OPEN_RESET_WHEN_ALL_SKIP = true; // 4 oyuncu pas gecerse round iptal
export const ALL_PAIRS_OPEN_CANCEL_ROUND   = true; // 4 oyuncu cift acarsa tur iptal
