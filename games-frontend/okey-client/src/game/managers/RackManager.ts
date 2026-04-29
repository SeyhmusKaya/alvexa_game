import { getTileLabel, sortTiles, type OkeyTile, type OkeyColor } from '../okeyLogic';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RackSlot {
  index: number;
  x: number;
  y: number;
}

export interface RackTile extends OkeyTile {
  slotIndex: number;
  container: Phaser.GameObjects.Container | null;
}

// ── Config ───────────────────────────────────────────────────────────────────

interface RackManagerConfig {
  scene: Phaser.Scene;
  colorToHex: (color: OkeyColor) => number;
  /** Returns current rack scale from scene */
  getRackScale: () => number;
  /** Returns current rackY from scene */
  getRackY: () => number;
  /** Returns the server-index of the local player */
  getMyPlayerIndex: () => number;
  /** True when it is the local player's turn */
  getIsMyTurn: () => boolean;
  /** True when the local player has already drawn/picked this turn */
  getHasDrawn: () => boolean;
  /** Returns the pickedTileId of the local player (undefined = nothing picked) */
  getPickedTileId: () => number | undefined;
  /** Full player list (server order) */
  getCurrentPlayers: () => PlayerState[];
  /** Current room ID */
  getRoomId: () => string;
  /** Current room settings (may be null early on) */
  getRoomSettings: () => any;
  /** Network socket emit helpers */
  onDrawTile: (roomId: string) => void;
  onDiscardTile: (roomId: string, tileId: number) => void;
  onProcessTile: (payload: {
    roomId: string; tileId: number; targetPlayerId: string | number;
    targetSetIndex: number; position?: string; batch?: boolean; userId?: string | null;
  }) => void;
  onPickDiscard: (roomId: string, userId?: string | null) => void;
  onRevertPickDiscard: (roomId: string, userId?: string | null) => void;
  /** Callbacks to BoardRenderer */
  getBoardContainer: () => Phaser.GameObjects.Container | null;
  getBoardContainerScale: () => number;
  getPlacedSets: () => PlacedSet[];
  getMainCellPos: (boardIndex: number, row: number, col: number) => { x: number; y: number };
  /** Callbacks to DiscardManager */
  getHumanDiscardPos: () => { x: number; y: number } | null;
  getDiscardPositions: () => ({ x: number; y: number } | undefined)[] | undefined;
  /** UI helpers */
  showToast: (msg: string, type: 'info' | 'error') => void;
  playDrawSound: () => void;
  playDiscardSound: () => void;
  playTasIsleSound: () => void;
  playPlaceSound: () => void;
  /** VALUE_FONT_SIZE forwarded from scene */
  valueFontSize?: number;
  /** userId from network (for socket emits) */
  getUserId: () => string | null | undefined;
  /** TurnManager hasDrawnThisTurn setter */
  setHasDrawn: (v: boolean) => void;
}

// Minimal PlayerState shape (mirrors Okey101Scene.PlayerState, kept local)
interface PlayerState {
  id: string | number;
  userId?: string;
  name: string;
  isBot: boolean;
  hand: OkeyTile[];
  openedSets: OkeyTile[][];
  openedPairs: OkeyTile[][];
  score: number;
  chips: number;
  hasOpenedSeries: boolean;
  hasOpenedPairs: boolean;
  pickedTileId?: number;
}

interface PlacedSet { playerIndex: number; tiles: OkeyTile[]; board: number; row: number; startCol: number }

// ── Constants ─────────────────────────────────────────────────────────────────

const TILE_W = 45;
const TILE_H = 63;
const RACK_WIDTH = 700;
const RACK_INNER_WIDTH = 690;
const RACK_COLS = 15;

// ── RackManager ───────────────────────────────────────────────────────────────

/**
 * RackManager — ıstaka slot yönetimi, taş render ve drag-and-drop mantığı.
 * Okey101Scene'den ayrılmış saf UI manager.
 */
export class RackManager {
  private readonly scene: Phaser.Scene;
  private readonly cfg: RackManagerConfig;

  // Public state (scene'den erişilir)
  public rackContainer!: Phaser.GameObjects.Container;
  public rackSlots: RackSlot[] = [];
  public tiles: RackTile[] = [];
  public tileContainerGroup!: Phaser.GameObjects.Group;
  public activeDeckDragCont: Phaser.GameObjects.Container | null = null;
  public rackInfoContainer: Phaser.GameObjects.Container | null = null;
  public rackInfoText: Phaser.GameObjects.Text | null = null;
  public dropZoneGraphic: Phaser.GameObjects.Graphics | null = null;
  public pendingDrawSlot: number = -1;
  public pendingPickDropSlot: number = -1;
  public lastDiscardErrorMs = 0;

  // Joker info — set by scene after game_started
  private jokerColor!: OkeyColor;
  private jokerValue!: number;

  // ── Constructor ──────────────────────────────────────────────────────────────

  constructor(config: RackManagerConfig) {
    this.scene = config.scene;
    this.cfg = config;
    this.tileContainerGroup = this.scene.add.group();
    this.dropZoneGraphic = this.scene.add.graphics();
    this.dropZoneGraphic.setDepth(50);
  }

  // ── Public API ────────────────────────────────────────────────────────────────

  setJokerInfo(color: OkeyColor, value: number) {
    this.jokerColor = color;
    this.jokerValue = value;
  }

  /** Full draw — creates rackContainer, boards, info panel */
  draw(centerX: number, rackY: number, scale: number = 1.0) {
    if (this.rackContainer) this.rackContainer.destroy();
    this.rackContainer = this.scene.add.container(centerX, rackY);
    this.rackContainer.setScale(scale);

    const rackW = RACK_WIDTH;
    const innerW = RACK_INNER_WIDTH;

    const shadow = this.scene.add.rectangle(0, 26, rackW + 28, 120, 0x000000, 0.35);
    shadow.setStrokeStyle(0);
    this.rackContainer.add(shadow);

    this._drawRackBoard(0, -35, rackW, innerW);
    this._drawRackBoard(0, 40, rackW, innerW);

    this._createRackInfoPanel(0, 0);
    if (this.rackInfoContainer) {
      this.rackContainer.add(this.rackInfoContainer);
    }
  }

  /** Rebuild slot positions (call after draw or resize) */
  createRackSlots() {
    this.rackSlots = [];

    const cols = RACK_COLS;
    const rows = 2;
    const horizontalSpacing = TILE_W;
    const totalWidth = (cols - 1) * horizontalSpacing;
    const startX = -totalWidth / 2;

    const verticalGapBetweenRows = 12;
    const rowOffsets = [
      -(TILE_H / 2 + verticalGapBetweenRows / 2),
      +(TILE_H / 2 + verticalGapBetweenRows / 2),
    ];

    const verticalShift = -TILE_H * 0.1;

    let index = 0;
    for (let row = 0; row < rows; row++) {
      const y = rowOffsets[row] + verticalShift;
      for (let col = 0; col < cols; col++) {
        const x = startX + col * horizontalSpacing;
        this.rackSlots.push({ index, x, y });
        index++;
      }
    }
  }

  createInitialTiles(bottomHand: OkeyTile[]) {
    this.tiles = bottomHand.map((tile, index) => ({
      ...tile,
      slotIndex: index,
      container: null,
    }));
  }

  renderTiles() {
    console.log("RenderTiles Invoked. Total Tiles in Hand:", this.tiles.length);
    this.tileContainerGroup.clear(true, true);

    const valueFontSize = this.cfg.valueFontSize ?? 30;

    this.tiles.forEach((tile) => {
      if (!tile || tile.id === undefined || tile.color === undefined || tile.value === undefined) {
        console.warn("RenderTiles: Skipping invalid tile", tile);
        return;
      }
      tile.container = null;

      const slot = this.rackSlots.find((s) => s.index === tile.slotIndex);
      if (!slot) return;

      const cont = this.scene.add.container(slot.x, slot.y);
      this.rackContainer.add(cont);
      this.tileContainerGroup.add(cont);

      const isRealJoker = this._isRealJoker(tile);

      const body = this.scene.add.rectangle(0, 0, TILE_W, TILE_H, 0xffffff);
      body.setStrokeStyle(2, 0xd1d5db);

      const stripe = this.scene.add.rectangle(0, -TILE_H / 2 + 8, TILE_W - 8, 10, 0xf3f4f6);
      stripe.setStrokeStyle(0);

      let pip: Phaser.GameObjects.Arc | null = null;
      let valueText: Phaser.GameObjects.Text | null = null;

      if (!isRealJoker) {
        const colorHex = this.cfg.colorToHex(tile.color);
        pip = this.scene.add.circle(0, TILE_H / 2 - 10, 4, colorHex);

        const label = getTileLabel(tile, false);
        valueText = this.scene.add.text(0, -6, label, {
          fontSize: String(valueFontSize),
          fontStyle: 'bold',
          color: Phaser.Display.Color.IntegerToColor(colorHex).rgba,
          fontFamily: 'Segoe UI, system-ui, sans-serif',
        });
        valueText.setOrigin(0.5);
      }

      const children: Phaser.GameObjects.GameObject[] = [body, stripe];
      if (pip) children.push(pip);
      if (valueText) children.push(valueText);

      cont.add(children);
      cont.setDepth(10);

      const hitArea = new Phaser.Geom.Rectangle(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H);
      cont.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains);
      this.scene.input.setDraggable(cont);
      if (cont.input) cont.input.cursor = 'pointer';

      cont.setData('tileId', tile.id);
      cont.setData('tileData', tile);
      cont.setDepth(10);
      tile.container = cont;
    });

    this.updateRackInfo();
  }

  updateRackInfo() {
    if (!this.rackInfoText) return;
    const roomSettings = this.cfg.getRoomSettings();
    if (roomSettings && !roomSettings.isAssisted) {
      this.rackInfoText.setText('0');
      return;
    }
    const score = this._computePerScore();
    this.rackInfoText.setText(String(score));
  }

  checkProcessableTiles() {
    this.tiles.forEach((t) => {
      if (t.container) {
        t.container.setData('processable', false);
        const children = t.container.list;
        const pip = children.find((c) => c instanceof Phaser.GameObjects.Arc) as Phaser.GameObjects.Arc;
        if (pip) pip.setStrokeStyle(0);
      }
    });

    const players = this.cfg.getCurrentPlayers();
    const myIdx = this.cfg.getMyPlayerIndex();
    const me = players.find((p) => p.id === (this.scene as any).network?.socket?.id)
      || players[myIdx];
    if (!me) return;
    if (!me.hasOpenedSeries && !me.hasOpenedPairs) return;

    const turnIdx = (this.scene as any).turnManager?.currentPlayerIndex;
    const meServerIdx = players.indexOf(me);
    if (turnIdx !== meServerIdx) return;

    const roomSettings = this.cfg.getRoomSettings();
    if (!roomSettings) return;

    const jokerColor = roomSettings.jokerColor;
    const jokerValue = roomSettings.jokerValue;

    players.forEach((targetPlayer) => {
      targetPlayer.openedSets.forEach((set, setIndex) => {
        this.tiles.forEach((myTile) => {
          if (myTile.id === undefined) return;
          if (this._canProcessTile(myTile, set, 'start', jokerColor, jokerValue)) {
            this._highlightProcessableTile(myTile, targetPlayer.id, setIndex, 'start');
          } else if (this._canProcessTile(myTile, set, 'end', jokerColor, jokerValue)) {
            this._highlightProcessableTile(myTile, targetPlayer.id, setIndex, 'end');
          }
        });
      });
    });
  }

  updateDropZoneHighlight(cont: Phaser.GameObjects.Container, _pointerX: number, _pointerY: number) {
    if (!this.dropZoneGraphic) return;
    this.dropZoneGraphic.clear();

    const targetPlayerId = cont.getData('targetPlayerId');
    const targetSetIndex = cont.getData('targetSetIndex');
    const targetPos = cont.getData('targetPos') as 'start' | 'end';

    if (targetPlayerId === undefined || targetSetIndex === undefined) return;

    const players = this.cfg.getCurrentPlayers();
    const targetPlayer = players.find((p) => p.id === targetPlayerId);
    if (!targetPlayer) return;

    const set = targetPlayer.openedSets[targetSetIndex];
    if (!set) return;

    const roomSettings = this.cfg.getRoomSettings();
    const jokerColor = roomSettings?.jokerColor;
    const jokerValue = roomSettings?.jokerValue;
    const isRealJoker = (t: OkeyTile) => !t.isFakeOkey && t.color === jokerColor && t.value === jokerValue;

    const realTiles = set.filter((t) => !isRealJoker(t));
    let targetCol = -1;

    if (realTiles.length > 0) {
      const firstReal = realTiles[0];
      const firstIdx = set.findIndex((t) => t === firstReal);
      const startVal = firstReal.value - firstIdx;

      if (targetPos === 'start') {
        targetCol = startVal - 2;
      } else {
        const endVal = startVal + set.length - 1;
        targetCol = endVal; // endVal+1-1 = endVal (0-based)
      }
    }

    if (realTiles.length > 0) {
      const isGroup = realTiles.every((t) => t.value === realTiles[0].value);
      if (isGroup) {
        const val = realTiles[0].value;
        const cnt = set.length;
        targetCol = Math.max(0, val - (cnt + 1));
      }
    }

    const MAIN_COLS = 13;
    const CELL_W = 73;
    const CELL_H = 95;

    if (targetCol >= 0 && targetCol < MAIN_COLS) {
      const serverIndex = players.indexOf(targetPlayer);
      const myIdx = this.cfg.getMyPlayerIndex();
      const visualIndex = (serverIndex - myIdx + 4) % 4;
      const pos = this.cfg.getMainCellPos(visualIndex, targetSetIndex, targetCol);

      this.dropZoneGraphic.fillStyle(0x00ff00, 0.3);
      this.dropZoneGraphic.fillRoundedRect(pos.x - CELL_W / 2, pos.y - CELL_H / 2, CELL_W, CELL_H, 4);
      this.dropZoneGraphic.lineStyle(2, 0x00ff00, 0.8);
      this.dropZoneGraphic.strokeRoundedRect(pos.x - CELL_W / 2, pos.y - CELL_H / 2, CELL_W, CELL_H, 4);
    }
  }

  getNearestSlot(worldX: number, worldY: number): RackSlot | null {
    if (!this.rackSlots || !this.rackSlots.length) return null;
    if (!this.rackContainer) return null;

    const localPoint = this.rackContainer.pointToContainer({ x: worldX, y: worldY });

    let closest: RackSlot | null = null;
    let minDistSq = Infinity;
    const SNAP_DIST_SQ = 140 * 140;

    for (const slot of this.rackSlots) {
      const dx = slot.x - localPoint.x;
      const dy = slot.y - localPoint.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < SNAP_DIST_SQ && distSq < minDistSq) {
        minDistSq = distSq;
        closest = slot;
      }
    }
    return closest;
  }

  moveTileInRack(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return;

    const tileToMove = this.tiles.find((t) => t.slotIndex === fromIndex);
    if (!tileToMove) return;

    const targetTile = this.tiles.find((t) => t.slotIndex === toIndex);
    if (targetTile) targetTile.slotIndex = fromIndex;
    tileToMove.slotIndex = toIndex;

    this.renderTiles();
    this.cfg.playPlaceSound();
  }

  handleDrawTileDragEnd(_cont: Phaser.GameObjects.Container) {
    const tm = (this.scene as any).turnManager;
    if (!tm) return;
    if (tm.turnRemainingMs <= 0) {
      if (tm.currentPlayerIndex !== -1) tm.advanceTurn();
      return;
    }
    tm.updateTimerUI();
  }

  spawnDeckDragTile(startX: number, startY: number) {
    const isMyTurn = this.cfg.getIsMyTurn();
    const hasDrawn = this.cfg.getHasDrawn();
    if (!isMyTurn || hasDrawn) return;
    if (this.activeDeckDragCont) {
      if (this.activeDeckDragCont.active) this.activeDeckDragCont.destroy();
      this.activeDeckDragCont = null;
    }

    this.cfg.playDrawSound();
    const cont = this.scene.add.container(startX, startY);

    const body = this.scene.add.rectangle(0, 0, TILE_W, TILE_H, 0xe5e7eb);
    body.setStrokeStyle(2, 0x9ca3af);
    const stripe = this.scene.add.rectangle(0, -TILE_H / 2 + 8, TILE_W - 8, 10, 0xd1d5db);
    const label = this.scene.add.text(0, 0, '?', {
      fontSize: '32px', color: '#6b7280', fontStyle: 'bold',
      fontFamily: 'Segoe UI, system-ui, sans-serif',
    }).setOrigin(0.5);
    cont.add([body, stripe, label]);

    cont.setScale(this.cfg.getRackScale());
    const hitArea = new Phaser.Geom.Rectangle(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H);
    cont.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains);
    cont.setDepth(999);
    cont.setData('fromDeck', true);
    this.scene.input.setDraggable(cont);
    this.activeDeckDragCont = cont;

    cont.on('pointerup', () => {
      this.scene.time.delayedCall(20, () => {
        if (cont.active && cont.getData('fromDeck')) {
          const pointer = this.scene.input.activePointer;
          const nearest = this.getNearestSlot(pointer.worldX, pointer.worldY);
          if (nearest) this.pendingDrawSlot = nearest.index;
          else this.pendingDrawSlot = -1;

          const roomId = this.cfg.getRoomId();
          if (roomId) this.cfg.onDrawTile(roomId);
          cont.destroy();
          if (this.activeDeckDragCont === cont) this.activeDeckDragCont = null;
        }
      });
    });
  }

  animateTileToBoard(tile: RackTile, targetX: number, targetY: number) {
    if (!tile.container) return;

    this.scene.input.setDraggable(tile.container, false);
    tile.container.setDepth(300);

    const boardScale = this.cfg.getBoardContainerScale();
    const targetScale = this.cfg.getRackScale() / boardScale;

    this.scene.tweens.add({
      targets: tile.container,
      x: targetX,
      y: targetY,
      scaleX: targetScale,
      scaleY: targetScale,
      duration: 500,
      ease: 'Cubic.easeInOut',
    });
  }

  findRackSets(): { sets: RackTile[][]; totalScore: number } {
    const map = new Map<number, RackTile>();
    this.tiles.forEach((t) => map.set(t.slotIndex, t));
    const sets: RackTile[][] = [];
    let total = 0;

    for (let row = 0; row < 2; row++) {
      let col = 0;
      while (col < RACK_COLS) {
        const idx = row * RACK_COLS + col;
        const t = map.get(idx);
        if (!t) { col++; continue; }

        let run: RackTile[] = [];
        {
          const tempTiles: RackTile[] = [];
          for (let c = col; c < RACK_COLS; c++) {
            const tt = map.get(row * RACK_COLS + c);
            if (!tt) break;
            tempTiles.push(tt);
          }
          if (tempTiles.length >= 3) {
            let refIndex = tempTiles.findIndex((x) => !this._isRealJoker(x) && !x.isFakeOkey);
            if (refIndex === -1) refIndex = 0;
            const refTile = tempTiles[refIndex];
            const refLog = this._getLogicalTile(refTile);
            let runLength = 0;
            let currentRunScore = 0;
            for (let i = 0; i < tempTiles.length; i++) {
              const tile = tempTiles[i];
              const expectedVal = refLog.value - (refIndex - i);
              if (expectedVal < 1 || expectedVal > 13) break;
              const isWild = this._isRealJoker(tile);
              if (isWild) {
                runLength++; currentRunScore += expectedVal;
              } else {
                let log = this._getLogicalTile(tile);
                if (tile.isFakeOkey) log = { color: this.jokerColor, value: this.jokerValue };
                if (log.color === refLog.color && log.value === expectedVal) {
                  runLength++; currentRunScore += expectedVal;
                } else break;
              }
            }
            if (runLength >= 3) {
              run = tempTiles.slice(0, runLength);
              sets.push(run);
              total += currentRunScore;
              col += run.length + 1;
              continue;
            }
          }
        }

        {
          const tempTiles: RackTile[] = [];
          for (let c = col; c < RACK_COLS; c++) {
            const tt = map.get(row * RACK_COLS + c);
            if (!tt) break;
            tempTiles.push(tt);
          }
          if (tempTiles.length >= 3) {
            let refIndex = tempTiles.findIndex((x) => !this._isRealJoker(x) && !x.isFakeOkey);
            if (refIndex === -1) refIndex = 0;
            const refTile = tempTiles[refIndex];
            let refLog = this._getLogicalTile(refTile);
            if (refTile.isFakeOkey) refLog = { color: this.jokerColor, value: this.jokerValue };
            const baseVal = refLog.value;
            let groupLength = 0;
            let currentGroupScore = 0;
            for (let i = 0; i < tempTiles.length; i++) {
              const tile = tempTiles[i];
              const isWild = this._isRealJoker(tile);
              if (isWild) {
                groupLength++; currentGroupScore += baseVal;
              } else {
                let log = this._getLogicalTile(tile);
                if (tile.isFakeOkey) log = { color: this.jokerColor, value: this.jokerValue };
                if (log.value === baseVal) {
                  groupLength++; currentGroupScore += baseVal;
                } else break;
              }
            }
            if (groupLength >= 3) {
              const group = tempTiles.slice(0, groupLength);
              sets.push(group);
              total += currentGroupScore;
              col += group.length + 1;
              continue;
            }
          }
        }
        col++;
      }
    }
    return { sets, totalScore: total };
  }

  detectPairsForOpen(): RackTile[][] {
    const all = this.tiles as RackTile[];
    if (!all.length) return [];

    const realJokers = all.filter((t) => this._isRealJoker(t));
    const fakeJokers = all.filter((t) => t.isFakeOkey);
    const normalTiles = all.filter(
      (t) => !this._isRealJoker(t) && !t.isFakeOkey && t.color !== 'joker',
    );

    const colorOrder: OkeyColor[] = ['yellow', 'blue', 'black', 'red'];
    const groups: RackTile[][] = [];
    const usedIds = new Set<number>();

    for (let value = 13; value >= 1; value--) {
      for (const color of colorOrder) {
        const sameTiles = normalTiles.filter(
          (t) => t.value === value && t.color === color && !usedIds.has(t.id),
        );
        if (sameTiles.length >= 2) {
          const pair = sameTiles.slice(0, 2);
          pair.forEach((t) => usedIds.add(t.id));
          groups.push(pair);
        }
      }
    }

    const jokersForPairs = [...realJokers];
    while (jokersForPairs.length) {
      const candidates = normalTiles.filter((t) => !usedIds.has(t.id));
      if (!candidates.length) break;
      let best = candidates[0];
      for (const tt of candidates) { if (tt.value > best.value) best = tt; }
      const joker = jokersForPairs.shift()!;
      usedIds.add(best.id);
      usedIds.add(joker.id);
      groups.push([best, joker]);
    }

    const unusedFake = fakeJokers.filter((t) => !usedIds.has(t.id));
    for (let i = 0; i + 1 < unusedFake.length; i += 2) {
      const g = [unusedFake[i], unusedFake[i + 1]];
      g.forEach((tt) => usedIds.add(tt.id));
      groups.push(g);
    }

    return groups;
  }

  clearRack() {
    this.tiles = [];
    this.tileContainerGroup.clear(true, true);
  }

  /** Apply a full hand_update — replaces all tiles on rack */
  applyHandUpdate(hand: OkeyTile[]) {
    this.tiles = [];
    this.tileContainerGroup.clear(true, true);
    this.createInitialTiles(hand);
    this.renderTiles();
  }

  removeTile(tileId: number) {
    const idx = this.tiles.findIndex((t) => t.id === tileId);
    if (idx !== -1) {
      const [removed] = this.tiles.splice(idx, 1);
      if (removed.container) removed.container.destroy();
      this.renderTiles();
    }
  }

  getTiles(): RackTile[] { return this.tiles; }
  getRackSlots(): RackSlot[] { return this.rackSlots; }
  getRackContainer(): Phaser.GameObjects.Container { return this.rackContainer; }

  getActiveDeckDragCont() { return this.activeDeckDragCont; }
  setActiveDeckDragCont(v: Phaser.GameObjects.Container | null) { this.activeDeckDragCont = v; }

  // ── Drag-End handler ─────────────────────────────────────────────────────────

  /**
   * Main dragend dispatch. Called from Okey101Scene's global dragend listener.
   * Returns true if the event was fully handled (so caller can return early).
   */
  handleDragEnd(
    pointer: Phaser.Input.Pointer,
    cont: Phaser.GameObjects.Container,
  ): boolean {
    // Clear highlight
    if (this.dropZoneGraphic) this.dropZoneGraphic.clear();
    // Reset rack container depth raised on dragstart
    if (this.rackContainer) this.rackContainer.setDepth(0);

    console.log('DragEnd Triggered. Data:', cont.data ? cont.data.getAll() : 'No Data');

    // 1) DECK DRAG TILE
    if (cont.getData('fromDeck')) {
      console.log('Recognized fromDeck tile. Destroying and requesting draw.');
      const nearest = this.getNearestSlot(pointer.worldX, pointer.worldY);
      this.pendingDrawSlot = nearest ? nearest.index : -1;

      const roomId = this.cfg.getRoomId();
      if (!roomId) {
        this.cfg.showToast('Hata: Oda ID yok. Yeniden bağlanın.', 'error');
        console.error('DragEnd Error: roomId is null');
      } else {
        const pickedId = this.cfg.getPickedTileId();
        if (pickedId !== undefined) {
          this.cfg.showToast('Yandan taş aldınız, desteden çekemezsiniz. Bir taş atın.', 'error');
        } else {
          this.cfg.onDrawTile(roomId);
        }
      }

      cont.destroy();
      if (this.activeDeckDragCont === cont) this.activeDeckDragCont = null;
      return true;
    }

    // 2) LEFT DISCARD PICK DRAG
    if (cont.getData('isLeftDiscard')) {
      const ox = cont.getData('originalX');
      const oy = cont.getData('originalY');
      const dx = pointer.worldX - ox;
      const dy = pointer.worldY - oy;
      const distSq = dx * dx + dy * dy;

      if (distSq > 40 * 40) {
        const nearest = this.getNearestSlot(pointer.worldX, pointer.worldY);
        this.pendingPickDropSlot = nearest ? nearest.index : -1;
        console.log(`[pick_discard] Emit — drag dist²=${distSq.toFixed(0)} dropSlot=${this.pendingPickDropSlot}`);
        this.cfg.onPickDiscard(this.cfg.getRoomId(), this.cfg.getUserId());
        cont.destroy();
        return true;
      }

      console.log('[pick_discard] Cancel (dropped near origin)');
      this.scene.tweens.add({
        targets: cont,
        x: ox,
        y: oy,
        duration: 180,
        ease: 'Power2',
        onComplete: () => { cont.setDepth(200); },
      });
      return true;
    }

    // 3) NORMAL RACK TILE
    const tileId = cont.getData('tileId') as number | undefined;
    if (!tileId) return false;

    // A) DISCARD DROP
    const discardPos = this.cfg.getHumanDiscardPos();
    let droppedOnDiscard = false;
    if (discardPos) {
      const dx = pointer.worldX - discardPos.x;
      const dy = pointer.worldY - discardPos.y;
      if (dx * dx + dy * dy <= 120 * 120) droppedOnDiscard = true;
    }

    if (droppedOnDiscard) {
      const isMyTurn = this.cfg.getIsMyTurn();
      const hasDrawn = this.cfg.getHasDrawn();
      const pickedTileId = this.cfg.getPickedTileId();
      const hasUnusedPickedTile = pickedTileId !== undefined;

      if (isMyTurn && hasDrawn && !hasUnusedPickedTile) {
        this.cfg.onDiscardTile(this.cfg.getRoomId(), tileId);
        this.tiles = this.tiles.filter((t) => t.id !== tileId);
        cont.destroy();
        this.cfg.playDiscardSound();
        return true;
      } else {
        const now = Date.now();
        const isDuplicate = now - this.lastDiscardErrorMs < 300;
        this.lastDiscardErrorMs = now;
        cont.disableInteractive();
        if (!isDuplicate) {
          if (!isMyTurn) {
            this.cfg.showToast('Sıranız değil!', 'error');
          } else if (hasUnusedPickedTile) {
            this.cfg.showToast('Aldığınız taşı önce seri/çiftte kullanmalısınız!', 'error');
          } else {
            this.cfg.showToast('Önce taş çekmelisin!', 'error');
          }
        }
        this.renderTiles();
        return true;
      }
    }

    // B) PROCESS TILE DROP (on board, above rack)
    const isProcessable = cont.getData('processable');
    const rackTopLimit = this.scene.scale.height - 130;

    if (isProcessable && cont.y < rackTopLimit) {
      console.log('Processing Tile Drop!');
      const targetPlayerId = cont.getData('targetPlayerId');
      const targetSetIndex = cont.getData('targetSetIndex');
      const targetPos = cont.getData('targetPos');

      this.cfg.onProcessTile({
        roomId: this.cfg.getRoomId(),
        tileId,
        targetPlayerId,
        targetSetIndex,
        position: targetPos,
        batch: false,
        userId: this.cfg.getUserId(),
      });

      cont.destroy();
      const idx = this.tiles.findIndex((t) => t.id === tileId);
      if (idx !== -1) this.tiles.splice(idx, 1);
      return true;
    }

    // E) REVERT PICK DISCARD
    try {
      const pickedTileId = this.cfg.getPickedTileId();
      if (pickedTileId === tileId) {
        const discardPositions = this.cfg.getDiscardPositions();
        const leftPos = discardPositions?.[3];
        if (leftPos) {
          const dx = pointer.worldX - leftPos.x;
          const dy = pointer.worldY - leftPos.y;
          if (dx * dx + dy * dy <= 120 * 120) {
            console.log('[revert_pick_discard] Emit — user dropped picked tile on left discard');
            this.cfg.onRevertPickDiscard(this.cfg.getRoomId(), this.cfg.getUserId());
            cont.destroy();
            return true;
          }
        }
      }

      // F) RACK SLOT MOVE
      const nearest = this.getNearestSlot(pointer.worldX, pointer.worldY);
      if (!nearest) {
        this.renderTiles();
        return true;
      }

      const targetSlot = nearest.index;
      let originalSlot = -1;
      const tileData = cont.getData('tileData');
      if (tileData && typeof tileData.slotIndex === 'number') {
        originalSlot = tileData.slotIndex;
      } else {
        const tId = cont.getData('tileId');
        const localT = this.tiles.find((t) => t.id === tId);
        if (localT) originalSlot = localT.slotIndex;
      }

      if (originalSlot !== -1 && targetSlot !== originalSlot) {
        this.moveTileInRack(originalSlot, targetSlot);
      } else {
        this.renderTiles();
      }
      return true;
    } catch (err) {
      console.error('DragEnd Error:', err);
      this.renderTiles();
      return true;
    }
  }

  // ── Private helpers ───────────────────────────────────────────────────────────

  private _isRealJoker(tile: OkeyTile): boolean {
    return !tile.isFakeOkey && tile.color === this.jokerColor && tile.value === this.jokerValue;
  }

  private _getLogicalTile(t: OkeyTile): { color: OkeyColor; value: number } {
    if (t.isFakeOkey) return { color: this.jokerColor, value: this.jokerValue };
    if (this._isRealJoker(t)) return { color: this.jokerColor, value: this.jokerValue };
    return { color: t.color, value: t.value };
  }

  private _computePerScore(): number {
    return this.findRackSets().totalScore;
  }

  private _canProcessTile(
    tile: OkeyTile,
    set: OkeyTile[],
    position: 'start' | 'end',
    jokerColor: string,
    jokerValue: number,
  ): boolean {
    const isRealJoker = (t: OkeyTile) => !t.isFakeOkey && t.color === jokerColor && t.value === jokerValue;
    const getVal = (t: OkeyTile) => (t.isFakeOkey ? jokerValue : t.value);
    const getCol = (t: OkeyTile) => (t.isFakeOkey ? jokerColor : t.color);

    const realTiles = set.filter((t) => !isRealJoker(t));
    if (realTiles.length === 0) return true;

    const first = realTiles[0];
    const isGroup = realTiles.every((t) => t.value === first.value);
    const myVal = getVal(tile);
    const myCol = getCol(tile);

    if (isGroup) {
      if (myVal !== first.value && !isRealJoker(tile)) return false;
      if (!isRealJoker(tile)) {
        const colorExists = set.some((t) => !isRealJoker(t) && t.color === myCol);
        if (colorExists) return false;
      }
      return true;
    } else {
      if (!isRealJoker(tile) && myCol !== first.color) return false;
      const firstRealIdx = set.findIndex((t) => !isRealJoker(t));
      if (firstRealIdx === -1) return true;
      const firstRealVal = set[firstRealIdx].value;
      const startDesire = firstRealVal - firstRealIdx - 1;
      const endDesire = firstRealVal + (set.length - 1 - firstRealIdx) + 1;

      if (position === 'start') {
        if (isRealJoker(tile)) return true;
        if (myVal === startDesire) return true;
      } else {
        if (isRealJoker(tile)) return true;
        if (myVal === endDesire) return true;
        if (endDesire === 14 && myVal === 1) return true;
      }
    }
    return false;
  }

  private _highlightProcessableTile(
    tile: RackTile,
    targetPlayerId: string | number,
    targetSetIndex: number,
    position: 'start' | 'end',
  ) {
    if (!tile.container) return;
    tile.container.setData('processable', true);
    tile.container.setData('targetPlayerId', targetPlayerId);
    tile.container.setData('targetSetIndex', targetSetIndex);
    tile.container.setData('targetPos', position);

    const children = tile.container.list;
    const pip = children.find((c) => c instanceof Phaser.GameObjects.Arc) as Phaser.GameObjects.Arc;
    if (pip) {
      pip.setStrokeStyle(3, 0xff0000);
    } else {
      const bg = tile.container.getAt(0) as Phaser.GameObjects.Rectangle;
      bg.setStrokeStyle(4, 0xff0000, 1);
    }
  }

  private _drawRackBoard(x: number, y: number, rackW: number, innerW: number) {
    const parts: Phaser.GameObjects.GameObject[] = [];

    const outer = this.scene.add.rectangle(x, y, rackW, 86, 0xd7a463);
    outer.setStrokeStyle(3, 0xa96832);
    parts.push(outer);

    const inner = this.scene.add.rectangle(x, y, innerW, 78, 0xe3b472);
    inner.setStrokeStyle(1, 0xc98b4e);
    parts.push(inner);

    const innerTop = y - 32;
    const innerBottom = y + 32;

    const topHighlight = this.scene.add.rectangle(x, innerTop + 7, innerW - 20, 12, 0xffffff, 0.12);
    topHighlight.setStrokeStyle(0);
    parts.push(topHighlight);

    const midShadow = this.scene.add.rectangle(x, y + 4, innerW - 26, 16, 0x8b5a2b, 0.09);
    midShadow.setStrokeStyle(0);
    parts.push(midShadow);

    const bottomShadow = this.scene.add.rectangle(x, innerBottom - 6, innerW - 18, 10, 0x8b5a2b, 0.16);
    bottomShadow.setStrokeStyle(0);
    parts.push(bottomShadow);

    this.rackContainer.add(parts);
  }

  private _createRackInfoPanel(_x: number, _y: number) {
    if (this.rackInfoContainer) {
      this.rackInfoContainer.destroy();
      this.rackInfoContainer = null;
      this.rackInfoText = null;
    }

    const relX = RACK_WIDTH / 2 - 50;
    const relY = -99;

    const cont = this.scene.add.container(relX, relY);
    cont.setDepth(200);

    const BUBBLE_W = 60;
    const BUBBLE_H = 30;
    const RADIUS = 8;
    const TAIL_HEIGHT = 8;

    const bubble = this.scene.add.graphics();
    bubble.fillStyle(0x020617, 0.96);
    bubble.lineStyle(2, 0x1d4ed8, 1);

    bubble.fillRoundedRect(-BUBBLE_W / 2, -BUBBLE_H / 2, BUBBLE_W, BUBBLE_H, RADIUS);
    bubble.strokeRoundedRect(-BUBBLE_W / 2, -BUBBLE_H / 2, BUBBLE_W, BUBBLE_H, RADIUS);

    bubble.beginPath();
    bubble.moveTo(-10, BUBBLE_H / 2);
    bubble.lineTo(0, BUBBLE_H / 2 + TAIL_HEIGHT);
    bubble.lineTo(10, BUBBLE_H / 2);
    bubble.closePath();
    bubble.fillPath();
    bubble.strokePath();

    const valueText = this.scene.add.text(0, 0, '0', {
      fontSize: '22px',
      color: '#e5e7eb',
      fontFamily: 'Segoe UI, system-ui, sans-serif',
      fontStyle: 'bold',
    }).setOrigin(0.5);

    cont.add([bubble, valueText]);

    this.rackInfoContainer = cont;
    this.rackInfoText = valueText;

    this.updateRackInfo();
  }

  // ── autoArrange helpers (for scene delegation) ────────────────────────────────

  autoArrangeRuns() {
    if (!this.tiles.length) return;
    const all = this.tiles as RackTile[];
    const realJokers: RackTile[] = all.filter((t) => this._isRealJoker(t));
    const nonJokers: RackTile[] = all.filter((t) => !this._isRealJoker(t));
    const logical = (t: RackTile) => this._getLogicalTile(t);
    const used = new Set<number>();
    const allGroups: RackTile[][] = [];
    const freeJokers = [...realJokers];

    const calcScore = (tiles: RackTile[], extraJokers: number, type: 'cross' | 'run') => {
      let sum = 0;
      if (type === 'cross') {
        const val = logical(tiles[0]).value;
        sum = val * (tiles.length + extraJokers);
      } else {
        let maxVal = 0;
        tiles.forEach((t) => { const v = logical(t).value; sum += v; if (v > maxVal) maxVal = v; });
        for (let k = 0; k < extraJokers; k++) sum += (maxVal + 1 + k);
      }
      return sum;
    };

    // Saf çaprazlar
    const valueMap = new Map<number, RackTile[]>();
    nonJokers.forEach((t) => {
      const v = logical(t).value;
      if (!valueMap.has(v)) valueMap.set(v, []);
      valueMap.get(v)!.push(t);
    });

    for (let v = 13; v >= 1; v--) {
      const candidates = valueMap.get(v) || [];
      const uniqueColorTiles: RackTile[] = [];
      const seenColors = new Set<string>();
      candidates.forEach((t) => {
        if (used.has(t.id)) return;
        const c = logical(t).color;
        if (!seenColors.has(c)) { seenColors.add(c); uniqueColorTiles.push(t); }
      });
      if (uniqueColorTiles.length >= 3) {
        const group = uniqueColorTiles.slice(0, 4);
        group.forEach((t) => used.add(t.id));
        allGroups.push(group);
      }
    }

    // Saf seriler
    const colorOrder: OkeyColor[] = ['yellow', 'blue', 'black', 'red'];
    colorOrder.forEach((color) => {
      const tiles = nonJokers
        .filter((t) => !used.has(t.id) && logical(t).color === color)
        .sort((a, b) => logical(a).value - logical(b).value);
      if (!tiles.length) return;
      let i = 0;
      while (i < tiles.length) {
        const group = [tiles[i]];
        let lastVal = logical(tiles[i]).value;
        let j = i + 1;
        while (j < tiles.length) {
          const next = tiles[j];
          const v = logical(next).value;
          if (v === lastVal) { j++; }
          else if (v === lastVal + 1) { group.push(next); lastVal = v; j++; }
          else break;
        }
        if (group.length >= 3) { group.forEach((t) => used.add(t.id)); allGroups.push(group); }
        i = j;
      }
    });

    interface Candidate { type: 'cross' | 'run'; tiles: RackTile[]; neededJokers: number; score: number; }
    const potentials: Candidate[] = [];
    const remaining = nonJokers.filter((t) => !used.has(t.id));
    const remValueMap = new Map<number, RackTile[]>();
    remaining.forEach((t) => {
      const v = logical(t).value;
      if (!remValueMap.has(v)) remValueMap.set(v, []);
      remValueMap.get(v)!.push(t);
    });

    for (let v = 13; v >= 1; v--) {
      const list = remValueMap.get(v) || [];
      const unique: RackTile[] = [];
      const seen = new Set<string>();
      list.forEach((t) => { const c = logical(t).color; if (!seen.has(c)) { seen.add(c); unique.push(t); } });
      if (unique.length === 2 && freeJokers.length >= 1)
        potentials.push({ type: 'cross', tiles: unique, neededJokers: 1, score: calcScore(unique, 1, 'cross') });
      else if (unique.length === 1 && freeJokers.length >= 2)
        potentials.push({ type: 'cross', tiles: unique, neededJokers: 2, score: calcScore(unique, 2, 'cross') });
    }

    colorOrder.forEach((color) => {
      const tiles = remaining.filter((t) => logical(t).color === color).sort((a, b) => logical(a).value - logical(b).value);
      if (!tiles.length) return;
      for (let i = 0; i < tiles.length; i++) {
        for (let j = i + 1; j < tiles.length; j++) {
          const v1 = logical(tiles[i]).value, v2 = logical(tiles[j]).value;
          if (v2 === v1) continue;
          const diff = v2 - v1;
          if (diff === 1 && freeJokers.length >= 1)
            potentials.push({ type: 'run', tiles: [tiles[i], tiles[j]], neededJokers: 1, score: calcScore([tiles[i], tiles[j]], 1, 'run') });
          else if (diff === 2 && freeJokers.length >= 1)
            potentials.push({ type: 'run', tiles: [tiles[i], tiles[j]], neededJokers: 1, score: v1 + v2 + (v1 + 1) });
          else break;
        }
      }
      if (freeJokers.length >= 2) {
        tiles.forEach((t) => {
          const v = logical(t).value;
          potentials.push({ type: 'run', tiles: [t], neededJokers: 2, score: v + (v + 1) + (v + 2) });
        });
      }
    });

    potentials.sort((a, b) => a.neededJokers !== b.neededJokers ? a.neededJokers - b.neededJokers : b.score - a.score);

    for (const pot of potentials) {
      if (freeJokers.length < pot.neededJokers) continue;
      if (!pot.tiles.every((t) => !used.has(t.id))) continue;
      const group = [...pot.tiles];
      for (let k = 0; k < pot.neededJokers; k++) group.push(freeJokers.shift()!);
      group.forEach((t) => used.add(t.id));
      allGroups.push(group);
    }

    const groupScore = (g: RackTile[]) => g.reduce((s, t) => s + logical(t).value, 0);
    const groupMax = (g: RackTile[]) => g.reduce((m, t) => Math.max(m, logical(t).value), 0);
    allGroups.sort((a, b) => {
      const sa = groupScore(a), sb = groupScore(b);
      if (sa !== sb) return sb - sa;
      return groupMax(b) - groupMax(a);
    });

    const remainingSingles = all.filter((t) => !used.has(t.id));
    let slot = 0;
    const seenInGroups = new Set<number>();

    for (const grp of allGroups) {
      const unique: RackTile[] = [];
      for (const t of grp) { if (seenInGroups.has(t.id)) continue; seenInGroups.add(t.id); unique.push(t); }
      if (!unique.length) continue;

      const grpNonJokers = unique.filter((t) => !this._isRealJoker(t));
      let isSet = false;
      if (grpNonJokers.length > 0) {
        const firstVal = this._getLogicalTile(grpNonJokers[0]).value;
        isSet = grpNonJokers.every((t) => this._getLogicalTile(t).value === firstVal);
      }

      let sortedGrp: RackTile[];
      if (!isSet && grpNonJokers.length > 0) {
        grpNonJokers.sort((a, b) => this._getLogicalTile(a).value - this._getLogicalTile(b).value);
        const jokers = unique.filter((t) => this._isRealJoker(t));
        sortedGrp = [];
        let currentJokerIdx = 0;
        const covered = new Set<number>();
        grpNonJokers.forEach((t) => covered.add(this._getLogicalTile(t).value));
        const minVal = this._getLogicalTile(grpNonJokers[0]).value;
        const maxVal = this._getLogicalTile(grpNonJokers[grpNonJokers.length - 1]).value;
        for (let v = minVal; v <= maxVal; v++) {
          if (covered.has(v)) {
            const t = grpNonJokers.find((x) => this._getLogicalTile(x).value === v);
            if (t) sortedGrp.push(t);
          } else if (currentJokerIdx < jokers.length) {
            sortedGrp.push(jokers[currentJokerIdx++]);
          }
        }
        let localMin = minVal, localMax = maxVal;
        while (currentJokerIdx < jokers.length) {
          const j = jokers[currentJokerIdx++];
          const canPrepend = localMin > 1, canAppend = localMax < 13;
          if (canPrepend && canAppend) {
            if (localMax + 1 > localMin - 1) { sortedGrp.push(j); localMax++; }
            else { sortedGrp.unshift(j); localMin--; }
          } else if (canPrepend) { sortedGrp.unshift(j); localMin--; }
          else if (canAppend) { sortedGrp.push(j); localMax++; }
          else sortedGrp.push(j);
        }
      } else {
        sortedGrp = unique.sort((a, b) => this._getLogicalTile(a).value - this._getLogicalTile(b).value);
      }

      const len = sortedGrp.length;
      const currentCol = slot % RACK_COLS;
      const remainingCols = RACK_COLS - currentCol;
      const neededCols = len + 1;
      if (currentCol !== 0 && neededCols > remainingCols) slot += remainingCols;
      for (const t of sortedGrp) t.slotIndex = slot++;
      slot++;
    }

    const sortedTail = sortTiles(remainingSingles);
    for (const t of sortedTail) t.slotIndex = slot++;

    this.renderTiles();
    this.updateRackInfo();
  }

  autoArrangePairs() {
    if (!this.tiles.length) return;
    const all = this.tiles as RackTile[];
    const realJokers = all.filter((t) => this._isRealJoker(t));
    const fakeJokers = all.filter((t) => t.isFakeOkey);
    const normalTiles = all.filter((t) => !this._isRealJoker(t) && !t.isFakeOkey && t.color !== 'joker');
    const otherSpecials = all.filter((t) => !this._isRealJoker(t) && !t.isFakeOkey && t.color === 'joker');

    const colorOrder: OkeyColor[] = ['yellow', 'blue', 'black', 'red'];
    const groups: RackTile[][] = [];
    const usedIds = new Set<number>();

    for (let value = 13; value >= 1; value--) {
      for (const color of colorOrder) {
        const sameTiles = normalTiles.filter((t) => t.value === value && t.color === color && !usedIds.has(t.id));
        if (sameTiles.length >= 2) {
          const pair = sameTiles.slice(0, 2);
          pair.forEach((t) => usedIds.add(t.id));
          groups.push(pair);
        }
      }
    }

    const jokersForPairs = [...realJokers];
    while (jokersForPairs.length) {
      const candidates = normalTiles.filter((t) => !usedIds.has(t.id));
      if (!candidates.length) break;
      let best = candidates[0];
      for (const t of candidates) if (t.value > best.value) best = t;
      const joker = jokersForPairs.shift()!;
      usedIds.add(best.id); usedIds.add(joker.id);
      groups.push([best, joker]);
    }

    const unusedFake = fakeJokers.filter((t) => !usedIds.has(t.id));
    for (let i = 0; i + 1 < unusedFake.length; i += 2) {
      const g = [unusedFake[i], unusedFake[i + 1]];
      g.forEach((t) => usedIds.add(t.id));
      groups.push(g);
    }

    if (!groups.length) {
      const ordered = sortTiles(all);
      ordered.forEach((t, idx) => (t.slotIndex = idx));
      this.renderTiles();
      this.updateRackInfo();
      return;
    }

    const remainingNormals = normalTiles.filter((t) => !usedIds.has(t.id));
    const remainingSpecials = [...realJokers, ...fakeJokers, ...otherSpecials].filter((t) => !usedIds.has(t.id));
    const tail = sortTiles<RackTile>([...remainingNormals, ...remainingSpecials]);

    let slot = 0;
    for (const grp of groups) {
      const groupLen = grp.length;
      const currentCol = slot % RACK_COLS;
      const remainingCols = RACK_COLS - currentCol;
      const neededCols = groupLen + 1;
      if (currentCol !== 0 && neededCols > remainingCols) slot += remainingCols;
      for (const tile of grp) { tile.slotIndex = slot; slot++; }
      slot++;
    }

    for (const tile of tail) { tile.slotIndex = slot; slot++; }
    this.renderTiles();
    this.updateRackInfo();
  }
}
