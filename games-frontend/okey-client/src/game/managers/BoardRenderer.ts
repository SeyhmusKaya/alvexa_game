import type { OkeyTile, OkeyColor } from '../okeyLogic';

interface PlacedSet { playerIndex: number; tiles: OkeyTile[]; board: number; row: number; startCol: number }
interface PlacedPair { playerIndex: number; tiles: [OkeyTile, OkeyTile]; board: number; row: number }
interface ModeLabelObj { bg: Phaser.GameObjects.Rectangle; text: Phaser.GameObjects.Text; type: string }

/**
 * BoardRenderer — merkez tahta (grid, gosterge, deste, mod kolonu) yönetimi.
 * Okey101Scene'den ayrilmis saf UI manager.
 */
export class BoardRenderer {
  private readonly scene: Phaser.Scene;
  private readonly colorToHex: (color: string) => number;
  private readonly onProcessAll: () => void;
  private readonly onUndo: () => void;
  private readonly onPlayTasIsle: () => void;
  private readonly onSpawnDeckDrag: (x: number, y: number) => void;

  // Board constants — Okey101Scene ile eslesmeli
  private readonly MAIN_COLS = 13;
  private readonly MAIN_ROWS = 13;
  private readonly DOUBLE_COLS = 2;
  private readonly DOUBLE_ROWS = 13;
  private readonly CELL_W = 73;
  private readonly CELL_H = 95;
  private readonly TILE_W = 45;
  private readonly TILE_H = 63;

  // Public state (scene tarafindan erisilen)
  public boardContainer!: Phaser.GameObjects.Container;
  public deckContainer: Phaser.GameObjects.Container | null = null;
  public indicatorContainer: Phaser.GameObjects.Container | null = null;
  public deckCountText: Phaser.GameObjects.Text | null = null;
  public mainBoardCenters: { cx: number; cy: number }[] = [];
  public doubleBoardCenters: { cx: number; cy: number }[] = [];
  public placedSets: PlacedSet[] = [];
  public placedPairs: PlacedPair[] = [];
  public nextSeriesBoardRow = { board: 0, row: 0 };
  public nextPairBoardSlot = { board: 0, row: 0 };
  public modeLabelObjects: ModeLabelObj[] = [];
  public roundIndicatorText: Phaser.GameObjects.Text | null = null;

  // Private state
  private jokerColor: OkeyColor | '' = '';
  private jokerValue = 0;
  private rackScale = 1.0;
  private currentRoomSettings: any = null;
  private currentIndicator: OkeyTile | null = null;
  private _deckBody: Phaser.GameObjects.Rectangle | null = null;
  private _deckPulseTween: Phaser.Tweens.Tween | null = null;

  constructor(config: {
    scene: Phaser.Scene;
    colorToHex: (color: string) => number;
    onProcessAll: () => void;
    onUndo: () => void;
    onPlayTasIsle: () => void;
    onSpawnDeckDrag: (x: number, y: number) => void;
  }) {
    this.scene = config.scene;
    this.colorToHex = config.colorToHex;
    this.onProcessAll = config.onProcessAll;
    this.onUndo = config.onUndo;
    this.onPlayTasIsle = config.onPlayTasIsle;
    this.onSpawnDeckDrag = config.onSpawnDeckDrag;
  }

  setJokerInfo(jokerColor: OkeyColor | '', jokerValue: number) {
    this.jokerColor = jokerColor;
    this.jokerValue = jokerValue;
  }

  setRoomSettings(settings: any) {
    this.currentRoomSettings = settings;
  }

  /**
   * Tahta alanini sifirdan cizip boardContainer'i olusturur.
   */
  draw(
    _centerX: number,
    _centerY: number,
    uiScale: number,
    rackScale: number,
    rackY: number,
    roomSettings: any,
    currentDeckCount: number,
  ) {
    this.rackScale = rackScale;
    this.currentRoomSettings = roomSettings;

    if (this.boardContainer) this.boardContainer.destroy();
    this.boardContainer = this.scene.add.container(0, 0);

    const mainW = this.MAIN_COLS * this.CELL_W;
    const mainH = this.MAIN_ROWS * this.CELL_H;
    const doubleW = this.DOUBLE_COLS * this.CELL_W;
    const gapMainToMode = 20;
    const gapModeToDouble = 20;
    const modeWidth = 252;

    const totalLogicalWidth = 2 * mainW + gapMainToMode + modeWidth + gapModeToDouble + 3 * doubleW;
    const totalLogicalHeight = mainH + 120;

    const sceneW = this.scene.scale.width;
    const sceneH = this.scene.scale.height;

    let sideReservedSpace = 340 * uiScale;
    const isMobile = sceneW < 768 || sceneH < 600;
    const isTablet = !isMobile && sceneW <= 1024;

    if (isTablet || isMobile) sideReservedSpace = 160 * uiScale;

    const availableW = sceneW - 2 * sideReservedSpace;

    const topCardCenterY = sceneH * 0.03 + 10 * uiScale;
    const cardHalfH = 45 * uiScale;
    const topLimit = topCardCenterY + cardHalfH;

    const rackVisualHeight = this.TILE_H * rackScale + 10;
    const visualRackTopY = rackY - rackVisualHeight;
    const bottomGap = sceneH * 0.01;
    const bottomLimit = visualRackTopY - bottomGap - 2 * cardHalfH;

    const availableH = Math.max(200, bottomLimit - topLimit);

    const scaleX = (availableW * 0.98) / totalLogicalWidth;
    const scaleY = availableH / totalLogicalHeight;
    let finalScale = Math.min(scaleX, scaleY);

    if (isTablet) {
      finalScale = finalScale * 1.10;
      if (finalScale > 1.6) finalScale = 1.6;
    } else if (isMobile) {
      finalScale = finalScale * 1.1;
    }
    if (finalScale > 2.0) finalScale = 2.0;
    if (sceneH < 500) finalScale = Math.min(finalScale, 0.45);

    this.boardContainer.setScale(finalScale);
    this.boardContainer.x = sceneW / 2;
    this.boardContainer.y = topLimit + availableH / 2;

    const startX = -totalLogicalWidth / 2;
    const boardsY = 0;
    const leftBoardX = startX + mainW / 2;
    const rightBoardX = leftBoardX + mainW;

    this.mainBoardCenters = [
      { cx: leftBoardX, cy: boardsY },
      { cx: rightBoardX, cy: boardsY },
    ];

    this.drawGridRect(leftBoardX, boardsY, this.MAIN_COLS, this.MAIN_ROWS);
    this.drawGridRect(rightBoardX, boardsY, this.MAIN_COLS, this.MAIN_ROWS);

    const midX = (leftBoardX + rightBoardX) / 2;
    const midLine = this.scene.add.graphics({ lineStyle: { color: 0x4e83cd, width: 2 } });
    midLine.lineBetween(midX, boardsY - mainH / 2, midX, boardsY + mainH / 2);
    this.boardContainer.add(midLine);

    const rightBoardsRightEdge = rightBoardX + mainW / 2;
    const controlLeft = rightBoardsRightEdge + gapMainToMode;
    const controlX = controlLeft + modeWidth / 2;

    this.drawModeColumn(controlX, boardsY, mainH, currentDeckCount);

    const controlsRightEdge = controlX + modeWidth / 2;
    const firstDoubleCenterX = controlsRightEdge + gapModeToDouble + doubleW / 2;
    const doubleY = boardsY;
    const doubleH = this.DOUBLE_ROWS * this.CELL_H;

    this.doubleBoardCenters = [];
    const doubleCenters: number[] = [];

    for (let i = 0; i < 3; i++) {
      const cx = firstDoubleCenterX + i * doubleW;
      doubleCenters.push(cx);
      this.doubleBoardCenters.push({ cx, cy: doubleY });
      this.drawGridRect(cx, doubleY, this.DOUBLE_COLS, this.DOUBLE_ROWS);
    }

    const sepGraphics = this.scene.add.graphics({ lineStyle: { color: 0x4e83cd, width: 2 } });
    this.boardContainer.add(sepGraphics);
    for (let i = 0; i < doubleCenters.length - 1; i++) {
      const leftC = doubleCenters[i];
      const rightC = doubleCenters[i + 1];
      const sepX = (leftC + rightC) / 2;
      sepGraphics.lineBetween(sepX, doubleY - doubleH / 2, sepX, doubleY + doubleH / 2);
    }
  }

  getMainCellPos(boardIndex: number, row: number, col: number, asLocal = false) {
    const center = this.mainBoardCenters[boardIndex];
    if (!center) return { x: 0, y: 0 };
    const width = this.MAIN_COLS * this.CELL_W;
    const height = this.MAIN_ROWS * this.CELL_H;
    const x0 = center.cx - width / 2 + this.CELL_W / 2;
    const y0 = center.cy - height / 2 + this.CELL_H / 2;
    const lx = x0 + col * this.CELL_W;
    const ly = y0 + row * this.CELL_H;
    if (this.boardContainer && !asLocal) {
      const temp = new Phaser.Math.Vector2(lx, ly);
      this.boardContainer.getWorldTransformMatrix().transformPoint(lx, ly, temp);
      return { x: temp.x, y: temp.y };
    }
    return { x: lx, y: ly };
  }

  getDoubleCellPos(boardIndex: number, row: number, col: number, asLocal = false) {
    const center = this.doubleBoardCenters[boardIndex];
    if (!center) return { x: 0, y: 0 };
    const width = this.DOUBLE_COLS * this.CELL_W;
    const height = this.DOUBLE_ROWS * this.CELL_H;
    const x0 = center.cx - width / 2 + this.CELL_W / 2;
    const y0 = center.cy - height / 2 + this.CELL_H / 2;
    const lx = x0 + col * this.CELL_W;
    const ly = y0 + row * this.CELL_H;
    if (this.boardContainer && !asLocal) {
      const temp = new Phaser.Math.Vector2(lx, ly);
      this.boardContainer.getWorldTransformMatrix().transformPoint(lx, ly, temp);
      return { x: temp.x, y: temp.y };
    }
    return { x: lx, y: ly };
  }

  calculateSetPlacement(set: OkeyTile[]): { startCol: number; type: 'run' | 'group' } {
    const maxCols = this.MAIN_COLS;
    const getVal = (t: OkeyTile) => t.isFakeOkey ? (this.jokerValue || 1) : t.value;
    const isRealJoker = (t: OkeyTile) =>
      !!this.jokerColor && t.color === this.jokerColor && t.value === this.jokerValue && !t.isFakeOkey;

    const vals = set.map(getVal);
    const allSame = vals.every(v => v === vals[0]);

    if (allSame) {
      let startCol = (vals[0] || 1) - 1;
      if (startCol + set.length > maxCols) startCol = maxCols - set.length;
      if (startCol < 0) startCol = 0;
      return { startCol, type: 'group' };
    }

    let anchorIdx = -1;
    let anchorVal = -1;
    for (let i = 0; i < set.length; i++) {
      const t = set[i];
      if (!t.isFakeOkey && !isRealJoker(t)) { anchorIdx = i; anchorVal = t.value; break; }
    }
    if (anchorIdx === -1) {
      const sc = Math.max(0, Math.floor((maxCols - set.length) / 2));
      return { startCol: sc, type: 'run' };
    }
    let startCol = anchorVal - anchorIdx - 1;
    if (startCol < 0) startCol = 0;
    if (startCol + set.length > maxCols) startCol = maxCols - set.length;
    return { startCol, type: 'run' };
  }

  createBoardTile(tile: OkeyTile, x: number, y: number): Phaser.GameObjects.Container {
    const cont = this.scene.add.container(x, y);
    cont.setDepth(100);

    const w = this.CELL_W * 0.92;
    const h = this.CELL_H * 0.92;

    const body = this.scene.add.rectangle(0, 0, w, h, 0xffffff);
    body.setStrokeStyle(1, 0xd1d5db);
    const stripeH = h * 0.15;
    const stripe = this.scene.add.rectangle(0, -h / 2 + stripeH / 2 + 2, w - 4, stripeH, 0xf3f4f6);
    stripe.setStrokeStyle(0);
    cont.add([body, stripe]);

    const isRealJoker = !tile.isFakeOkey && tile.color === this.jokerColor && tile.value === this.jokerValue;
    const isFake = tile.isFakeOkey;

    if (isRealJoker || (tile.color === 'joker' && !isFake)) {
      // blank
    } else if (isFake) {
      const fakeSize = Math.floor(h * 0.4);
      const fakeText = this.scene.add.text(0, -2, ':)', {
        fontSize: `${fakeSize}px`, fontStyle: 'bold',
        color: '#f97316', fontFamily: 'Segoe UI, system-ui, sans-serif',
      }).setOrigin(0.5);
      cont.add(fakeText);
    } else {
      const colorHex = this.colorToHex(tile.color);
      const pipRadius = h * 0.08;
      const fontSizePx = Math.floor(h * 0.58);
      const pip = this.scene.add.circle(0, h / 2 - pipRadius - 4, pipRadius, colorHex);
      const valueText = this.scene.add.text(0, -2, tile.value.toString(), {
        fontSize: `${fontSizePx}px`, fontStyle: 'bold',
        color: Phaser.Display.Color.IntegerToColor(colorHex).rgba,
        fontFamily: 'Segoe UI, system-ui, sans-serif',
      }).setOrigin(0.5);
      cont.add([pip, valueText]);
    }
    return cont;
  }

  rerenderPlacedBoardItems() {
    if (!this.boardContainer) return;
    for (const entry of this.placedSets) {
      entry.tiles.forEach((tile, i) => {
        const col = entry.startCol + i;
        if (col >= 0 && col < this.MAIN_COLS) {
          const pos = this.getMainCellPos(entry.board, entry.row, col, true);
          const tileCont = this.createBoardTile(tile, pos.x, pos.y);
          this.boardContainer.add(tileCont);
        }
      });
    }
    for (const entry of this.placedPairs) {
      const [t1, t2] = entry.tiles;
      const pos1 = this.getDoubleCellPos(entry.board, entry.row, 0, true);
      const pos2 = this.getDoubleCellPos(entry.board, entry.row, 1, true);
      this.boardContainer.add([this.createBoardTile(t1, pos1.x, pos1.y), this.createBoardTile(t2, pos2.x, pos2.y)]);
    }
  }

  clearBoardTiles() {
    this.nextSeriesBoardRow = { board: 0, row: 0 };
    this.nextPairBoardSlot = { board: 0, row: 0 };
    this.placedSets = [];
    this.placedPairs = [];

    const toRemove: Phaser.GameObjects.GameObject[] = [];
    this.scene.children.each((child: Phaser.GameObjects.GameObject) => {
      if (child === this.deckContainer || child === this.indicatorContainer) return;
      if ('depth' in child && (child as any).depth === 100) toRemove.push(child);
    });
    toRemove.forEach(c => { if (c && 'destroy' in c) (c as any).destroy(); });
  }

  refreshIndicatorTile(indicator: OkeyTile | null) {
    this.currentIndicator = indicator;
    if (!this.indicatorContainer) return;
    this.indicatorContainer.removeAll(true);

    if (!indicator) {
      const placeholder = this.scene.add.rectangle(0, 0, this.TILE_W, this.TILE_H, 0xffffff);
      placeholder.setStrokeStyle(2, 0xd1d5db);
      this.indicatorContainer.add(placeholder);
      return;
    }

    const W = this.TILE_W;
    const H = this.TILE_H;
    const tileCont = this.scene.add.container(0, 0);
    const body = this.scene.add.rectangle(0, 0, W, H, 0xffffff);
    body.setStrokeStyle(2, 0xd1d5db);
    const stripe = this.scene.add.rectangle(0, -H / 2 + 8, W - 8, 10, 0xf3f4f6);
    stripe.setStrokeStyle(0);
    const children: Phaser.GameObjects.GameObject[] = [body, stripe];

    if (indicator.color === 'joker') {
      const jokerLabel = this.scene.add.text(0, 0, 'J', {
        fontSize: '36px', color: '#ef4444', fontStyle: 'bold', fontFamily: 'Segoe UI',
      }).setOrigin(0.5);
      children.push(jokerLabel);
    } else {
      const colorHex = this.colorToHex(indicator.color);
      const pip = this.scene.add.circle(0, H / 2 - 10, 4, colorHex);
      const valText = this.scene.add.text(0, -6, indicator.value.toString(), {
        fontSize: '30px', fontStyle: 'bold',
        color: Phaser.Display.Color.IntegerToColor(colorHex).rgba,
        fontFamily: 'Segoe UI',
      }).setOrigin(0.5);
      children.push(pip, valText);
    }
    tileCont.add(children);
    this.indicatorContainer.add(tileCont);
  }

  /** Deck'in pulse animasyonunu guncelle — tur sahipligine gore. */
  updateDeckPulse(isMyTurn: boolean, hasDrawn: boolean) {
    if (!this._deckBody) return;
    const shouldPulse = isMyTurn && !hasDrawn;
    if (this._deckPulseTween) { this._deckPulseTween.stop(); this._deckPulseTween = undefined as any; }
    if (shouldPulse) {
      this._deckBody.setStrokeStyle(3, 0xfbbf24);
      this._deckPulseTween = this.scene.tweens.add({
        targets: this._deckBody,
        alpha: { from: 1, to: 0.55 },
        duration: 650,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    } else {
      this._deckBody.setAlpha(1);
      this._deckBody.setStrokeStyle(2, 0xd1d5db);
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────────────

  private drawGridRect(cx: number, cy: number, cols: number, rows: number) {
    const width = cols * this.CELL_W;
    const height = rows * this.CELL_H;
    const GRID_BG = 0x05294a;
    const GRID_BORDER = 0x1f4b74;
    const GRID_LINE = 0x234f78;
    const RADIUS = 10;

    const panelG = this.scene.add.graphics();
    panelG.fillStyle(GRID_BG, 1);
    panelG.lineStyle(2, GRID_BORDER, 1);
    panelG.fillRoundedRect(cx - width / 2, cy - height / 2, width, height, RADIUS);
    panelG.strokeRoundedRect(cx - width / 2, cy - height / 2, width, height, RADIUS);
    this.boardContainer.add(panelG);

    const boardScale = this.boardContainer.scale || 1.0;
    const lineW = 1.5 / boardScale;
    const g = this.scene.add.graphics({ lineStyle: { color: GRID_LINE, width: lineW, alpha: 0.4 } });
    for (let i = 1; i < cols; i++) {
      const x = cx - width / 2 + i * this.CELL_W;
      g.lineBetween(x, cy - height / 2, x, cy + height / 2);
    }
    for (let j = 1; j < rows; j++) {
      const y = cy - height / 2 + j * this.CELL_H;
      g.lineBetween(cx - width / 2, y, cx + width / 2, y);
    }
    this.boardContainer.add(g);

    const bg = this.scene.add.rectangle(cx, cy, width, height, 0x000000, 0);
    this.boardContainer.add(bg);
    return bg;
  }

  private drawModeColumn(controlX: number, boardsY: number, mainH: number, currentDeckCount: number) {
    const CARD_W = 252;
    const CARD_H = 80;

    const boardScale = this.boardContainer.scaleX;
    const boardX = this.boardContainer.x;
    const boardY = this.boardContainer.y;
    const globalControlX = boardX + controlX * boardScale;

    this.indicatorContainer?.destroy();
    this.deckContainer?.destroy();

    const isMobileOrTablet = this.scene.scale.width < 1024;
    const gap = isMobileOrTablet
      ? this.scene.scale.height * 0.02 * 1.5
      : this.scene.scale.height * 0.02;

    const gridTopY = boardsY - mainH / 2;
    const gridBottomY = boardsY + mainH / 2;

    const isCoop = this.currentRoomSettings?.gameMode === 'Co-op';
    const isAssisted = this.currentRoomSettings?.isAssisted ?? true;
    const isFolded = this.currentRoomSettings?.isFolded ?? true;

    const cardConfigs = [
      { label: isCoop ? 'Eşli' : 'Tek', bg: isCoop ? 0x7e22ce : 0x05294a, textColor: '#f9fafb' },
      { label: isAssisted ? 'Yardımlı' : 'Yardımsız', bg: isAssisted ? 0x16a34a : 0x475569, textColor: '#f9fafb' },
      { label: isFolded ? 'Katlamalı' : 'Katlamasız', bg: isFolded ? 0xb91c1c : 0x05294a, textColor: '#f9fafb' },
      { label: '1/1 El', bg: 0x05294a, textColor: '#f9fafb' },
    ];

    this.modeLabelObjects = [];
    const labelH = isMobileOrTablet ? CARD_H * 1.5 : CARD_H;
    const labelFontSize = isMobileOrTablet ? '44px' : '38px';
    let currentTopY = gridTopY + labelH / 2;

    cardConfigs.forEach((cfg, idx) => {
      const rect = this.scene.add.rectangle(controlX, currentTopY, CARD_W, labelH, cfg.bg);
      rect.setStrokeStyle(1.5, 0x111827);
      const label = this.scene.add.text(controlX, currentTopY, cfg.label, {
        fontSize: labelFontSize, color: cfg.textColor,
        fontFamily: 'Segoe UI, system-ui, sans-serif', fontStyle: 'bold',
      }).setOrigin(0.5);
      this.boardContainer.add([rect, label]);
      if (idx === 3) this.roundIndicatorText = label;
      else this.modeLabelObjects.push({ bg: rect, text: label, type: ['mode', 'assisted', 'folded'][idx] });
      currentTopY += labelH + gap;
    });

    const labelsBottomY = currentTopY - gap - labelH / 2;
    let buttonsTopY = labelsBottomY;

    if (!isMobileOrTablet) {
      let currentBottomY = gridBottomY - CARD_H / 2;
      const createBoardBtn = (y: number, lbl: string, clr: number, cb: () => void) => {
        const rect = this.scene.add.rectangle(controlX, y, CARD_W, CARD_H, clr);
        rect.setStrokeStyle(1.5, 0x111827);
        const txt = this.scene.add.text(controlX, y, lbl, {
          fontSize: '34px', color: '#ffffff',
          fontFamily: 'Segoe UI, system-ui, sans-serif', fontStyle: 'bold',
        }).setOrigin(0.5);
        rect.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
          this.scene.tweens.add({ targets: [rect, txt], scaleX: 0.95, scaleY: 0.95, duration: 50, yoyo: true });
          cb();
        });
        this.boardContainer.add([rect, txt]);
      };

      createBoardBtn(currentBottomY, 'TAŞLARI İŞLE', 0x0f766e, () => { this.onPlayTasIsle(); this.onProcessAll(); });
      currentBottomY -= CARD_H + gap;
      createBoardBtn(currentBottomY, 'GERİ AL', 0x64748b, () => { this.onUndo(); });
      buttonsTopY = currentBottomY - CARD_H / 2;
    } else {
      buttonsTopY = gridBottomY;
    }

    const deckGap = isMobileOrTablet ? gap * 2.5 * boardScale : 5;
    const globalGridBottomY = boardY + gridBottomY * boardScale;
    const visualDeckH = this.TILE_H * this.rackScale;

    let globalIndicatorY = 0;
    let globalDeckY = 0;

    if (isMobileOrTablet) {
      const textOffset = 40 * this.rackScale;
      globalDeckY = globalGridBottomY - visualDeckH / 2 - textOffset;
      globalIndicatorY = globalDeckY - visualDeckH - deckGap;
    } else {
      const availSpace = buttonsTopY - labelsBottomY;
      const midCenterY_local = labelsBottomY + availSpace / 2;
      const globalMidY = boardY + midCenterY_local * boardScale;
      globalIndicatorY = globalMidY - visualDeckH / 2 - deckGap / 2;
      globalDeckY = globalMidY + visualDeckH / 2 + deckGap / 2;
      if (this.scene.scale.width >= 1024) {
        globalIndicatorY -= this.scene.scale.height * 0.03;
        globalDeckY -= this.scene.scale.height * 0.03;
      }
    }

    this.indicatorContainer = this.scene.add.container(globalControlX, globalIndicatorY);
    this.indicatorContainer.setScale(this.rackScale);
    this.indicatorContainer.setDepth(100);
    this.refreshIndicatorTile(this.currentIndicator);

    this.deckContainer = this.scene.add.container(globalControlX, globalDeckY);
    this.deckContainer.setScale(this.rackScale);
    this.deckContainer.setDepth(100);

    const deckBody = this.scene.add.rectangle(0, 0, this.TILE_W, this.TILE_H, 0xffffff);
    deckBody.setStrokeStyle(2, 0xd1d5db);
    const deckStripe = this.scene.add.rectangle(0, -this.TILE_H / 2 + 8, this.TILE_W - 8, 10, 0xf3f4f6);
    this.deckCountText = this.scene.add.text(0, this.TILE_H / 2 + 25, String(currentDeckCount), {
      fontSize: '28px', fontStyle: 'bold', color: '#fbbf24',
      fontFamily: 'Segoe UI, system-ui, sans-serif',
    }).setOrigin(0.5);
    this.deckContainer.add([deckBody, deckStripe, this.deckCountText]);
    this._deckBody = deckBody;

    const hitArea = new Phaser.Geom.Rectangle(-this.TILE_W / 2, -this.TILE_H / 2, this.TILE_W, this.TILE_H);
    this.deckContainer.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains);
    this.deckContainer.on('pointerdown', () => {
      this.onSpawnDeckDrag(this.deckContainer!.x, this.deckContainer!.y);
    });

    this.updateDeckPulse(false, false);
  }
}
