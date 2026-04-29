import { createInitialDeal } from './game.logic';

describe('Dealer seçimi', () => {
  it('dealerIndex parametresi verilirse dealer o olmalı', () => {
    for (let idx = 0; idx < 4; idx++) {
      const deal = createInitialDeal({ dealerIndex: idx });
      expect(deal.dealerIndex).toBe(idx);
      expect(deal.playersHands[idx].length).toBe(22);
      // Diğer 3 oyuncu 21 taş
      const others = deal.playersHands
        .map((h, i) => i === idx ? null : h)
        .filter(h => h !== null);
      others.forEach(h => expect(h!.length).toBe(21));
    }
  });

  it('Random dealer 0..3 aralığında olmalı', () => {
    for (let i = 0; i < 50; i++) {
      const deal = createInitialDeal();
      expect(deal.dealerIndex).toBeGreaterThanOrEqual(0);
      expect(deal.dealerIndex).toBeLessThanOrEqual(3);
      expect(deal.playersHands[deal.dealerIndex].length).toBe(22);
    }
  });

  it('Tüm el uzunlukları toplamı 106 − 1 indicator − kalan deste ile tutarlı olmalı', () => {
    const deal = createInitialDeal({ dealerIndex: 0 });
    const totalHands = deal.playersHands.reduce((s, h) => s + h.length, 0);
    const total = totalHands + 1 /* indicator */ + deal.deck.length;
    expect(total).toBe(106);
    expect(totalHands).toBe(85); // 22 + 21 + 21 + 21
  });
});
