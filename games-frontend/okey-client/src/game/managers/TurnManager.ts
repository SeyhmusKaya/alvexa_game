/**
 * TurnManager
 * Tur suresi, sira degisimi ve timer UI'sini yonetir.
 */
export class TurnManager {
  // State
  currentPlayerIndex = 0;
  hasDrawnThisTurn = false;
  turnRemainingMs = 0;
  readonly baseTurnMs = 20000;

  private readonly TURN_ORDER = [0, 1, 2, 3];

  // Callbacks
  private getMyPlayerIndex: () => number;
  private getHandSize: () => number;
  private getPlayerTimerBars: () => (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Graphics | null)[];
  private drawTimerBorder: (
    g: Phaser.GameObjects.Graphics,
    w: number,
    h: number,
    ratio: number,
    color: number,
  ) => void;
  private showToast: (msg: string, type: 'info' | 'error') => void;

  constructor(config: {
    getMyPlayerIndex: () => number;
    getHandSize: () => number;
    getPlayerTimerBars: () => (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Graphics | null)[];
    drawTimerBorder: (g: Phaser.GameObjects.Graphics, w: number, h: number, ratio: number, color: number) => void;
    showToast: (msg: string, type: 'info' | 'error') => void;
  }) {
    this.getMyPlayerIndex = config.getMyPlayerIndex;
    this.getHandSize = config.getHandSize;
    this.getPlayerTimerBars = config.getPlayerTimerBars;
    this.drawTimerBorder = config.drawTimerBorder;
    this.showToast = config.showToast;
  }

  startTurn(playerIndex: number, extraMs: number = 0) {
    this.currentPlayerIndex = playerIndex;
    this.hasDrawnThisTurn = false;
    this.turnRemainingMs = this.baseTurnMs + extraMs;
    this.updatePlayerHighlights();

    if (this.currentPlayerIndex === this.getMyPlayerIndex()) {
      const handSize = this.getHandSize();
      if (handSize >= 22 || handSize === 15) {
        this.hasDrawnThisTurn = true;
      }
      // Tek, sade toast — durum fark etmeksizin
      this.showToast('Sıra Sizde', 'info');
    }
  }

  advanceTurn(extraMsForNext: number = 0) {
    const nextIndex = this.getNextPlayerIndex(this.currentPlayerIndex);
    this.startTurn(nextIndex, extraMsForNext);
  }

  getNextPlayerIndex(current: number): number {
    const i = this.TURN_ORDER.indexOf(current);
    if (i === -1) return 0;
    return this.TURN_ORDER[(i + 1) % this.TURN_ORDER.length];
  }

  tick(delta: number) {
    if (this.turnRemainingMs > 0) {
      this.turnRemainingMs -= delta;
      if (this.turnRemainingMs < 0) this.turnRemainingMs = 0;
      this.updateTimerUI();
    }
  }

  updateTimerUI() {
    const activeIndex = this.currentPlayerIndex;
    const bars = this.getPlayerTimerBars();
    const bar = bars[activeIndex];
    if (!bar) return;

    const ratio = Phaser.Math.Clamp(this.turnRemainingMs / this.baseTurnMs, 0, 1);

    let color = 0x22c55e;
    if (ratio < 0.3) {
      color = 0xef4444;
    } else if (ratio < 0.6) {
      color = 0xfacc15;
    }

    if (bar instanceof Phaser.GameObjects.Graphics) {
      const isHorizontal = activeIndex === 0 || activeIndex === 2;
      const w = isHorizontal ? 200 : 58;
      const h = isHorizontal ? 58 : 200;
      this.drawTimerBorder(bar, w, h, ratio, color);
    } else {
      bar.setScale(ratio, 1);
      bar.fillColor = color;
    }

    // Son 3 saniyede flash efekti (alpha pulse hizli)
    // Kritik: ratio < 0.15 (20s * 0.15 = 3s)
    if (ratio < 0.15 && ratio > 0) {
      // Hizli pulse — 250ms cycle
      const pulseAlpha = 0.5 + Math.abs(Math.sin(Date.now() / 125)) * 0.5;
      bar.alpha = pulseAlpha;
    } else if (ratio > 0) {
      // Aktif oyuncu bar'i tam opak olmali (updatePlayerHighlights ile uyumlu)
      bar.alpha = 1;
    }
  }

  updatePlayerHighlights() {
    const bars = this.getPlayerTimerBars();
    bars.forEach((bar, index) => {
      if (!bar) return;
      bar.alpha = index === this.currentPlayerIndex ? 1 : 0.25;
    });
  }
}
