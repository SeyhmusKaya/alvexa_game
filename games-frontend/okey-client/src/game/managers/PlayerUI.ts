import type { OkeyTile } from '../okeyLogic';

interface PlayerInfo {
  name: string;
  chips: number;
}

/**
 * PlayerUI — 4 oyuncu kartinin render, animasyon ve glow yönetimi.
 * Okey101Scene'den ayrilmis saf UI manager; scene referansi + callback config ile calısır.
 */
export class PlayerUI {
  private readonly scene: Phaser.Scene;
  private readonly getVisualIndex: (serverIndex: number) => number;
  private readonly getCurrencySymbol: () => string;
  private readonly onProcessAll: () => void;
  private readonly onUndo: () => void;
  private readonly onPlayTasIsle: () => void;

  // Tile sabitler (Okey101Scene ile uyumlu)
  private readonly TILE_W = 45;
  private readonly TILE_H = 63;

  // Public state — TurnManager ve ChatBubble gibi disarıdan erisilen
  public containers: Phaser.GameObjects.Container[] = [];
  public timerBars: (Phaser.GameObjects.Graphics | null)[] = [null, null, null, null];
  public uiScale = 1.0;
  public rackScale = 1.0;

  private activeGlow?: Phaser.GameObjects.Graphics;
  private activePulseTween?: Phaser.Tweens.Tween;

  constructor(config: {
    scene: Phaser.Scene;
    getVisualIndex: (serverIndex: number) => number;
    getCurrencySymbol: () => string;
    onProcessAll: () => void;
    onUndo: () => void;
    onPlayTasIsle: () => void;
  }) {
    this.scene = config.scene;
    this.getVisualIndex = config.getVisualIndex;
    this.getCurrencySymbol = config.getCurrencySymbol;
    this.onProcessAll = config.onProcessAll;
    this.onUndo = config.onUndo;
    this.onPlayTasIsle = config.onPlayTasIsle;
  }

  /**
   * 4 oyuncu kartini sifirdan cizip `containers` dizisini doldurur.
   * handleResize() ve drawPlayers() sonrasi cagrilir.
   */
  draw(
    centerX: number,
    centerY: number,
    rackY: number,
    players: (PlayerInfo | null)[],
    uiScale: number,
    rackScale: number,
  ) {
    this.uiScale = uiScale;
    this.rackScale = rackScale;

    this.containers.forEach(c => c.destroy());
    this.containers = [];
    this.timerBars = new Array(4).fill(null);

    const sceneW = this.scene.scale.width;
    const sceneH = this.scene.scale.height;

    const sideMargin = sceneW * 0.02;
    const leftX = sideMargin;
    const rightX = sceneW - sideMargin;

    for (let i = 0; i < 4; i++) {
      const visual = this.getVisualIndex(i);
      const p = players[i];
      const name = p ? p.name : `Player ${i + 1}`;
      const chips = p ? p.chips : 0;

      let cont: Phaser.GameObjects.Container | null = null;

      if (visual === 0) {
        const visualRackTopY = rackY - (this.TILE_H * rackScale) / 2;
        const gap = sceneH * 0.06;
        const estimatedCardHalfH = 45 * uiScale;
        const bottomCardY = visualRackTopY - gap - estimatedCardHalfH;

        cont = this.createHorizontalPlayerCard(centerX, bottomCardY, name, false, i, chips);

        if (sceneW < 1024) {
          const btnRadius = 25 * uiScale;
          const btnDiam = btnRadius * 2;
          const btnGap = 15 * uiScale;
          const cardHalfW = (240 * uiScale) / 2;
          const btnY = bottomCardY;
          const startX = centerX - cardHalfW - btnRadius - btnGap;

          const isleX = startX;
          const toplaX = isleX - btnDiam - btnGap;

          const createCircBtn = (x: number, lbl: string, clr: number, cb: () => void) => {
            const c = this.scene.add.container(x, btnY);
            const bg = this.scene.add.circle(0, 0, btnRadius, clr);
            bg.setStrokeStyle(2, 0xffffff);
            const txt = this.scene.add.text(0, 0, lbl, {
              fontSize: (15 * uiScale) + 'px',
              color: '#ffffff',
              fontFamily: 'Segoe UI, sans-serif',
              fontStyle: 'bold',
            }).setOrigin(0.5);
            bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
              this.scene.tweens.add({ targets: c, scale: 0.9, duration: 50, yoyo: true });
              cb();
            });
            c.add([bg, txt]);
            this.containers.push(c as any);
          };

          createCircBtn(isleX, 'İŞLE', 0x0f766e, () => { this.onPlayTasIsle(); this.onProcessAll(); });
          createCircBtn(toplaX, 'GERİ', 0x64748b, () => { this.onUndo(); });
        }
      } else if (visual === 1) {
        let rightPlayerY = centerY - 35;
        if (sceneW <= 1024) rightPlayerY += sceneH * 0.04;
        cont = this.createSidePlayerCard(rightX - 20 * uiScale, rightPlayerY, name, 'right', i, chips);
      } else if (visual === 2) {
        const topCardY = sceneH * 0.03 + 10 * uiScale;
        cont = this.createHorizontalPlayerCard(centerX, topCardY, name, true, i, chips);
      } else if (visual === 3) {
        let leftPlayerY = centerY - 35;
        if (sceneW <= 1024) leftPlayerY += sceneH * 0.04;
        cont = this.createSidePlayerCard(leftX + 20 * uiScale, leftPlayerY, name, 'left', i, chips);
      }

      if (cont) {
        cont.setScale(uiScale);
        this.containers.push(cont);
      }
    }
  }

  /**
   * Aktif oyuncu kartinin etrafinda altin pulse glow goster.
   * Her tur degisiminde cagrilir; eski glow temizlenir ve yeni karta tasinir.
   */
  updateActiveCardPulse(playerIndex: number) {
    if (this.activePulseTween) { this.activePulseTween.stop(); this.activePulseTween = undefined; }
    if (this.activeGlow) { this.activeGlow.destroy(); this.activeGlow = undefined; }

    const card = this.containers[playerIndex];
    if (!card) return;

    const visual = this.getVisualIndex(playerIndex);
    const isHorizontal = visual === 0 || visual === 2;
    const w = isHorizontal ? 260 : 54;
    const h = isHorizontal ? 70 : 210;

    const glow = this.scene.add.graphics();
    glow.lineStyle(3, 0xfbbf24, 1);
    glow.strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    glow.x = card.x;
    glow.y = card.y;
    glow.setScale(card.scale);
    glow.setDepth((card.depth || 0) - 1);
    glow.setAlpha(0.3);

    this.activeGlow = glow;
    this.activePulseTween = this.scene.tweens.add({
      targets: glow,
      alpha: { from: 0.3, to: 0.95 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  /**
   * Chat balonu ankoru: oyuncunun kartina gore balon konumunu ve yonunu ver.
   */
  getChatBubbleAnchor(serverIndex: number):
    { x: number; y: number; side: 'top' | 'bottom' | 'left' | 'right' } | null
  {
    const cont = this.containers[serverIndex];
    if (!cont) return null;
    const visual = this.getVisualIndex(serverIndex);
    const gap = 72 * this.uiScale;
    switch (visual) {
      case 0: return { x: cont.x, y: cont.y - gap, side: 'bottom' };
      case 1: return { x: cont.x - gap, y: cont.y, side: 'right' };
      case 2: return { x: cont.x, y: cont.y + gap, side: 'top' };
      case 3: return { x: cont.x + gap, y: cont.y, side: 'left' };
      default: return { x: cont.x, y: cont.y - gap, side: 'bottom' };
    }
  }

  /**
   * Rakip oyuncu desteden tas cektiginde deck'ten kartlarina ucan animasyon.
   */
  animateDeckToPlayer(
    playerIndex: number,
    deckContainer: Phaser.GameObjects.Container | null,
  ) {
    if (!deckContainer) return;
    const card = this.containers[playerIndex];
    if (!card) return;

    const startX = deckContainer.x;
    const startY = deckContainer.y;
    const w = this.TILE_W * this.rackScale;
    const h = this.TILE_H * this.rackScale;

    const cont = this.scene.add.container(startX, startY);
    const body = this.scene.add.rectangle(0, 0, w, h, 0xe5e7eb);
    body.setStrokeStyle(2, 0x9ca3af);
    const stripe = this.scene.add.rectangle(0, -h / 2 + 6, w - 8, 8, 0xd1d5db);
    const label = this.scene.add.text(0, 0, '?', {
      fontSize: (h * 0.4) + 'px',
      color: '#6b7280',
      fontStyle: 'bold',
      fontFamily: 'Segoe UI, system-ui, sans-serif',
    }).setOrigin(0.5);
    cont.add([body, stripe, label]);
    cont.setDepth(500);
    cont.setScale(0.8);

    this.scene.tweens.add({
      targets: cont,
      x: card.x,
      y: card.y,
      scale: 0.4,
      alpha: 0,
      duration: 350,
      ease: 'Quadratic.Out',
      onComplete: () => cont.destroy(),
    });
  }

  /**
   * Rakip yandan tas aldiginda discard pozisyonundan kartina ucan animasyon.
   */
  animatePickToPlayer(
    playerIndex: number,
    tile: OkeyTile,
    discardPositions: { x: number; y: number }[],
  ) {
    const card = this.containers[playerIndex];
    if (!card) return;

    const leftServerIdx = (playerIndex - 1 + 4) % 4;
    const leftVisual = this.getVisualIndex(leftServerIdx);
    const srcPos = discardPositions[leftVisual];
    if (!srcPos) return;

    const w = this.TILE_W;
    const h = this.TILE_H;
    const cont = this.scene.add.container(srcPos.x, srcPos.y);
    const body = this.scene.add.rectangle(0, 0, w, h, 0xffffff);
    body.setStrokeStyle(1, 0xd1d5db);
    const stripe = this.scene.add.rectangle(0, -h / 2 + 5, w - 6, 8, 0xf3f4f6);
    cont.add([body, stripe]);
    if (tile && !tile.isFakeOkey) {
      const txt = this.scene.add.text(0, -4, String(tile.value), {
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#0f172a',
        fontFamily: 'Segoe UI, system-ui, sans-serif',
      }).setOrigin(0.5);
      cont.add(txt);
    }
    cont.setDepth(500);
    cont.setScale(this.rackScale);

    this.scene.tweens.add({
      targets: cont,
      x: card.x,
      y: card.y,
      scale: this.rackScale * 0.5,
      alpha: 0,
      duration: 380,
      ease: 'Quadratic.Out',
      onComplete: () => cont.destroy(),
    });
  }

  /**
   * Timer border progress cizip oyuncu kartina overlay eder.
   * TurnManager'a callback olarak verilir.
   */
  drawTimerBorder(
    graphics: Phaser.GameObjects.Graphics,
    width: number,
    height: number,
    percentage: number,
    color: number,
  ) {
    graphics.clear();
    if (percentage <= 0) return;
    percentage = Math.min(1, percentage);
    const THICKNESS = 4;
    const RADIUS = 16;
    graphics.lineStyle(THICKNESS + 4, color, 0.4);
    this.drawRoundedPath(graphics, width, height, RADIUS, percentage);
    graphics.lineStyle(THICKNESS, color, 1.0);
    this.drawRoundedPath(graphics, width, height, RADIUS, percentage);
  }

  destroy() {
    if (this.activePulseTween) this.activePulseTween.stop();
    if (this.activeGlow) this.activeGlow.destroy();
    this.containers.forEach(c => c.destroy());
    this.containers = [];
    this.timerBars = [null, null, null, null];
  }

  // ── Private helpers ──────────────────────────────────────────────────────────

  private createHorizontalPlayerCard(
    x: number,
    y: number,
    name: string,
    _isTurn: boolean,
    playerIndex: number,
    chips: number,
  ): Phaser.GameObjects.Container {
    const container = this.scene.add.container(x, y);
    container.setDepth(40);

    const W = 200;
    const H = 58;

    const bgGraphics = this.scene.add.graphics();
    bgGraphics.fillStyle(0x0f172a, 0.95);
    bgGraphics.fillRoundedRect(-W / 2, -H / 2, W, H, 16);
    bgGraphics.lineStyle(1, 0x3b82f6);
    bgGraphics.strokeRoundedRect(-W / 2, -H / 2, W, H, 16);

    const timerBorder = this.scene.add.graphics();
    timerBorder.x = -W / 2;
    timerBorder.y = -H / 2;

    const avatarX = -W / 2 + 35;
    const avatar = this.scene.add.circle(avatarX, 0, 22, 0x1e293b);
    avatar.setStrokeStyle(2, 0x94a3b8);

    const initials = name.substring(0, 1).toUpperCase();
    const avatarTxt = this.scene.add.text(avatarX, 0, initials, {
      fontSize: '18px',
      color: '#f8fafc',
      fontFamily: "Outfit, 'Segoe UI', sans-serif",
      fontStyle: 'bold',
    }).setOrigin(0.5);

    const nameTxt = this.scene.add.text(avatarX + 35, -8, name, {
      fontSize: '14px',
      color: '#e2e8f0',
      fontFamily: "Outfit, 'Segoe UI', sans-serif",
      fontStyle: 'bold',
    }).setOrigin(0, 0.5);

    let chipsX = avatarX + 35;
    if (playerIndex === 2) chipsX = avatarX + 40;

    const chipsTxt = this.scene.add.text(chipsX, 12, `${chips} ${this.getCurrencySymbol()}`, {
      fontSize: '12px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(0, 0.5);

    container.add([bgGraphics, timerBorder, avatar, avatarTxt, nameTxt, chipsTxt]);
    this.timerBars[playerIndex] = timerBorder as any;
    return container;
  }

  private createSidePlayerCard(
    x: number,
    y: number,
    name: string,
    side: 'left' | 'right',
    playerIndex: number,
    chips: number,
  ): Phaser.GameObjects.Container {
    const container = this.scene.add.container(x, y);
    container.setDepth(40);

    const W = 58;
    const H = 200;

    const bgGraphics = this.scene.add.graphics();
    bgGraphics.fillStyle(0x0f172a, 0.95);
    bgGraphics.fillRoundedRect(-W / 2, -H / 2, W, H, 16);
    bgGraphics.lineStyle(1, 0x3b82f6);
    bgGraphics.strokeRoundedRect(-W / 2, -H / 2, W, H, 16);

    const timerBorder = this.scene.add.graphics();
    timerBorder.x = -W / 2;
    timerBorder.y = -H / 2;

    const avatarY = -H / 2 + 35;
    const avatar = this.scene.add.circle(0, avatarY, 22, 0x1e293b);
    avatar.setStrokeStyle(2, 0x94a3b8);

    const initials = name.substring(0, 1).toUpperCase();
    const avatarTxt = this.scene.add.text(0, avatarY, initials, {
      fontSize: '18px',
      color: '#f8fafc',
      fontFamily: "Outfit, 'Segoe UI', sans-serif",
      fontStyle: 'bold',
    }).setOrigin(0.5);

    const nameTxt = this.scene.add.text(0, 35, name, {
      fontSize: '16px',
      color: '#e2e8f0',
      fontFamily: "Outfit, 'Segoe UI', sans-serif",
      fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    nameTxt.setAngle(side === 'left' ? -90 : 90);
    if (side === 'left') nameTxt.setPosition(-8, avatarY + 100);
    else nameTxt.setPosition(8, avatarY + 50);

    let cx = 0;
    let cy = H / 2 - 20;
    if (side === 'left') {
      cx = 25 - 10;
      cy = avatarY + 100 - 15;
    } else {
      cx = -25 + 10;
      cy = avatarY + 50 + 15;
    }

    const chipsTxt = this.scene.add.text(cx, cy, `${chips} ${this.getCurrencySymbol()}`, {
      fontSize: '12px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(0.5);
    chipsTxt.setAngle(side === 'left' ? -90 : 90);

    container.add([bgGraphics, timerBorder, avatar, avatarTxt, nameTxt, chipsTxt]);
    this.timerBars[playerIndex] = timerBorder as any;
    return container;
  }

  private drawRoundedPath(
    graphics: Phaser.GameObjects.Graphics,
    width: number,
    height: number,
    radius: number,
    percentage: number,
  ) {
    const path = new Phaser.Curves.Path(width / 2, 0);
    path.lineTo(width - radius, 0);
    path.add(new Phaser.Curves.Ellipse(width - radius, radius, radius, radius, 270, 360));
    path.lineTo(width, height - radius);
    path.add(new Phaser.Curves.Ellipse(width - radius, height - radius, radius, radius, 0, 90));
    path.lineTo(radius, height);
    path.add(new Phaser.Curves.Ellipse(radius, height - radius, radius, radius, 90, 180));
    path.lineTo(0, radius);
    path.add(new Phaser.Curves.Ellipse(radius, radius, radius, radius, 180, 270));
    path.lineTo(width / 2, 0);

    const points = path.getSpacedPoints(400);
    const count = Math.ceil(points.length * percentage);
    if (count > 0) {
      graphics.beginPath();
      graphics.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < count; i++) {
        graphics.lineTo(points[i].x, points[i].y);
      }
      graphics.strokePath();
    }
  }
}
