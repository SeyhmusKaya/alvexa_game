// league.constants.ts - Lig tanimlari ve yardimci fonksiyonlar

export interface League {
  id: string;
  name: string;
  minBet: number;
  maxBet: number;
  icon: string;
  color: string;
  gradient: string;
  description: string;
  order: number;
}

export const LEAGUES: League[] = [
  {
    id: 'baslangic',
    name: 'Başlangıç Ligi',
    minBet: 50,
    maxBet: 499,
    icon: '🥉',
    color: '#cd7f32',
    gradient: 'linear-gradient(135deg, #cd7f32 0%, #8b5a2b 100%)',
    description: 'Yeni başlayanlar için uygun masalar',
    order: 1,
  },
  {
    id: 'amator',
    name: 'Amatör Ligi',
    minBet: 500,
    maxBet: 1_999,
    icon: '🥈',
    color: '#c0c0c0',
    gradient: 'linear-gradient(135deg, #e8e8e8 0%, #a0a0a0 100%)',
    description: 'Tecrübe kazanmak isteyenlere',
    order: 2,
  },
  {
    id: 'profesyonel',
    name: 'Profesyonel Ligi',
    minBet: 2_000,
    maxBet: 9_999,
    icon: '🥇',
    color: '#ffd700',
    gradient: 'linear-gradient(135deg, #ffd700 0%, #d4a017 100%)',
    description: 'Usta oyuncular için rekabetçi masalar',
    order: 3,
  },
  {
    id: 'usta',
    name: 'Usta Ligi',
    minBet: 10_000,
    maxBet: 49_999,
    icon: '💎',
    color: '#60a5fa',
    gradient: 'linear-gradient(135deg, #60a5fa 0%, #2563eb 100%)',
    description: 'Yüksek bahisli usta masaları',
    order: 4,
  },
  {
    id: 'elit',
    name: 'Elit Ligi',
    minBet: 50_000,
    maxBet: Number.MAX_SAFE_INTEGER,
    icon: '👑',
    color: '#a855f7',
    gradient: 'linear-gradient(135deg, #a855f7 0%, #6b21a8 100%)',
    description: 'Sadece büyük oyuncular için VIP masalar',
    order: 5,
  },
];

export function getLeagueForBet(betAmount: number): League {
  for (const league of LEAGUES) {
    if (betAmount >= league.minBet && betAmount <= league.maxBet) {
      return league;
    }
  }
  return LEAGUES[0];
}

export function parseBetAmount(bet: string | number | undefined): number {
  if (typeof bet === 'number') return bet;
  if (!bet) return 0;
  const match = String(bet).match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}
