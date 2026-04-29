// src/game/okeyLogic.ts

// -----------------------------------------------------------------------------
// Tipler
// -----------------------------------------------------------------------------
export type OkeyColor = "yellow" | "blue" | "black" | "red" | "joker";

export interface OkeyTile {
  id: number;
  color: OkeyColor;
  value: number;        // 1–13, sahte okey için 0
  isFakeOkey?: boolean; // sahte okey flag
}

export interface OkeyInitialDeal {
  bottomHand: OkeyTile[]; // sen
  leftHand: OkeyTile[];   // sol bot
  topHand: OkeyTile[];    // üst bot
  rightHand: OkeyTile[];  // sağ bot
  deck: OkeyTile[];       // kalan deste
  indicator: OkeyTile;    // gösterge taşı
  jokerColor: OkeyColor;  // gerçek okey rengi
  jokerValue: number;     // gerçek okey değeri (1–13)
}

// Renkler (set üretimi ve sıralama için)
const COLORS: OkeyColor[] = ["yellow", "blue", "black", "red"];

// -----------------------------------------------------------------------------
// Taş Seti Üretimi (106 taş)
// -----------------------------------------------------------------------------
/**
 * Tüm okey taşlarını üretir:
 * - 1–13 arası, 4 renk, 2 set = 4 * 13 * 2 = 104 taş
 * - 2 adet sahte okey (joker görünümü) = 2 taş
 */
function createAllTiles(): OkeyTile[] {
  const tiles: OkeyTile[] = [];
  let id = 1;

  // Normal taşlar (104 adet)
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

  // 2 adet sahte okey
  for (let i = 0; i < 2; i++) {
    tiles.push({
      id: id++,
      color: "joker",
      value: 0,
      isFakeOkey: true,
    });
  }

  return tiles;
}

// Fisher–Yates shuffle
function shuffle<T>(array: T[]): T[] {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// -----------------------------------------------------------------------------
// Başlangıç Dağıtımı
// -----------------------------------------------------------------------------
/**
 * Başlangıç dağıtımı (Okey 101 için):
 * - 106 taş üretilir (104 normal + 2 sahte okey)
 * - Deste karıştırılır
 * - Sahte okeyler hariç rastgele bir gösterge seçilir
 * - Gerçek okey: gösterge + 1 (13 sonrası 1 döner)
 * - 4 oyuncuya 21'er taş dağıtılır (sen + 3 bot)
 * - Kalan taşlar destede kalır
 */
export function createInitialDeal(): OkeyInitialDeal {
  // Tüm taşı üret + karıştır
  const tiles = shuffle(createAllTiles());

  // Gösterge → sahte okey OLAMAZ
  let indicatorIndex = tiles.findIndex((t) => !t.isFakeOkey);
  if (indicatorIndex === -1) {
    throw new Error("Gösterge seçilemedi, gerçek taş yok!");
  }

  const indicator = tiles.splice(indicatorIndex, 1)[0];

  // Joker: gösterge + 1 (13 → 1 sarar)
  const jokerColor: OkeyColor = indicator.color;
  const jokerValue = indicator.value === 13 ? 1 : indicator.value + 1;

  // 4 oyuncuya 21'er taş
  const bottomHand: OkeyTile[] = [];
  const leftHand: OkeyTile[] = [];
  const topHand: OkeyTile[] = [];
  const rightHand: OkeyTile[] = [];

  const hands = [bottomHand, leftHand, topHand, rightHand];

  for (let i = 0; i < 21; i++) {
    for (let p = 0; p < hands.length; p++) {
      const t = tiles.pop();
      if (!t) break;
      hands[p].push(t);
    }
  }

  // Kalan taşlar destede
  const deck = tiles;

  return {
    bottomHand,
    leftHand,
    topHand,
    rightHand,
    deck,
    indicator,
    jokerColor,
    jokerValue,
  };
}

// -----------------------------------------------------------------------------
// UI Yardımcıları
// -----------------------------------------------------------------------------
/**
 * UI tarafında kullanmak için taşın arka plan rengini verir.
 */
export function getTileFillColor(
  tile: OkeyTile,
  isRealJoker: boolean
): number {
  if (tile.isFakeOkey) {
    // Sahte okey: açık kırmızı ton
    return 0xfee2e2;
  }
  if (isRealJoker) {
    // Gerçek okey: sarımsı vurgulu
    return 0xfacc15;
  }

  switch (tile.color) {
    case "yellow":
      return 0xfef9c3;
    case "blue":
      return 0xbfdbfe;
    case "black":
      return 0xe5e7eb;
    case "red":
      return 0xfecaca;
    default:
      return 0xf9fafb;
  }
}


export function getTileLabel(tile: OkeyTile, isRealJoker: boolean): string {
  if (tile.isFakeOkey) {
    return ":)"; // sahte okey
  }
  if (isRealJoker) {
    return ""; // gerçek okey
  }
  return String(tile.value);
}


export function sortTiles<T extends OkeyTile>(tiles: T[]): T[] {
  const colorOrder: OkeyColor[] = ["yellow", "blue", "black", "red", "joker"];

  return [...tiles].sort((a, b) => {
    const ca = colorOrder.indexOf(a.color);
    const cb = colorOrder.indexOf(b.color);
    if (ca !== cb) return ca - cb;

    if (a.value !== b.value) return a.value - b.value;

    return a.id - b.id;
  });
}
