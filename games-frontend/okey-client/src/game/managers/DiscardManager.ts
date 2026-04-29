import type { OkeyTile, OkeyColor } from '../okeyLogic';

/**
 * DiscardManager
 * 4 oyuncunun atık yığını (discard pile) görselini yönetir.
 * Pozisyon hesaplaması, taş render, interaktivite (pick discard) ve
 * server event handler'larını kapsar.
 */
export class DiscardManager {
  private scene: Phaser.Scene;

  // Dış bağımlılıklar (scene'den alınır)
  private getVisualIndex: (playerIndex: number) => number;
  private colorToHex: (color: OkeyColor | string) => number;
  private jokerColor: string;
  private jokerValue: number;
  private TILE_W: number;
  private TILE_H: number;

  // State
  discardPositions: { x: number; y: number }[] = [];
  // Her pozisyon icin son N tas gorsel yigin olarak — en alttaki en eski, en ustteki en yeni
  discardStacks: Phaser.GameObjects.Container[][] = [[], [], [], []];
  // Pozisyona gore son cizilen rackScale (stack icinde yeniden kullanilir)
  private lastRackScale = 1;
  private readonly MAX_STACK_VISIBLE = 5;
  private readonly STACK_OFFSET = 2; // her katman icin px offset (x ve y)

  // Callback'ler (Scene'e delege edilir)
  private onPickDiscard: () => void;
  private getMyPlayerIndex: () => number;
  private getCurrentPlayerIndex: () => number;
  private hasDrawnThisTurn: () => boolean;
  private getPickedTileId: () => number | undefined;

  constructor(config: {
    scene: Phaser.Scene;
    getVisualIndex: (pi: number) => number;
    colorToHex: (color: OkeyColor | string) => number;
    jokerColor: string;
    jokerValue: number;
    TILE_W: number;
    TILE_H: number;
    onPickDiscard: () => void;
    onRevertPickDiscard?: () => void;
    getMyPlayerIndex: () => number;
    getCurrentPlayerIndex: () => number;
    hasDrawnThisTurn: () => boolean;
    getPickedTileId: () => number | undefined;
  }) {
    this.scene = config.scene;
    this.getVisualIndex = config.getVisualIndex;
    this.colorToHex = config.colorToHex;
    this.jokerColor = config.jokerColor;
    this.jokerValue = config.jokerValue;
    this.TILE_W = config.TILE_W;
    this.TILE_H = config.TILE_H;
    this.onPickDiscard = config.onPickDiscard;
    this.getMyPlayerIndex = config.getMyPlayerIndex;
    this.getCurrentPlayerIndex = config.getCurrentPlayerIndex;
    this.hasDrawnThisTurn = config.hasDrawnThisTurn;
    this.getPickedTileId = config.getPickedTileId;
  }

  /** Joker degerlerini guncelle (her round basinda cagir) */
  setJokerInfo(jokerColor: string, jokerValue: number) {
    this.jokerColor = jokerColor;
    this.jokerValue = jokerValue;
  }

  /** Benim (visual 0) discard pile pozisyonumu doner */
  getHumanDiscardPos(): { x: number; y: number } | null {
    if (!this.discardPositions.length) return null;
    return this.discardPositions[0] ?? null;
  }

  /**
   * 4 oyuncu icin discard pozisyonlarini hesaplar ve placeholder alanlari cizer.
   * Okey101Scene.create() icerisinde drawPlayerDiscardAreas() yerine cagir.
   */
  draw(rackScale: number, rackY: number, uiScale: number) {
    void uiScale;
    const sceneW = this.scene.scale.width;
    const sceneH = this.scene.scale.height;
    const marginX = sceneW * 0.10;

    const p0_x = sceneW - marginX;
    const p0_y = sceneH - sceneH * 0.18;
    const p1_x = sceneW - marginX;
    const p1_y = sceneH * 0.22;
    const p2_x = marginX;
    const p2_y = sceneH * 0.22;
    const p3_x = marginX;
    let p3_y = sceneH - sceneH * 0.18;

    let p0_y_dynamic = p0_y;
    let p0_x_dynamic = p0_x;
    let p3_x_dynamic = p3_x;
    let p1_y_dynamic = p1_y;
    let p2_y_dynamic = p2_y;

    if (sceneW <= 1024) {
      p3_x_dynamic = sceneW * 0.05;
      p0_x_dynamic = sceneW * 0.95;
      if (sceneW < 768) {
        p3_x_dynamic = sceneW * 0.10;
        p0_x_dynamic = sceneW * 0.90;
      }

      const rackVisualHeight = this.TILE_H * rackScale + 10;
      const visualRackTopY = rackY - rackVisualHeight;
      const h = this.TILE_H * rackScale;
      const gap = sceneH * 0.02;
      const targetY = visualRackTopY - h / 2 - gap;
      p3_y = targetY;
      p0_y_dynamic = targetY;

      const topShift = sceneH * 0.02;
      p1_y_dynamic -= topShift;
      p2_y_dynamic -= topShift;

      const universalLift = sceneH * 0.03;
      p0_y_dynamic -= universalLift;
      p1_y_dynamic -= universalLift;
      p2_y_dynamic -= universalLift;
      p3_y -= universalLift;
    } else {
      const pcYShift = sceneH * 0.05;
      p0_y_dynamic -= pcYShift;
      p3_y -= pcYShift;
      p1_y_dynamic -= pcYShift;
      p2_y_dynamic -= pcYShift;

      const extraBottomLift = sceneH * 0.05;
      p0_y_dynamic -= extraBottomLift;
      p3_y -= extraBottomLift;
    }

    this.discardPositions = [];
    this.discardPositions[0] = { x: p0_x_dynamic, y: p0_y_dynamic };

    let final_p1_x = p1_x;
    let final_p2_x = p2_x;
    if (sceneW <= 1024) {
      final_p1_x = p0_x_dynamic;
      final_p2_x = p3_x_dynamic;
    }

    this.discardPositions[1] = { x: final_p1_x, y: p1_y_dynamic };
    this.discardPositions[2] = { x: final_p2_x, y: p2_y_dynamic };
    this.discardPositions[3] = { x: p3_x_dynamic, y: p3_y };

    // Mevcut yiginlari temizle (discard positions degisti)
    this.discardStacks.forEach((stack) => stack.forEach((c) => c.destroy()));
    this.discardStacks = [[], [], [], []];
    this.lastRackScale = rackScale;

    const createArea = (x: number, y: number) => {
      const w = this.TILE_W;
      const h = this.TILE_H;

      // Rack taşlarıyla birebir aynı render yolu: Container + setScale(rackScale)
      const areaCont = this.scene.add.container(x, y);
      areaCont.setScale(rackScale);

      // Rack taşıyla aynı boyut, aynı border ağırlığı (2px) → görsel boyut algısı eşleşir
      const bg = this.scene.add.rectangle(0, 0, w, h, 0xffffff, 1);
      bg.setStrokeStyle(2, 0xd1d5db);
      areaCont.add(bg);

      // Üzerine hafif mavi tint — atma alanı olduğunu gösterir
      const tint = this.scene.add.rectangle(0, 0, w, h, 0x3b82f6, 0.12);
      areaCont.add(tint);

      // Üst şerit (rack taşı stripe gibi)
      const stripe = this.scene.add.rectangle(0, -h / 2 + 5, w - 6, 8, 0xdbeafe, 1);
      stripe.setStrokeStyle(0);
      areaCont.add(stripe);

      // "AT" etiketi
      const txt = this.scene.add.text(0, 2, 'AT', {
        fontSize: '13px',
        color: '#2563eb',
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontStyle: 'bold',
      });
      txt.setOrigin(0.5);
      areaCont.add(txt);
    };

    this.discardPositions.forEach((pos) => createArea(pos.x, pos.y));
  }

  /**
   * Bir playerIndex icin discard pile'a yeni tas gosterir.
   * showDiscardForPlayer() yerine cagir.
   */
  showForPlayer(
    playerIndex: number,
    tile: OkeyTile,
    rackScale: number,
    sourcePos?: { x: number; y: number },
  ) {
    if (!this.discardPositions.length) return;
    const visual = this.getVisualIndex(playerIndex);
    const pos = this.discardPositions[visual];
    if (!pos) return;

    this.lastRackScale = rackScale;
    const stack = this.discardStacks[visual];

    // Yigin dolduysa en alttakini yok et (FIFO scroll)
    while (stack.length >= this.MAX_STACK_VISIBLE) {
      const bottom = stack.shift();
      if (bottom) bottom.destroy();
    }

    // Eski top tas interaktivitesini kaldir (pick artik sadece yeni top icin)
    const oldTop = stack[stack.length - 1];
    if (oldTop) {
      try { oldTop.disableInteractive(); } catch {}
      oldTop.setData('isLeftDiscard', false);
    }

    // Yeni tas: yigindaki siraya gore hafif offset (sag-asagi)
    const layerIdx = stack.length; // 0 = en alttaki, buyuk = en usteki
    const offX = layerIdx * this.STACK_OFFSET;
    const offY = -layerIdx * this.STACK_OFFSET;

    // Animasyon: sourcePos verildiyse oradan baslat, arc trajectory ile target pos'a tween
    const startX = sourcePos ? sourcePos.x : pos.x + offX;
    const startY = sourcePos ? sourcePos.y : pos.y + offY;

    const tileCont = this.createDiscardTile(tile, startX, startY);
    tileCont.setScale(rackScale);
    tileCont.setDepth(200 + layerIdx);

    if (sourcePos) {
      // Arc hareketi: y ekseninde apex yaparak discard pile'a ucu
      const targetX = pos.x + offX;
      const targetY = pos.y + offY;
      const apexY = Math.min(startY, targetY) - 40 * rackScale; // yukari doğru arc
      const duration = 320;

      // Basit 2-asamali: once yukari-target.x, sonra tam target pozisyona dusus
      this.scene.tweens.add({
        targets: tileCont,
        x: (targetX + startX) / 2,
        y: apexY,
        duration: duration / 2,
        ease: 'Sine.Out',
        onComplete: () => {
          this.scene.tweens.add({
            targets: tileCont,
            x: targetX,
            y: targetY,
            duration: duration / 2,
            ease: 'Sine.In',
          });
        },
      });
    }

    // Pick discard interaktivitesi — sol oyuncunun atigi (visual 3)
    const myIndex = this.getMyPlayerIndex();
    const currentIdx = this.getCurrentPlayerIndex();
    if (
      visual === 3 &&
      currentIdx === myIndex &&
      !this.hasDrawnThisTurn() &&
      playerIndex !== myIndex
    ) {
      const pickedId = this.getPickedTileId();
      if (!pickedId) {
        const hitArea = new Phaser.Geom.Rectangle(
          -this.TILE_W / 2,
          -this.TILE_H / 2,
          this.TILE_W,
          this.TILE_H,
        );
        tileCont.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains);
        this.scene.input.setDraggable(tileCont);
        if (tileCont.input) tileCont.input.cursor = 'grab';

        tileCont.setData('isLeftDiscard', true);
        tileCont.setData('originalX', pos.x + offX);
        tileCont.setData('originalY', pos.y + offY);
        tileCont.setData('tileData', tile);

        tileCont.on('pointerup', (pointer: Phaser.Input.Pointer) => {
          if (pointer.getDistance() < 20) {
            const stillNoPickedId = this.getPickedTileId();
            if (!stillNoPickedId) {
              this.onPickDiscard();
              // Pick geri gelince stack'tan pop — clearForPick zaten yapar
            }
          }
        });

        const glow = this.scene.add.graphics();
        glow.lineStyle(3, 0xfacc15, 0.8);
        glow.strokeRect(-this.TILE_W / 2, -this.TILE_H / 2, this.TILE_W, this.TILE_H);
        tileCont.add(glow);
      }
    }

    stack.push(tileCont);
  }

  /**
   * Oyuncu discard pile'dan tas aldiginda ilgili pile gorseli temizler.
   * handlePlayerPickedDiscard() icinde cagir.
   */
  clearForPick(playerIndex: number) {
    const discardOwnerIndex = (playerIndex - 1 + 4) % 4;
    const discardVisual = this.getVisualIndex(discardOwnerIndex);
    const stack = this.discardStacks[discardVisual];
    if (!stack || stack.length === 0) return;
    const top = stack.pop();
    if (top) top.destroy();
  }

  /**
   * Revert sonrasinda discard pile'a tasi geri koyar.
   * handlePlayerRevertedDiscard() icinde cagir.
   */
  restoreAfterRevert(playerIndex: number, tile: OkeyTile) {
    const discardOwnerIndex = (playerIndex - 1 + 4) % 4;
    const discardVisual = this.getVisualIndex(discardOwnerIndex);
    const pos = this.discardPositions[discardVisual];
    if (!pos) return;
    const stack = this.discardStacks[discardVisual];

    const layerIdx = stack.length;
    const offX = layerIdx * this.STACK_OFFSET;
    const offY = -layerIdx * this.STACK_OFFSET;
    const tileCont = this.createDiscardTile(tile, pos.x + offX, pos.y + offY);
    tileCont.setScale(this.lastRackScale);
    tileCont.setDepth(200 + layerIdx);
    stack.push(tileCont);
  }

  /**
   * Yeni round basinda tum discard pile gorselleri temizler.
   * clearTable() / clearBoardTiles() icinde cagir.
   */
  clearAll() {
    if (!this.discardStacks) return;
    this.discardStacks.forEach((stack) => {
      stack.forEach((c) => c.destroy());
    });
    this.discardStacks = [[], [], [], []];
  }

  /**
   * Reconnect / state restore sirasinda mevcut discard pile'lari geri yukler.
   * room.discardPiles dizisi ile cagir.
   */
  restoreFromState(discardPiles: OkeyTile[][], rackScale: number) {
    discardPiles.forEach((pile, idx) => {
      if (!pile || pile.length === 0) return;
      // Son N tasi stack olarak geri yukle (en yeni en ustte)
      const start = Math.max(0, pile.length - this.MAX_STACK_VISIBLE);
      for (let i = start; i < pile.length; i++) {
        this.showForPlayer(idx, pile[i], rackScale);
      }
    });
  }

  // ---- Private ----

  private createDiscardTile(tile: OkeyTile, x: number, y: number): Phaser.GameObjects.Container {
    const cont = this.scene.add.container(x, y);
    cont.setDepth(200);

    const w = this.TILE_W;
    const h = this.TILE_H;

    const body = this.scene.add.rectangle(0, 0, w, h, 0xffffff);
    body.setStrokeStyle(1, 0xd1d5db);

    const stripe = this.scene.add.rectangle(0, -h / 2 + 5, w - 6, 8, 0xf3f4f6);
    stripe.setStrokeStyle(0);

    cont.add([body, stripe]);

    const isRealJoker =
      !tile.isFakeOkey &&
      tile.color === this.jokerColor &&
      tile.value === this.jokerValue;
    const isFake = tile.isFakeOkey;

    if (isRealJoker || (tile.color === 'joker' && !isFake)) {
      if (this.scene.textures.exists('joker_face')) {
        const img = this.scene.add.image(0, 0, 'joker_face');
        img.setDisplaySize(32, 32);
        cont.add(img);
      } else {
        const txt = this.scene.add.text(0, 0, '★', {
          fontSize: '32px',
          color: '#ef4444',
        });
        txt.setOrigin(0.5);
        cont.add(txt);
      }
    } else if (isFake) {
      const fakeText = this.scene.add.text(0, -2, ':)', {
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#f97316',
        fontFamily: 'Segoe UI, system-ui, sans-serif',
      });
      fakeText.setOrigin(0.5);
      cont.add(fakeText);
    } else {
      const colorHex = this.colorToHex(tile.color);
      const pip = this.scene.add.circle(0, h / 2 - 8, 3, colorHex);
      const valueText = this.scene.add.text(0, -4, tile.value.toString(), {
        fontSize: '26px',
        fontStyle: 'bold',
        color: Phaser.Display.Color.IntegerToColor(colorHex).rgba,
        fontFamily: 'Segoe UI, system-ui, sans-serif',
      });
      valueText.setOrigin(0.5);
      cont.add([pip, valueText]);
    }

    return cont;
  }
}
