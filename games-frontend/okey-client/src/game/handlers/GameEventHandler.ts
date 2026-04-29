import type { OkeyTile } from '../okeyLogic';
import type { NetworkManager } from '../NetworkManager';
import type { TurnManager } from '../managers/TurnManager';
import type { RackManager } from '../managers/RackManager';
import type { BoardRenderer } from '../managers/BoardRenderer';
import type { PlayerUI } from '../managers/PlayerUI';
import type { DiscardManager } from '../managers/DiscardManager';
import type { SoundManager } from '../managers/SoundManager';
import type { ActionButtons } from '../managers/ActionButtons';
import { GameResultOverlay } from '../ui/GameResultOverlay';
import { EMOJI_SET } from '../ui/ChatPanel';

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

// Use import from RackManager for full type compatibility
import type { RackTile } from '../managers/RackManager';

export interface GameEventHandlerConfig {
  scene: Phaser.Scene;

  // State getters/setters
  getPlayers: () => PlayerState[];
  setPlayers: (players: PlayerState[]) => void;
  getMyPlayerIndex: () => number;
  setMyPlayerIndex: (index: number) => void;
  getRoomId: () => string;
  setRoomId: (id: string) => void;
  getJokerColor: () => string;
  getJokerValue: () => number;
  setJokerColor: (c: string) => void;
  setJokerValue: (v: number) => void;
  getCurrentRoomSettings: () => any;
  setCurrentRoomSettings: (s: any) => void;
  getCurrentDeckCount: () => number;
  setCurrentDeckCount: (n: number) => void;
  getIsGameActive: () => boolean;
  setIsGameActive: (v: boolean) => void;
  getRackScale: () => number;
  getRackY: () => number;
  getUiScale: () => number;
  getCurrentMaxSeriesValue: () => number;
  setCurrentMaxSeriesValue: (v: number) => void;
  getCurrentMaxPairCount: () => number;
  setCurrentMaxPairCount: (v: number) => void;

  // Tile access (delegates to rackManager but scene exposes them)
  getTiles: () => RackTile[];
  setTiles: (tiles: RackTile[]) => void;
  getPendingDrawSlot: () => number;
  setPendingDrawSlot: (v: number) => void;
  getPendingPickDropSlot: () => number;
  setPendingPickDropSlot: (v: number) => void;

  // Managers (passed directly)
  turnManager: TurnManager;
  rackManager: RackManager;
  boardRenderer: BoardRenderer;
  playerUI: PlayerUI;
  discardManager: DiscardManager;
  soundManager: SoundManager;
  actionButtons: ActionButtons;
  getNetwork: () => NetworkManager;

  // Callbacks for UI / actions
  showToast: (msg: string, type?: string) => void;
  leaveRoom: () => void;
  getInitialNetwork: () => NetworkManager | undefined;
  clearTable: () => void;
  updateModeLabels: () => void;
  updateSkipOpenButtonVisibility: () => void;
  updateFoldedInfoLabel: () => void;
  updateDeckCountUI: () => void;
  renderTiles: () => void;
  createInitialRackTiles: (hand: OkeyTile[]) => void;
  checkProcessableTiles: () => void;
  findRackSets: () => { sets: RackTile[][]; totalScore: number };
  detectPairsForOpen: () => RackTile[][];
  animateTileToBoard: (tile: RackTile, targetX: number, targetY: number) => void;
  showRestartTimer: (seconds: number) => void;
  getResultOverlay: () => GameResultOverlay | null;
  setResultOverlay: (o: GameResultOverlay | null) => void;
  getRoundEndContainer: () => Phaser.GameObjects.Container | undefined;
  getCountdownOverlay: () => { hide: () => void };
  getWaitingText: () => Phaser.GameObjects.Container | undefined;
  setWaitingText: (v: Phaser.GameObjects.Container | undefined) => void;
  getActiveDeckDragCont: () => Phaser.GameObjects.Container | null;
  setActiveDeckDragCont: (v: Phaser.GameObjects.Container | null) => void;
  getChatPanel: () => { setMyPlayerIndex: (i: number) => void; append: (d: any) => void; isVisible: () => boolean } | undefined;
  getChatBubbles: () => { show: (idx: number, msg: string, dur: number) => void } | undefined;
  incrementChatUnread: () => void;
  colorToHex: (color: string) => number;
  // Folded mode
  openSeries: (roomId: string, sets: RackTile[][], userId?: string) => void;
  openPairs: (roomId: string, pairs: RackTile[][]) => void;
  MAIN_COLS: number;
  DOUBLE_ROWS: number;
}

/**
 * GameEventHandler — tüm WebSocket sunucu event yanıt methodlarını barındırır.
 * Okey101Scene'den ayırılmış, saf UI/state güncelleme mantığı.
 */
export class GameEventHandler {
  private readonly scene: Phaser.Scene;
  private readonly cfg: GameEventHandlerConfig;

  constructor(config: GameEventHandlerConfig) {
    this.scene = config.scene;
    this.cfg = config;
  }

  // ── Convenience accessors ──────────────────────────────────────────────────

  private get players(): PlayerState[] { return this.cfg.getPlayers(); }
  private set players(v: PlayerState[]) { this.cfg.setPlayers(v); }
  private get myPlayerIndex(): number { return this.cfg.getMyPlayerIndex(); }
  private get turnManager(): TurnManager { return this.cfg.turnManager; }
  private get rackManager(): RackManager { return this.cfg.rackManager; }
  private get boardRenderer(): BoardRenderer { return this.cfg.boardRenderer; }
  private get playerUI(): PlayerUI { return this.cfg.playerUI; }
  private get discardManager(): DiscardManager { return this.cfg.discardManager; }
  private get soundManager(): SoundManager { return this.cfg.soundManager; }
  private get network(): NetworkManager { return this.cfg.getNetwork(); }
  private get tiles(): RackTile[] { return this.cfg.getTiles(); }
  private set tiles(v: RackTile[]) { this.cfg.setTiles(v); }
  private get tileContainerGroup(): Phaser.GameObjects.Group { return this.rackManager?.tileContainerGroup; }

  // ── Public handle* methods ─────────────────────────────────────────────────

  handleTileProcessed(data: any) {
    console.log("Tile Processed:", data);
    const { playerIndex, processedTileId, targetPlayerId, targetSetIndex, newSet } = data;

    const targetPlayer = this.players.find(p => p.id === targetPlayerId);
    if (targetPlayer) {
      targetPlayer.openedSets[targetSetIndex] = newSet;
    }

    if (playerIndex === this.players.findIndex(p => p.id === this.network.socket.id)) {
      const idx = this.tiles.findIndex(t => t.id === processedTileId);
      if (idx !== -1) {
        const tilesCopy = [...this.tiles];
        const [removed] = tilesCopy.splice(idx, 1);
        if (removed.container) removed.container.destroy();
        this.tiles = tilesCopy;
        this.cfg.renderTiles();
      }
    }
    this.cfg.checkProcessableTiles();
    this.soundManager.playPick();
  }

  handlePlayerDrew(data: any) {
    const { playerIndex, deckCount } = data;
    console.log(`HandlePlayerDrew: Player ${playerIndex} drew. New DeckCount: ${deckCount}`);

    if (deckCount !== undefined) {
      this.cfg.setCurrentDeckCount(deckCount);
    } else {
      if (this.cfg.getCurrentDeckCount() > 0) {
        this.cfg.setCurrentDeckCount(this.cfg.getCurrentDeckCount() - 1);
      }
    }
    this.cfg.updateDeckCountUI();

    if (Number(playerIndex) !== Number(this.myPlayerIndex)) {
      this.soundManager.playPick();
      this.playerUI.animateDeckToPlayer(playerIndex, this.boardRenderer.deckContainer ?? null);
    }
    this.cfg.checkProcessableTiles();
  }

  handleDrawSuccess(data: any) {
    const { tile, deckCount } = data;
    console.log("HandleDrawSuccess Data:", data);

    if (deckCount !== undefined) {
      this.cfg.setCurrentDeckCount(deckCount);
    } else {
      if (this.cfg.getCurrentDeckCount() > 0) {
        this.cfg.setCurrentDeckCount(this.cfg.getCurrentDeckCount() - 1);
      }
    }
    this.cfg.updateDeckCountUI();

    this.boardRenderer.updateDeckPulse(
      this.turnManager?.currentPlayerIndex === this.myPlayerIndex,
      !!this.turnManager?.hasDrawnThisTurn,
    );

    this.turnManager.hasDrawnThisTurn = true;

    if (tile) {
      const newTile: any = { ...tile, slotIndex: -1, container: null };
      let targetSlot = -1;

      const pendingDrawSlot = this.cfg.getPendingDrawSlot();
      if (pendingDrawSlot !== undefined && pendingDrawSlot !== -1) {
        targetSlot = pendingDrawSlot;
        this.cfg.setPendingDrawSlot(-1);

        const existing = this.tiles.find(t => t.slotIndex === targetSlot);
        if (existing) {
          const used = new Set(this.tiles.map(t => t.slotIndex));
          let free = 0;
          while (used.has(free)) free++;
          existing.slotIndex = free;
        }
      } else {
        const usedSlots = new Set(this.tiles.map(t => t.slotIndex));
        let free = 0;
        while (usedSlots.has(free)) free++;
        targetSlot = free;
      }

      console.log("HandleDrawSuccess: Assigning new tile to slot", targetSlot, newTile);
      newTile.slotIndex = targetSlot;
      this.tiles.push(newTile);

      this.cfg.renderTiles();
      this.cfg.checkProcessableTiles();
    } else {
      console.error("HandleDrawSuccess: Error - No tile data received!");
    }
  }

  handlePlayerOpenedSeries(data: any) {
    const { playerIndex, sets } = data;
    console.log(`Player ${playerIndex} opened series`, sets);

    if (typeof data.maxSeriesOpenValue === 'number') {
      this.cfg.setCurrentMaxSeriesValue(data.maxSeriesOpenValue);
    }
    this.cfg.updateFoldedInfoLabel();
    this.cfg.updateSkipOpenButtonVisibility();

    for (const set of sets) {
      let board = this.boardRenderer.nextSeriesBoardRow.board;
      let row = this.boardRenderer.nextSeriesBoardRow.row;

      if (board >= this.boardRenderer.mainBoardCenters.length) break;

      if (row >= this.cfg.MAIN_COLS) {
        board++;
        row = 0;
        if (board >= this.boardRenderer.mainBoardCenters.length) break;
        this.boardRenderer.nextSeriesBoardRow = { board, row };
      }

      const placement = this.boardRenderer.calculateSetPlacement(set);
      const startCol = placement.startCol;

      this.boardRenderer.placedSets.push({ playerIndex, tiles: set, board, row, startCol });

      set.forEach((tile: OkeyTile, i: number) => {
        const col = startCol + i;
        if (col >= 0 && col < this.cfg.MAIN_COLS) {
          const pos = this.boardRenderer.getMainCellPos(board, row, col, true);
          const tileCont = this.boardRenderer.createBoardTile(tile, pos.x, pos.y);
          this.boardRenderer.boardContainer.add(tileCont);
          tileCont.setScale(0);
          tileCont.setAlpha(0);
          this.scene.tweens.add({
            targets: tileCont,
            scale: 1,
            alpha: 1,
            duration: 260,
            delay: i * 80,
            ease: 'Back.Out',
          });
        }
      });

      this.boardRenderer.nextSeriesBoardRow.row++;
      if (this.boardRenderer.nextSeriesBoardRow.row >= this.cfg.MAIN_COLS) {
        this.boardRenderer.nextSeriesBoardRow.row = 0;
        this.boardRenderer.nextSeriesBoardRow.board++;
      }
    }

    if (playerIndex === this.myPlayerIndex) {
      this.players[this.myPlayerIndex].hasOpenedSeries = true;
      const openedIds = new Set<number>();
      sets.flat().forEach((t: any) => openedIds.add(t.id));

      const myTilesRemoved = this.tiles.filter(t => openedIds.has(t.id));
      if (myTilesRemoved.length > 0) {
        this.tiles = this.tiles.filter(t => !openedIds.has(t.id));
        this.cfg.renderTiles();
        if (this.players[this.myPlayerIndex]) {
          this.players[this.myPlayerIndex].hand = this.players[this.myPlayerIndex].hand.filter(t => !openedIds.has(t.id));
          this.players[this.myPlayerIndex].pickedTileId = undefined;
        }
        this.soundManager.playElAcma();
      }
    }
  }

  handlePlayerOpenedPairs(data: any) {
    this.cfg.updateSkipOpenButtonVisibility();
    const { playerIndex, pairs } = data;
    console.log(`Player ${playerIndex} opened pairs`, pairs);

    if (this.players[playerIndex] && data.score !== undefined) {
      this.players[playerIndex].score = data.score;
    }

    if (typeof data.maxPairOpenCount === 'number') {
      this.cfg.setCurrentMaxPairCount(data.maxPairOpenCount);
    }
    this.cfg.updateFoldedInfoLabel();

    for (const pair of pairs) {
      let { board, row } = this.boardRenderer.nextPairBoardSlot;

      if (board >= this.boardRenderer.doubleBoardCenters.length) break;

      if (row >= this.cfg.DOUBLE_ROWS) {
        board++;
        row = 0;
        if (board >= this.boardRenderer.doubleBoardCenters.length) break;
        this.boardRenderer.nextPairBoardSlot = { board, row };
      }

      const pos1 = this.boardRenderer.getDoubleCellPos(board, row, 0, true);
      const pos2 = this.boardRenderer.getDoubleCellPos(board, row, 1, true);

      const t1 = pair[0] as OkeyTile;
      const t2 = pair[1] as OkeyTile;

      this.boardRenderer.placedPairs.push({ playerIndex, tiles: [t1, t2], board, row });

      const c1 = this.boardRenderer.createBoardTile(t1, pos1.x, pos1.y);
      const c2 = this.boardRenderer.createBoardTile(t2, pos2.x, pos2.y);
      this.boardRenderer.boardContainer.add([c1, c2]);

      [c1, c2].forEach((c, i) => {
        c.setScale(0);
        c.setAlpha(0);
        this.scene.tweens.add({
          targets: c, scale: 1, alpha: 1,
          duration: 260, delay: i * 100,
          ease: 'Back.Out',
        });
      });

      this.boardRenderer.nextPairBoardSlot.row++;
    }

    if (playerIndex === this.myPlayerIndex) {
      this.players[this.myPlayerIndex].hasOpenedPairs = true;
      const openedIds = new Set<number>();
      pairs.flat().forEach((t: any) => openedIds.add(t.id));

      const myTilesRemoved = this.tiles.filter(t => openedIds.has(t.id));
      if (myTilesRemoved.length > 0) {
        this.tiles = this.tiles.filter(t => !openedIds.has(t.id));
        this.cfg.renderTiles();
        if (this.players[this.myPlayerIndex]) {
          this.players[this.myPlayerIndex].hand = this.players[this.myPlayerIndex].hand.filter(t => !openedIds.has(t.id));
        }
      }
      this.soundManager.playElAcma();
    }
  }

  handlePlayerDiscarded(data: any) {
    const { playerIndex, discardedTile, nextTurnIndex, okeyDiscarded } = data;
    console.log(`Player ${playerIndex} discarded`, discardedTile);

    this.turnManager.startTurn(nextTurnIndex);
    this.playerUI.updateActiveCardPulse(nextTurnIndex);
    this.cfg.updateSkipOpenButtonVisibility();
    this.boardRenderer.updateDeckPulse(
      this.turnManager?.currentPlayerIndex === this.myPlayerIndex,
      !!this.turnManager?.hasDrawnThisTurn,
    );

    if (playerIndex === this.myPlayerIndex && discardedTile?.id !== undefined) {
      const beforeLen = this.tiles.length;
      this.tiles = this.tiles.filter(t => t.id !== discardedTile.id);
      if (this.tiles.length !== beforeLen) {
        this.cfg.renderTiles();
      }
    }

    let sourcePos: { x: number; y: number } | undefined;
    if (playerIndex === this.myPlayerIndex) {
      sourcePos = { x: this.scene.scale.width / 2, y: this.cfg.getRackY() - 40 };
    } else {
      const card = this.playerUI.containers[playerIndex];
      if (card) sourcePos = { x: card.x, y: card.y };
    }
    this.discardManager.showForPlayer(playerIndex, discardedTile, this.cfg.getRackScale(), sourcePos);

    if (playerIndex !== this.myPlayerIndex) {
      this.soundManager.playDraw();
    }

    if (okeyDiscarded) {
      const pName = this.players[playerIndex] ? this.players[playerIndex].name : `Oyuncu ${playerIndex + 1}`;
      this.cfg.showToast(`${pName} OKEY attı! Ceza uygulandı. 😱`, "error");
      this.soundManager.playDraw();
    }

    if (playerIndex === this.myPlayerIndex) {
      const existingIdx = this.tiles.findIndex(t => t.id === discardedTile.id);
      if (existingIdx !== -1) {
        const tilesCopy = [...this.tiles];
        tilesCopy.splice(existingIdx, 1);
        this.tiles = tilesCopy;
        this.cfg.renderTiles();
      }
    }
  }

  handleGameStarted(data: any) {
    try {
      console.log("GAME STARTED data:", data);

      this.cfg.getCountdownOverlay()?.hide();

      const existingOverlay = this.cfg.getResultOverlay();
      if (existingOverlay) {
        existingOverlay.hide();
        this.cfg.setResultOverlay(null);
      }
      this.cfg.clearTable();

      this.turnManager.hasDrawnThisTurn = false;

      this.cfg.setCurrentMaxSeriesValue(0);
      this.cfg.setCurrentMaxPairCount(0);

      if (data.settings) {
        this.cfg.setCurrentRoomSettings(data.settings);
        this.cfg.updateModeLabels();
      }

      const waitingText = this.cfg.getWaitingText();
      if (waitingText) {
        console.log("Destroying waiting text...");
        waitingText.destroy();
        this.cfg.setWaitingText(undefined);
      }

      this.boardRenderer.clearBoardTiles();

      const activeDeckDragCont = this.cfg.getActiveDeckDragCont();
      if (activeDeckDragCont) {
        activeDeckDragCont.destroy();
        this.cfg.setActiveDeckDragCont(null);
      }
      this.cfg.setPendingDrawSlot(-1);

      if (data.roomId) {
        this.cfg.setRoomId(data.roomId);
        console.log(`[handleGameStarted] roomId set: ${data.roomId}`);
      }

      if (data.settings) {
        this.cfg.setCurrentRoomSettings(data.settings);
      }

      this.cfg.updateModeLabels();

      const newPlayers: PlayerState[] = data.players.map((p: any) => {
        if (!p) return {
          id: "empty", userId: "", name: "Boş Koltuk", isBot: false,
          hand: [], openedSets: [], openedPairs: [], score: 0, chips: 0,
          hasOpenedSeries: false, hasOpenedPairs: false,
        };
        return {
          id: p.id,
          userId: p.userId,
          name: p.name,
          isBot: p.isBot,
          hand: p.hand || [],
          openedSets: [],
          openedPairs: [],
          score: p.score,
          chips: p.chips || 0,
          hasOpenedSeries: false,
          hasOpenedPairs: false,
        };
      });
      this.cfg.setPlayers(newPlayers);

      // Resolve myPlayerIndex — multi-layer fallback
      let resolvedIndex = -1;

      if (this.network.userId) {
        resolvedIndex = newPlayers.findIndex(p => p.userId === this.network.userId);
        if (resolvedIndex !== -1) {
          console.log(`[myIndex] Resolved via userId '${this.network.userId}' → slot ${resolvedIndex}`);
        }
      }

      if (resolvedIndex === -1 && this.network?.socket?.id) {
        resolvedIndex = newPlayers.findIndex(p => p.id === this.network.socket.id);
        if (resolvedIndex !== -1) {
          console.log(`[myIndex] Resolved via socket.id → slot ${resolvedIndex}`);
        }
      }

      if (resolvedIndex === -1 && typeof data.myPlayerIndex === 'number') {
        resolvedIndex = data.myPlayerIndex;
        console.log(`[myIndex] Resolved via data.myPlayerIndex → slot ${resolvedIndex}`);
      }

      if (resolvedIndex !== -1) {
        this.cfg.setMyPlayerIndex(resolvedIndex);
      } else {
        console.warn(`[myIndex] FAILED to resolve — keeping previous ${this.myPlayerIndex}`);
      }

      console.log(`Final My Player Index: ${this.myPlayerIndex} (userId=${this.network.userId}, socketId=${this.network.socket?.id})`);

      if (data.deckCount !== undefined) {
        this.cfg.setCurrentDeckCount(data.deckCount);
      } else {
        this.cfg.setCurrentDeckCount(21);
      }

      if (this.boardRenderer.deckCountText) {
        this.boardRenderer.deckCountText.setText(String(this.cfg.getCurrentDeckCount()));
      }

      this.boardRenderer.refreshIndicatorTile(data.indicator);

      if (data.indicator) {
        this.cfg.setJokerColor(data.indicator.color);
        if (data.indicator.value === 13) {
          this.cfg.setJokerValue(1);
        } else {
          this.cfg.setJokerValue(data.indicator.value + 1);
        }
        this.boardRenderer.setJokerInfo(this.cfg.getJokerColor() as any, this.cfg.getJokerValue());
        console.log(`Setting Real Joker: ${this.cfg.getJokerColor()} ${this.cfg.getJokerValue()} (Indicator: ${data.indicator.color} ${data.indicator.value})`);
      }
      console.log("Deck Count:", data.deckCount);

      const resolvedPlayers = this.cfg.getPlayers();
      const me = resolvedPlayers[this.myPlayerIndex];
      console.log("ME object:", me);
      if (me && me.hand.length > 0) {
        console.log("Rendering Hand with tiles:", me.hand.length);
        this.cfg.setTiles([]);
        this.tileContainerGroup.clear(true, true);
        this.cfg.createInitialRackTiles(me.hand);
        this.cfg.renderTiles();
      } else {
        console.warn("ME hand is empty or missing!", me);
      }

      const rackY = this.cfg.getRackY();
      const uiScale = this.cfg.getUiScale();
      const rackScale = this.cfg.getRackScale();
      this.playerUI.draw(
        this.scene.cameras.main.centerX,
        this.scene.cameras.main.centerY,
        rackY,
        resolvedPlayers,
        uiScale,
        rackScale,
      );

      if (this.boardRenderer.roundIndicatorText) {
        const cur = data.currentRound || 1;
        const total = data.totalRounds || (data.settings ? data.settings.totalRounds : 1);
        this.boardRenderer.roundIndicatorText.setText(`${cur}/${total} El`);
      }

      if ((data as any).discardPiles) {
        this.discardManager.restoreFromState((data as any).discardPiles, rackScale);
      }

      const activeTurnIndex = data.turnIndex ?? 0;
      this.turnManager.startTurn(activeTurnIndex);
      this.playerUI.updateActiveCardPulse(activeTurnIndex);

      const myPlayer = data.players?.[this.myPlayerIndex];
      const myHandCount = typeof myPlayer?.handCount === 'number' ? myPlayer.handCount : 0;
      if (
        activeTurnIndex === this.myPlayerIndex &&
        myHandCount >= 22 &&
        !this.turnManager.hasDrawnThisTurn
      ) {
        this.turnManager.hasDrawnThisTurn = true;
        console.log(`[Dealer] myPlayerIndex=${this.myPlayerIndex} handCount=${myHandCount} — hasDrawnThisTurn preset`);
      }

      this.cfg.updateSkipOpenButtonVisibility();
      this.boardRenderer.updateDeckPulse(
        this.turnManager?.currentPlayerIndex === this.myPlayerIndex,
        !!this.turnManager?.hasDrawnThisTurn,
      );
    } catch (err) {
      console.error("CRITICAL ERROR IN handleGameStarted:", err);
      this.cfg.showToast("Oyun başlatılırken hata oluştu!", "error");
    }
  }

  handleRoundEnded(data: any) {
    console.log("Showing Round End Scoreboard", data);

    const roundEndCont = this.cfg.getRoundEndContainer();
    if (roundEndCont) roundEndCont.destroy();

    if (!this.cfg.getResultOverlay()) {
      const overlay = new GameResultOverlay(
        () => {
          if (data.gameOver) {
            if (overlay) {
              overlay.startRestartSequence(5, () => {
                this.cfg.getInitialNetwork()?.socket?.emit('startGame', { roomId: this.cfg.getRoomId() });
              });
            }
          } else {
            if (overlay) overlay.hide();
          }
        },
        () => {
          this.cfg.leaveRoom();
        },
      );
      this.cfg.setResultOverlay(overlay);
    }

    const myPlayer = this.cfg.getPlayers()[this.myPlayerIndex];
    const balance = myPlayer ? myPlayer.chips : 0;
    const minBet = 100;
    const entryFee = data.entryFee || this.cfg.getCurrentRoomSettings()?.entryFee || minBet;

    let amIWinner = false;
    if (data.winnerIndices && data.winnerIndices.length > 0) {
      amIWinner = data.winnerIndices.includes(this.myPlayerIndex);
    } else {
      amIWinner = data.winnerIndex === this.myPlayerIndex;
    }

    const myPrize = amIWinner ? (data.prizeWon || 0) : 0;

    this.cfg.getResultOverlay()!.show({
      scoresTable: data.scoresTable || [],
      winnerIndex: data.winnerIndex,
      winnerIndices: data.winnerIndices,
      reason: data.reason,
      gameOver: data.gameOver,
      currentRound: data.currentRound,
      totalRounds: data.totalRounds,
      userBalance: balance,
      minBet,
      isCoop: this.cfg.getCurrentRoomSettings()?.isCoop,
      myPlayerIndex: this.myPlayerIndex,
      entryFee,
      prizeWon: myPrize,
    });
  }

  handlePlayerPickedDiscard(data: { playerIndex: number; tile: OkeyTile }) {
    const { playerIndex, tile } = data;
    console.log(`Player ${playerIndex} picked discard tile:`, tile);

    const players = this.cfg.getPlayers();
    const player = players[playerIndex];
    if (player) {
      player.pickedTileId = tile.id;

      if (playerIndex === this.myPlayerIndex) {
        const inHand = player.hand.find(t => t.id === tile.id);
        if (!inHand) player.hand.push(tile);

        const exists = this.tiles.find((t: any) => t.id === tile.id);
        if (!exists) {
          const usedSlots = new Set(this.tiles.map((t: any) => t.slotIndex));
          const maxSlots = 28;
          let targetSlot = -1;

          const pendingPickDropSlot = this.cfg.getPendingPickDropSlot();
          if (pendingPickDropSlot !== -1 && !usedSlots.has(pendingPickDropSlot)) {
            targetSlot = pendingPickDropSlot;
          } else {
            for (let i = 0; i < maxSlots; i++) {
              if (!usedSlots.has(i)) { targetSlot = i; break; }
            }
            if (targetSlot === -1) targetSlot = this.tiles.length;
          }
          this.cfg.setPendingPickDropSlot(-1);

          const rackTile: any = { ...tile, slotIndex: targetSlot, container: null };
          this.tiles.push(rackTile);
        }

        this.turnManager.hasDrawnThisTurn = true;
        this.boardRenderer.updateDeckPulse(
          this.turnManager?.currentPlayerIndex === this.myPlayerIndex,
          !!this.turnManager?.hasDrawnThisTurn,
        );

        this.cfg.renderTiles();
        this.cfg.showToast("Taşı aldınız! Bu taşı seri veya çift açılışında kullanmalısınız.", "info");
        this.soundManager.playPick();
      } else {
        this.cfg.showToast(`Oyuncu ${playerIndex + 1} yandaki taşı aldı!`, "info");
        this.soundManager.playPick();
        this.playerUI.animatePickToPlayer(playerIndex, tile, this.discardManager.discardPositions);
      }
    }

    this.discardManager.clearForPick(playerIndex);
  }

  handlePlayerRevertedDiscard(data: { playerIndex: number; penalty: number; tile: OkeyTile; autoReverted?: boolean }) {
    const { playerIndex, penalty, tile, autoReverted } = data;
    console.log(`Player ${playerIndex} reverted discard. Penalty: ${penalty}${autoReverted ? ' (auto)' : ''}`);

    const players = this.cfg.getPlayers();
    const player = players[playerIndex];
    if (player) {
      player.pickedTileId = undefined;

      if (playerIndex === this.myPlayerIndex) {
        if (autoReverted) {
          this.cfg.showToast(`Süre doldu — yandan aldığınız taş otomatik geri bırakıldı.`, "info");
        } else {
          this.cfg.showToast(`Taşı geri bıraktınız — şimdi desteden taş çekin.`, "info");
        }
        const tilesCopy = [...this.tiles];
        const idx = tilesCopy.findIndex(t => t.id === tile.id);
        if (idx !== -1) {
          tilesCopy.splice(idx, 1);
          this.tiles = tilesCopy;
          this.cfg.renderTiles();
        }
        this.turnManager.hasDrawnThisTurn = false;
        this.boardRenderer.updateDeckPulse(
          this.turnManager?.currentPlayerIndex === this.myPlayerIndex,
          !!this.turnManager?.hasDrawnThisTurn,
        );
      } else {
        if (autoReverted) {
          this.cfg.showToast(`Oyuncu ${playerIndex + 1} süresi doldu, taş otomatik geri bırakıldı.`, "info");
        } else {
          this.cfg.showToast(`Oyuncu ${playerIndex + 1} taşı geri bıraktı`, "info");
        }
      }

      this.discardManager.restoreAfterRevert(playerIndex, tile);
    }
  }

  handlePlayerTookBack(data: { playerIndex: number; penalty: number; handSize: number }) {
    const { playerIndex, penalty } = data;
    const players = this.cfg.getPlayers();
    const player = players[playerIndex];
    if (player) {
      player.openedSets = [];
      player.openedPairs = [];
      player.hasOpenedSeries = false;
      player.hasOpenedPairs = false;
    }

    const remainingSets = this.boardRenderer.placedSets.filter(e => e.playerIndex !== playerIndex);
    const remainingPairs = this.boardRenderer.placedPairs.filter(e => e.playerIndex !== playerIndex);

    this.boardRenderer.clearBoardTiles();

    this.boardRenderer.placedSets = remainingSets;
    this.boardRenderer.placedPairs = remainingPairs;

    let maxSeriesRow = -1;
    this.boardRenderer.placedSets.forEach(s => { if (s.board === 0 && s.row > maxSeriesRow) maxSeriesRow = s.row; });
    this.boardRenderer.nextSeriesBoardRow = { board: 0, row: maxSeriesRow + 1 };
    let maxPairRow = -1;
    this.boardRenderer.placedPairs.forEach(p => { if (p.board === 0 && p.row > maxPairRow) maxPairRow = p.row; });
    this.boardRenderer.nextPairBoardSlot = { board: 0, row: maxPairRow + 1 };

    this.boardRenderer.rerenderPlacedBoardItems();

    if (playerIndex === this.myPlayerIndex) {
      this.cfg.showToast(`Elinizi geri topladınız. Ceza: +${penalty} puan`, 'error');
    } else {
      const name = player ? player.name : `Oyuncu ${playerIndex + 1}`;
      this.cfg.showToast(`${name} elini geri topladı (+${penalty} ceza)`, 'info');
    }
  }

  handleNewEmoji(data: { playerIndex: number; emojiId: number }) {
    if (!data || typeof data.playerIndex !== 'number') return;
    const emoji = EMOJI_SET[data.emojiId];
    if (!emoji) return;

    const card = this.playerUI.containers[data.playerIndex];
    if (!card) return;

    const anchor = this.playerUI.getChatBubbleAnchor(data.playerIndex);
    const x = anchor ? anchor.x : card.x;
    const y = anchor ? anchor.y : card.y - 60;

    const txt = (this.scene as Phaser.Scene & { add: Phaser.GameObjects.GameObjectFactory }).add.text(x, y, emoji, {
      fontSize: '48px',
      fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", system-ui',
    }).setOrigin(0.5);
    txt.setDepth(9999);
    txt.setScale(0);

    this.scene.tweens.add({
      targets: txt,
      scale: { from: 0, to: 1.2 },
      duration: 260,
      ease: 'Back.Out',
      onComplete: () => {
        this.scene.tweens.add({
          targets: txt,
          scale: 1,
          y: y - 30,
          alpha: { from: 1, to: 0 },
          duration: 1800,
          delay: 500,
          ease: 'Quadratic.Out',
          onComplete: () => txt.destroy(),
        });
      },
    });
  }

  handleHintResponse(data: {
    suggestedTileIds: number[];
    suggestedType: 'series' | 'pairs';
    score: number;
  }) {
    if (!data?.suggestedTileIds?.length) {
      this.cfg.showToast('Henüz uygun bir kombinasyon yok.', 'info');
      return;
    }

    const ids = new Set(data.suggestedTileIds);
    this.tiles.forEach(t => {
      if (!t.container || !ids.has(t.id)) return;
      const body = t.container.getAt(0) as Phaser.GameObjects.Rectangle;
      if (!body) return;
      const prevStroke = body.strokeColor;
      const prevWidth = body.strokeAlpha ? (body as any).lineWidth : 1;
      body.setStrokeStyle(3, 0xfbbf24, 1);
      this.scene.time.delayedCall(3000, () => {
        try { body.setStrokeStyle(prevWidth || 1, prevStroke || 0x000000, 1); } catch {}
      });
    });

    const label = data.suggestedType === 'series'
      ? `Önerilen: Seri ${data.score} puan`
      : `Önerilen: ${data.score} çift`;
    this.cfg.showToast(label, 'info');
  }

  handlePlayerUndidProcess(data: {
    playerIndex: number;
    tileId: number;
    tile: OkeyTile;
    targetPlayerId: string;
    targetSetIndex: number;
    newSet: OkeyTile[];
  }) {
    const { playerIndex, targetPlayerId, targetSetIndex, newSet } = data;

    const players = this.cfg.getPlayers();
    const targetPlayer = players.find(p => p.id === targetPlayerId);
    if (targetPlayer) {
      targetPlayer.openedSets[targetSetIndex] = newSet;
    }

    const targetPlayerServerIdx = players.findIndex(p => p.id === targetPlayerId);
    const updatedSets = this.boardRenderer.placedSets.map((e) => {
      if (e.playerIndex === targetPlayerServerIdx && e.tiles.length === newSet.length + 1) {
        return { ...e, tiles: [...newSet] };
      }
      return e;
    });
    const updatedPairs = [...this.boardRenderer.placedPairs];

    this.boardRenderer.clearBoardTiles();
    this.boardRenderer.placedSets = updatedSets;
    this.boardRenderer.placedPairs = updatedPairs;

    let maxSeriesRow = -1;
    this.boardRenderer.placedSets.forEach(s => { if (s.board === 0 && s.row > maxSeriesRow) maxSeriesRow = s.row; });
    this.boardRenderer.nextSeriesBoardRow = { board: 0, row: maxSeriesRow + 1 };
    let maxPairRow = -1;
    this.boardRenderer.placedPairs.forEach(p => { if (p.board === 0 && p.row > maxPairRow) maxPairRow = p.row; });
    this.boardRenderer.nextPairBoardSlot = { board: 0, row: maxPairRow + 1 };

    this.boardRenderer.rerenderPlacedBoardItems();

    if (playerIndex === this.myPlayerIndex) {
      this.cfg.showToast('Son işlediğiniz taş geri alındı.', 'info');
    } else {
      const p = players[playerIndex];
      this.cfg.showToast(`${p ? p.name : 'Oyuncu'} işlediği taşı geri aldı.`, 'info');
    }
  }

  handleNewChatMessage(data: { playerIndex: number; playerName: string; message: string; timestamp: number }) {
    if (!data || typeof data.playerIndex !== 'number') return;

    this.cfg.getChatPanel()?.setMyPlayerIndex(this.myPlayerIndex);
    this.cfg.getChatPanel()?.append(data);

    this.cfg.getChatBubbles()?.show(data.playerIndex, data.message, 5000);

    if (data.playerIndex !== this.myPlayerIndex && !this.cfg.getChatPanel()?.isVisible()) {
      this.cfg.incrementChatUnread();
    }
  }

  // ── Local open actions ─────────────────────────────────────────────────────

  handleOpenSeries() {
    const current = this.players[this.turnManager.currentPlayerIndex];
    if (!current || current.isBot || this.turnManager.currentPlayerIndex !== 0) {
      this.cfg.showToast("Sadece kendi elinle seri açabilirsin.", "error");
      return;
    }

    if (!this.turnManager.hasDrawnThisTurn) {
      this.cfg.showToast("Seri açmak için önce taş çekmelisiniz!", "error");
      return;
    }

    if (current.hasOpenedPairs) {
      this.cfg.showToast("Çift açtığınız için seri açamazsınız!", "error");
      return;
    }

    const { sets, totalScore } = this.cfg.findRackSets();

    if (current.hasOpenedSeries) {
      if (!sets.length) {
        this.cfg.showToast("Açılacak geçerli seri bulunamadı.", "error");
        return;
      }
    } else {
      if (!sets.length || totalScore < 101) {
        this.cfg.showToast("Seri açmak için 101 puanınızın olması lazım.", "error");
        return;
      }
    }

    if (!this.boardRenderer.mainBoardCenters.length) {
      this.cfg.showToast("Seri panosu hazır değil.", "error");
      return;
    }

    const myUser = this.players[this.myPlayerIndex];
    this.cfg.openSeries(this.cfg.getRoomId(), sets as any, myUser ? myUser.userId : undefined);
  }

  handleOpenPairs() {
    const current = this.players[this.turnManager.currentPlayerIndex];
    if (!current || current.isBot || this.turnManager.currentPlayerIndex !== 0) {
      this.cfg.showToast("Sadece kendi elinle çift açabilirsin.", "error");
      return;
    }

    if (!this.turnManager.hasDrawnThisTurn) {
      this.cfg.showToast("Çift açmak için önce taş çekmelisiniz!", "error");
      return;
    }

    if (current.hasOpenedSeries) {
      this.cfg.showToast("Seri açtığınız için çift açamazsınız!", "error");
      return;
    }

    const pairs = this.cfg.detectPairsForOpen();

    if (current.hasOpenedPairs) {
      if (pairs.length < 1) {
        this.cfg.showToast("Açılacak çift bulunamadı.", "error");
        return;
      }
    } else {
      if (pairs.length < 5) {
        this.cfg.showToast(
          `Çift açmak için en az 5 çift gerekli. (Şu an: ${pairs.length})`,
          "error",
        );
        return;
      }
    }

    if (!this.boardRenderer.doubleBoardCenters.length) {
      this.cfg.showToast("Çift panosu hazır değil.", "error");
      return;
    }

    const openedIds = new Set<number>();

    for (const pair of pairs) {
      let { board, row } = this.boardRenderer.nextPairBoardSlot;

      if (board >= this.boardRenderer.doubleBoardCenters.length) break;

      if (row >= this.cfg.DOUBLE_ROWS) {
        board++;
        row = 0;
        if (board >= this.boardRenderer.doubleBoardCenters.length) break;
        this.boardRenderer.nextPairBoardSlot = { board, row };
      }

      const pos1 = this.boardRenderer.getDoubleCellPos(board, row, 0);
      const pos2 = this.boardRenderer.getDoubleCellPos(board, row, 1);

      this.cfg.animateTileToBoard(pair[0] as any, pos1.x, pos1.y);
      this.cfg.animateTileToBoard(pair[1] as any, pos2.x, pos2.y);

      openedIds.add(pair[0].id);
      openedIds.add(pair[1].id);

      this.boardRenderer.nextPairBoardSlot.row++;
    }

    if (!openedIds.size) {
      this.cfg.showToast("Çiftler için panoda boş satır kalmadı.", "error");
      return;
    }

    this.cfg.openPairs(this.cfg.getRoomId(), pairs as any);
  }
}
