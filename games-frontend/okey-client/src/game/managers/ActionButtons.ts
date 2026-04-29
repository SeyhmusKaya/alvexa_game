/**
 * ActionButtons
 * Seri Diz, Seri Aç, Çift Diz, Çift Aç butonlarını olusturur ve yonetir.
 */
export class ActionButtons {
  private scene: Phaser.Scene;

  private sideControlsContainer: Phaser.GameObjects.Container | null = null;

  // Callbacks
  private onSeriDiz: () => void;
  private onCiftDiz: () => void;
  private onSeriAc: () => void;
  private onCiftAc: () => void;
  private isAssistedMode: () => boolean;
  private showToast: (msg: string, type: 'info' | 'error') => void;

  constructor(config: {
    scene: Phaser.Scene;
    onSeriDiz: () => void;
    onCiftDiz: () => void;
    onSeriAc: () => void;
    onCiftAc: () => void;
    isAssistedMode: () => boolean;
    showToast: (msg: string, type: 'info' | 'error') => void;
  }) {
    this.scene = config.scene;
    this.onSeriDiz = config.onSeriDiz;
    this.onCiftDiz = config.onCiftDiz;
    this.onSeriAc = config.onSeriAc;
    this.onCiftAc = config.onCiftAc;
    this.isAssistedMode = config.isAssistedMode;
    this.showToast = config.showToast;
  }

  /**
   * Butonlari olusturur / yeniden olusturur.
   * handleResize() icerisinde cagir.
   */
  draw(sceneW: number, uiScale: number, rackY: number, rackScale: number) {
    if (this.sideControlsContainer) this.sideControlsContainer.destroy();
    this.sideControlsContainer = this.scene.add.container(0, 0);
    this.sideControlsContainer.setDepth(999);

    const RACK_WIDTH = 700;
    const TILE_H = 63;

    const scale = uiScale;

    const rackHalfW = (RACK_WIDTH * rackScale) / 2;
    const rackRightEdge = sceneW / 2 + rackHalfW;
    const rackLeftEdge = sceneW / 2 - rackHalfW;

    const marginX = 8 * scale;
    const gapY = 8 * scale;

    const rackVisualY = rackY;

    const baseSize = 80 * scale;
    const btnW = baseSize * 1.2;

    const rackVisualHeight = TILE_H * rackScale + 40 * uiScale;
    let btnH = baseSize * 1.1;
    if (sceneW <= 1024) {
      btnH = (rackVisualHeight / 2) * 1.45;
    }

    const stackH = btnH * 2 + gapY;
    const topY = rackVisualY - stackH / 2 + btnH / 2;
    const bottomY = topY + btnH + gapY;

    const safeMargin = btnW / 2 + 5;

    let leftX = rackLeftEdge - marginX - btnW / 2;
    if (leftX < safeMargin) leftX = safeMargin;

    const btnSeriDiz = this.createButton(leftX, topY, { label: 'SERİ DİZ', mode: 'seri-diz', tiles: ['1', '2', '3'] }, btnW, btnH);
    const btnSeriAc = this.createButton(leftX, bottomY, { label: 'SERİ AÇ', mode: 'seri-ac', tiles: ['1', '2', '3'] }, btnW, btnH);

    let rightX = rackRightEdge + marginX + btnW / 2;
    if (rightX > sceneW - safeMargin) rightX = sceneW - safeMargin;

    const btnCiftDiz = this.createButton(rightX, topY, { label: 'ÇİFT DİZ', mode: 'cift-diz', tiles: ['4', '4'] }, btnW, btnH);
    const btnCiftAc = this.createButton(rightX, bottomY, { label: 'ÇİFT AÇ', mode: 'cift-ac', tiles: ['4', '4'] }, btnW, btnH);

    this.sideControlsContainer.add([btnCiftAc, btnCiftDiz, btnSeriAc, btnSeriDiz]);
  }

  destroy() {
    this.sideControlsContainer?.destroy();
    this.sideControlsContainer = null;
  }

  // ---- Private ----

  private createButton(
    x: number,
    y: number,
    cfg: { label: string; mode: 'seri-diz' | 'cift-diz' | 'seri-ac' | 'cift-ac'; tiles: string[] },
    w: number,
    h: number,
  ): Phaser.GameObjects.Container {
    const container = this.scene.add.container(x, y);
    container.setDepth(35);

    const outer = this.scene.add.rectangle(0, 0, w, h, 0x020617, 0.95);
    outer.setStrokeStyle(2, 0x0ea5e9);

    const barH = h * 0.25;
    const barY = -h / 2 + barH / 2;
    const bar = this.scene.add.rectangle(0, barY, w - 4, barH, 0x1d4ed8);
    bar.setStrokeStyle(0);

    const label = this.scene.add.text(0, barY, cfg.label, {
      fontSize: w * 0.18 + 'px',
      color: '#e5f2ff',
      fontFamily: 'Segoe UI, system-ui, sans-serif',
      fontStyle: 'bold',
    });
    label.setOrigin(0.5);

    const tileGroup = this.scene.add.container(0, h * 0.1);
    const miniScale = w / 90;

    if (cfg.mode === 'seri-diz' || cfg.mode === 'seri-ac') {
      const values = cfg.tiles.length === 3 ? cfg.tiles : ['1', '2', '3'];
      const placements = [
        { value: values[0], x: -18, y: 5, angle: -14 },
        { value: values[1], x: 0, y: 0, angle: 0 },
        { value: values[2], x: 18, y: 5, angle: 14 },
      ];
      placements.forEach((p) => {
        const mini = this.createMiniTile(p.x * miniScale, p.y * miniScale, p.value, p.angle);
        mini.setScale(miniScale);
        tileGroup.add(mini);
      });
    } else {
      const v = cfg.tiles[0] ?? '4';
      const placements = [
        { value: v, x: -9, y: 5, angle: -10 },
        { value: v, x: 9, y: 5, angle: 10 },
      ];
      placements.forEach((p) => {
        const mini = this.createMiniTile(p.x * miniScale, p.y * miniScale, p.value, p.angle);
        mini.setScale(miniScale);
        tileGroup.add(mini);
      });
    }

    container.add([outer, bar, label, tileGroup]);

    outer.setInteractive({ useHandCursor: true });
    outer.on('pointerdown', () => this.handleClick(cfg.mode));

    return container;
  }

  private handleClick(mode: 'seri-diz' | 'cift-diz' | 'seri-ac' | 'cift-ac') {
    if (!this.isAssistedMode()) {
      if (mode === 'seri-diz' || mode === 'cift-diz') {
        this.showToast('Bu masa YARDIMSIZ modundadır. Otomatik dizme yapılamaz.', 'error');
        return;
      }
    }

    if (mode === 'seri-diz') this.onSeriDiz();
    else if (mode === 'cift-diz') this.onCiftDiz();
    else if (mode === 'seri-ac') this.onSeriAc();
    else if (mode === 'cift-ac') this.onCiftAc();
  }

  private createMiniTile(x: number, y: number, value: string, angle = 0): Phaser.GameObjects.Container {
    const cont = this.scene.add.container(x, y);
    const w = 20;
    const h = 26;

    const body = this.scene.add.rectangle(0, 0, w, h, 0xffffff);
    body.setStrokeStyle(2, 0xd1d5db);

    const stripe = this.scene.add.rectangle(0, -h / 2 + 6, w - 6, 8, 0xf3f4f6);
    stripe.setStrokeStyle(0);

    const text = this.scene.add.text(0, -4, value, {
      fontSize: 14,
      fontStyle: 'bold',
      color: '#b91c1c',
      fontFamily: 'Segoe UI, system-ui, sans-serif',
    });
    text.setOrigin(0.5);

    cont.add([body, stripe, text]);
    cont.angle = angle;
    return cont;
  }
}
