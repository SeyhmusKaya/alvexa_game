import Phaser from 'phaser';

/**
 * Oyuncu kartinin uzerinde (veya altinda, pozisyona gore) konusma balonu goster.
 * showBubble(playerIndex, text) her cagirildiginda mevcut balonu degistirir.
 * 5sn sonra otomatik fade-out.
 */
export class ChatBubbleManager {
  private scene: Phaser.Scene;
  private bubbles: Map<number, Phaser.GameObjects.Container> = new Map();
  private timers: Map<number, Phaser.Time.TimerEvent> = new Map();
  private getBubbleAnchor: (playerIndex: number) => {
    x: number;
    y: number;
    side: 'top' | 'bottom' | 'left' | 'right';
  } | null;

  constructor(
    scene: Phaser.Scene,
    getBubbleAnchor: (
      playerIndex: number,
    ) => { x: number; y: number; side: 'top' | 'bottom' | 'left' | 'right' } | null,
  ) {
    this.scene = scene;
    this.getBubbleAnchor = getBubbleAnchor;
  }

  show(playerIndex: number, text: string, durationMs = 5000) {
    // Mevcut balonu yok et
    this.dismiss(playerIndex, false);

    const anchor = this.getBubbleAnchor(playerIndex);
    if (!anchor) return;

    const maxWidth = 240;
    const padX = 14;
    const padY = 10;
    const safeText = text.slice(0, 120);

    const txt = this.scene.add
      .text(0, 0, safeText, {
        fontSize: '13px',
        color: '#0f172a',
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontStyle: 'bold',
        wordWrap: { width: maxWidth - padX * 2, useAdvancedWrap: true },
        align: 'center',
      })
      .setOrigin(0.5);

    const w = Math.max(60, txt.width + padX * 2);
    const h = txt.height + padY * 2;

    // Shadow
    const shadow = this.scene.add.graphics();
    shadow.fillStyle(0x000000, 0.4);
    shadow.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, 14);

    // Body (white card with gold accent)
    const bg = this.scene.add.graphics();
    bg.fillStyle(0xffffff, 0.98);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    bg.lineStyle(1.5, 0xfbbf24, 0.55);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 14);

    // Top highlight for depth
    const hi = this.scene.add.graphics();
    hi.fillStyle(0xfef3c7, 0.35);
    hi.fillRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, Math.min(10, h / 3), 12);

    // Tail pointing toward card (depends on side)
    const tail = this.scene.add.graphics();
    tail.fillStyle(0xffffff, 0.98);
    tail.lineStyle(1.5, 0xfbbf24, 0.55);
    const tailSize = 8;
    switch (anchor.side) {
      case 'bottom': // Anchor is above bubble; tail points DOWN toward card
        tail.beginPath();
        tail.moveTo(-tailSize, h / 2);
        tail.lineTo(tailSize, h / 2);
        tail.lineTo(0, h / 2 + tailSize + 2);
        tail.closePath();
        tail.fillPath();
        break;
      case 'top': // Tail UP
        tail.beginPath();
        tail.moveTo(-tailSize, -h / 2);
        tail.lineTo(tailSize, -h / 2);
        tail.lineTo(0, -h / 2 - tailSize - 2);
        tail.closePath();
        tail.fillPath();
        break;
      case 'right': // Tail RIGHT
        tail.beginPath();
        tail.moveTo(w / 2, -tailSize);
        tail.lineTo(w / 2, tailSize);
        tail.lineTo(w / 2 + tailSize + 2, 0);
        tail.closePath();
        tail.fillPath();
        break;
      case 'left':
        tail.beginPath();
        tail.moveTo(-w / 2, -tailSize);
        tail.lineTo(-w / 2, tailSize);
        tail.lineTo(-w / 2 - tailSize - 2, 0);
        tail.closePath();
        tail.fillPath();
        break;
    }

    const container = this.scene.add.container(anchor.x, anchor.y);
    container.add([shadow, bg, hi, tail, txt]);
    container.setDepth(9999);
    container.setAlpha(0);
    container.setScale(0.7);

    this.scene.tweens.add({
      targets: container,
      alpha: 1,
      scale: 1,
      duration: 200,
      ease: 'Back.Out',
    });

    this.bubbles.set(playerIndex, container);

    const timer = this.scene.time.delayedCall(durationMs, () => {
      this.dismiss(playerIndex, true);
    });
    this.timers.set(playerIndex, timer);
  }

  private dismiss(playerIndex: number, animate: boolean) {
    const existing = this.bubbles.get(playerIndex);
    const timer = this.timers.get(playerIndex);
    if (timer) {
      timer.remove(false);
      this.timers.delete(playerIndex);
    }
    if (!existing) return;
    this.bubbles.delete(playerIndex);

    if (animate) {
      this.scene.tweens.add({
        targets: existing,
        alpha: 0,
        y: existing.y - 8,
        duration: 220,
        ease: 'Quad.In',
        onComplete: () => existing.destroy(),
      });
    } else {
      existing.destroy();
    }
  }

  /** Oyuncu kartlarinin pozisyonu degistiginde (resize/drawPlayers) — ekrandaki balonlari kaldir */
  clearAll() {
    this.bubbles.forEach((_c, idx) => this.dismiss(idx, false));
  }

  destroy() {
    this.clearAll();
  }
}
