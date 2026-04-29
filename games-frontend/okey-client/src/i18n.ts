export type LangCode = "tr" | "en" | "de" | "ru";

export type TranslationKey =
  | "game.title"
  | "game.subtitle"
  | "ui.balance"
  | "ui.waitingPlayers"
  | "ui.yourTurn"
  | "ui.otherTurn"
  | "ui.loading"
  | "ui.indicator"
  | "ui.joker"
  | "ui.sortTiles"
  | "ui.newDeal"
  | "ui.seriesArrange"
  | "ui.pairsArrange"
  | "ui.openHand";

type Translations = Record<LangCode, Record<TranslationKey, string>>;

export const translations: Translations = {
  tr: {
    "game.title": "Okey Classic",
    "game.subtitle": "KMR Oyun Sağlayıcısı",
    "ui.balance": "Bakiye",
    "ui.waitingPlayers": "Diğer oyuncular bekleniyor...",
    "ui.yourTurn": "Sıra sende",
    "ui.otherTurn": "Diğer oyuncunun sırası",
    "ui.loading": "Oyun yükleniyor...",
    "ui.indicator": "Gösterge",
    "ui.joker": "Okey",
    "ui.sortTiles": "Taşları sırala",
    "ui.newDeal": "Yeni dağıt",
    "ui.seriesArrange": "SERI DIZ",
    "ui.pairsArrange": "ÇIFT DIZ",
    "ui.openHand": "EL AÇ",
  },
  en: {
    "game.title": "Okey Classic",
    "game.subtitle": "KMR Game Provider",
    "ui.balance": "Balance",
    "ui.waitingPlayers": "Waiting for other players...",
    "ui.yourTurn": "Your turn",
    "ui.otherTurn": "Opponent's turn",
    "ui.loading": "Loading game...",
    "ui.indicator": "Indicator",
    "ui.joker": "Joker",
    "ui.sortTiles": "Sort tiles",
    "ui.newDeal": "New deal",
    "ui.seriesArrange": "SERIES",
    "ui.pairsArrange": "PAIRS",
    "ui.openHand": "OPEN HAND",
  },
  de: {
    "game.title": "Okey Classic",
    "game.subtitle": "KMR Spielanbieter",
    "ui.balance": "Guthaben",
    "ui.waitingPlayers": "Warten auf andere Spieler...",
    "ui.yourTurn": "Du bist dran",
    "ui.otherTurn": "Gegner ist dran",
    "ui.loading": "Spiel wird geladen...",
    "ui.indicator": "Anzeige-Stein",
    "ui.joker": "Joker",
    "ui.sortTiles": "Steine sortieren",
    "ui.newDeal": "Neu geben",
    "ui.seriesArrange": "SERIE",
    "ui.pairsArrange": "PAARE",
    "ui.openHand": "HAND ÖFFNEN",
  },
  ru: {
    "game.title": "Окей Классик",
    "game.subtitle": "Провайдер игр KMR",
    "ui.balance": "Баланс",
    "ui.waitingPlayers": "Ожидание других игроков...",
    "ui.yourTurn": "Ваш ход",
    "ui.otherTurn": "Ход соперника",
    "ui.loading": "Игра загружается...",
    "ui.indicator": "Показатель",
    "ui.joker": "Джокер",
    "ui.sortTiles": "Сортировать кости",
    "ui.newDeal": "Новая раздача",
    "ui.seriesArrange": "СЕРИЯ",
    "ui.pairsArrange": "ПАРЫ",
    "ui.openHand": "ОТКРЫТЬ РУКУ",
  },
};

export function t(lang: LangCode, key: TranslationKey): string {
  const table = translations[lang] || translations.tr;
  return table[key] ?? translations.tr[key];
}
