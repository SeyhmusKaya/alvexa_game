import {
  type OkeyTile,
  type OkeyColor,
} from "../okeyLogic";
import { NetworkManager } from "../NetworkManager";
import { GameResultOverlay } from "../ui/GameResultOverlay";
import { GameEventHandler } from "../handlers/GameEventHandler";
import { GameCountdownOverlay } from "../ui/GameCountdownOverlay";
import { ExitConfirmationModal } from "../ui/ExitConfirmationModal";
import { ChatPanel } from "../ui/ChatPanel";
import { ChatBubbleManager } from "../ui/ChatBubble";
import { SettingsModal, type SettingsState } from "../ui/SettingsModal";
import { SoundManager } from "../managers/SoundManager";
import { DiscardManager } from "../managers/DiscardManager";
import { TurnManager } from "../managers/TurnManager";
import { ActionButtons } from "../managers/ActionButtons";
import { PlayerUI } from "../managers/PlayerUI";
import { BoardRenderer } from "../managers/BoardRenderer";
import { RackManager, type RackTile as RMRackTile } from "../managers/RackManager";
import {
  drawIconChat,
  drawIconSound,
  drawIconTrophy,
  drawIconExit,
  drawIconSettings,
} from "../ui/icons";

// Re-use types from RackManager
type RackTile = RMRackTile;
interface PlayerState {
  id: string | number;
  userId?: string;
  name: string;
  isBot: boolean;
  hand: OkeyTile[];
  openedSets: OkeyTile[][]; // seri / çift açtıkça dolduracağız
  openedPairs: OkeyTile[][]; // açılmış çiftler
  score: number;
  chips: number;
  hasOpenedSeries: boolean;
  hasOpenedPairs: boolean;
  pickedTileId?: number; // Tracks tile picked from left discard
}

export class Okey101Scene extends Phaser.Scene {

  private exitModal?: ExitConfirmationModal;
  private chatPanel?: ChatPanel;
  private chatBubbles?: ChatBubbleManager;
  private settingsModal?: SettingsModal;
  private chatUnreadBadge?: Phaser.GameObjects.Container;
  private chatUnreadCount = 0;

  private players: PlayerState[] = [];

  // private discardPile: OkeyTile[] = []; // Unused

  private network!: NetworkManager;

  private roundEndContainer?: Phaser.GameObjects.Container;
  private currentRoomSettings: any = null;

  private soundManager!: SoundManager;

  private jokerColor!: OkeyColor;
  private jokerValue!: number;
  private waitingText?: Phaser.GameObjects.Container;
  private rackManager!: RackManager;

  // Convenience getters that delegate to rackManager (used in many places below)
  private get tiles(): RackTile[] { return this.rackManager ? this.rackManager.tiles : []; }
  private set tiles(v: RackTile[]) { if (this.rackManager) this.rackManager.tiles = v; }
  private get tileContainerGroup(): Phaser.GameObjects.Group { return this.rackManager?.tileContainerGroup; }
  private get activeDeckDragCont(): Phaser.GameObjects.Container | null { return this.rackManager?.activeDeckDragCont ?? null; }
  private set activeDeckDragCont(v: Phaser.GameObjects.Container | null) { if (this.rackManager) this.rackManager.activeDeckDragCont = v; }
  private get dropZoneGraphic(): Phaser.GameObjects.Graphics | null { return this.rackManager?.dropZoneGraphic ?? null; }
  private set dropZoneGraphic(v: Phaser.GameObjects.Graphics | null) { if (this.rackManager) this.rackManager.dropZoneGraphic = v; }
  private get pendingDrawSlot(): number { return this.rackManager?.pendingDrawSlot ?? -1; }
  private set pendingDrawSlot(v: number) { if (this.rackManager) this.rackManager.pendingDrawSlot = v; }
  private get pendingPickDropSlot(): number { return this.rackManager?.pendingPickDropSlot ?? -1; }
  private set pendingPickDropSlot(v: number) { if (this.rackManager) this.rackManager.pendingPickDropSlot = v; }


  private readonly RACK_WIDTH = 700; // tüm ıstaka genişliği

  private discardManager!: DiscardManager;
  private turnManager!: TurnManager;
  private playerUI!: PlayerUI;
  private boardRenderer!: BoardRenderer;

  // --- Dynamic Players & Rotation ---
  private myPlayerIndex = 0;
  // Folded mode: acilmis en yuksek seri/cift degerleri (server'dan guncel gelir)
  private currentMaxSeriesValue = 0;
  private currentMaxPairCount = 0;
  private foldedInfoEl: HTMLDivElement | null = null;
  


  private getVisualIndex(serverIndex: number): number {
      if (this.myPlayerIndex === -1) return serverIndex;
      return (serverIndex - this.myPlayerIndex + 4) % 4;
  }

  private toastCont?: Phaser.GameObjects.Container;
  // Taş boyutları (10% küçültüldü)
  private readonly TILE_W = 45;
  private readonly TILE_H = 63;

  private readonly MAIN_COLS = 13;

  private readonly DOUBLE_ROWS = 13;
  
  private readonly VALUE_FONT_SIZE = 30;
  
  private get rackContainer(): Phaser.GameObjects.Container { return this.rackManager?.rackContainer; }

  private uiScale: number = 1.0;
  private rackScale: number = 1.0;
  private rackY: number = 0;
  private initialNetwork?: NetworkManager;
  private currency: string = "TL"; 
  private roomId: string = "default-room"; 
  private actionButtons!: ActionButtons;
  private countdownOverlay!: GameCountdownOverlay;
  private gameEventHandler!: GameEventHandler;

  constructor() {
    super("Okey101Scene");
  }

  private pendingCountdownInfo: any = null;

  init(data: any) {
      if (data && data.network) {
          this.initialNetwork = data.network;
      }
      if (data && data.currency) {
          this.currency = data.currency;
      }
      if (data && data.countdownInfo) {
          this.pendingCountdownInfo = data.countdownInfo;
      }
  }
  
  private getCurrencySymbol(): string {
      switch (this.currency) {
          case 'USD': return '$';
          case 'EUR': return '€';
          case 'TL': 
          default: return '₺';
      }
  }

  // ... inside createHorizontalPlayerCard
  


  

  preload() {
    this.load.image("okey-bg", "/assets/okey-bg.png");
    this.soundManager = new SoundManager(this);
    this.soundManager.preload();
  }

  private generateTilesTexture() {
      if (this.textures.exists("tiles")) return;

      const W = 64; 
      const H = 86;
      const GAP = 8; // Padding to prevent bleeding
      const cols = 53; 
      const textureWidth = cols * (W + GAP);
      const textureHeight = H;

      const rt = this.make.renderTexture({ width: textureWidth, height: textureHeight }, false);
      const colors = ['#facc15', '#3b82f6', '#1f2937', '#ef4444']; // Yellow, Blue, Black (Dark Gray), Red

      // Draw standard tiles
      for (let c = 0; c < 4; c++) {
          const colorHex = colors[c]; 
          const colorInt = Phaser.Display.Color.HexStringToColor(colorHex).color;

          for (let v = 1; v <= 13; v++) {
              const i = (c * 13) + (v - 1); 
              const drawX = i * (W + GAP);
              
              const g = this.make.graphics({});
              
              // Body
              // Note: g.fillRoundedRect(0, 0...) then rt.draw(g, drawX, 0) works.
              // I previously did fillRoundedRect(1, 1...) without offset in g, and drew at drawX.
              // That works.
              
              g.fillStyle(0xffffff, 1);
              g.fillRoundedRect(1, 1, W-2, H-2, 8);
              g.lineStyle(2, 0xd1d5db, 1); // Gray border
              g.strokeRoundedRect(1, 1, W-2, H-2, 8);

              // Value
              const text = this.make.text({
                  x: W/2, 
                  y: H/2 - 8, 
                  text: v.toString(), 
                  style: { font: "bold 42px 'Segoe UI', Arial", color: colorHex }
              });
              text.setOrigin(0.5);
              
              // Pip
              g.fillStyle(colorInt, 1);
              g.fillCircle(W/2, H/2 + 25, 6);

              rt.draw(g, drawX, 0); // Correct
              rt.draw(text, drawX, 0); // Correct
              
              g.destroy();
              text.destroy();
          }
      }

      // Draw Joker (Index 52)
      {
          const drawX = 52 * (W + GAP);
          const g = this.make.graphics({});
          g.fillStyle(0xffffff, 1);
          g.fillRoundedRect(1, 1, W-2, H-2, 8);
          g.lineStyle(3, 0xf59e0b, 1); // Gold stroke
          g.strokeRoundedRect(1, 1, W-2, H-2, 8);
          
          const text = this.make.text({
              x: W/2, y: H/2, text: "J", style: { font: "bold 52px 'Segoe UI', Arial", color: "#f59e0b" }
          });
          text.setOrigin(0.5);
          
          rt.draw(g, drawX, 0);
          rt.draw(text, drawX, 0);
          g.destroy();
          text.destroy();
      }

      rt.saveTexture("tiles");

      const texture = this.textures.get("tiles");
      // Add frames 0..52 with GAP
      for (let i = 0; i < 53; i++) {
          texture.add(i, 0, i * (W + GAP), 0, W, H);
      }
      console.log("Generated 'tiles' texture programmatically with padding.");
  }

  create() {
    this.generateTilesTexture();

    // Game active flag — enables portrait warning only while game is on
    document.body.classList.add('game-active');
    this.events.once('shutdown', () => document.body.classList.remove('game-active'));
    this.events.once('destroy',  () => document.body.classList.remove('game-active'));

    // Orientation change → force Phaser to re-layout
    const onOrient = () => {
      if (this.scale) this.scale.refresh();
    };
    window.addEventListener('orientationchange', onOrient);
    this.events.once('shutdown', () => window.removeEventListener('orientationchange', onOrient));

    // Drag threshold — mobilde kazara drag'i engelle (parmakla ~6-8px tolerans)
    // PC'de mouse precise, 3px yeterli
    const isTouch = matchMedia('(hover: none) and (pointer: coarse)').matches;
    this.input.dragDistanceThreshold = isTouch ? 8 : 3;

    this.scale.on("resize", this.handleResize, this);
    // Scene shutdown olunca resize listener'ını kaldır (yoksa next scene'de 'cameras undefined' patlar)
    this.events.once('shutdown', () => this.scale?.off('resize', this.handleResize, this));
    this.events.once('destroy',  () => this.scale?.off('resize', this.handleResize, this));
    // Initial layout zaten create() sonunda (line ~343) handleResize(...) ile yapılıyor
    
    const { width, height } = this.scale;
    this.soundManager.create();

    this.discardManager = new DiscardManager({
      scene: this,
      getVisualIndex: (pi) => this.getVisualIndex(pi),
      colorToHex: (color) => this.colorToHex(color as OkeyColor),
      jokerColor: this.jokerColor ?? '',
      jokerValue: this.jokerValue ?? 0,
      TILE_W: this.TILE_W,
      TILE_H: this.TILE_H,
      onPickDiscard: () => this.network.socket.emit('pick_discard', { roomId: this.roomId }),
      onRevertPickDiscard: () => this.network.socket.emit('revert_pick_discard', { roomId: this.roomId }),
      getMyPlayerIndex: () => this.myPlayerIndex,
      getCurrentPlayerIndex: () => this.turnManager.currentPlayerIndex,
      hasDrawnThisTurn: () => this.turnManager.hasDrawnThisTurn,
      getPickedTileId: () => this.players[this.myPlayerIndex]?.pickedTileId,
    });

    this.playerUI = new PlayerUI({
      scene: this,
      getVisualIndex: (pi) => this.getVisualIndex(pi),
      getCurrencySymbol: () => this.getCurrencySymbol(),
      onProcessAll: () => this.processAllProcessableTiles(),
      onUndo: () => this.requestUndo(),
      onPlayTasIsle: () => this.soundManager.playTasIsle(),
    });

    this.turnManager = new TurnManager({
      getMyPlayerIndex: () => this.myPlayerIndex,
      getHandSize: () => this.tiles.length,
      getPlayerTimerBars: () => this.playerUI.timerBars,
      drawTimerBorder: (g, w, h, ratio, color) => this.playerUI.drawTimerBorder(g, w, h, ratio, color),
      showToast: (msg, type) => this.showToast(msg, type),
    });

    // 🔵 ARKA PLAN RESMİ
    const bg = this.add.image(0, 0, "okey-bg");
    bg.setOrigin(0, 0); 
    bg.setDisplaySize(width, height); 
    bg.setDepth(-100); 

    this.cameras.main.setBackgroundColor(0x020617);

    // Initializing Drop Highlight Graphic
    this.dropZoneGraphic = this.add.graphics();
    this.dropZoneGraphic.setDepth(50);

    this.actionButtons = new ActionButtons({
      scene: this,
      onSeriDiz: () => { this.rackManager.autoArrangeRuns(); this.soundManager.playSeriDiz(); },
      onCiftDiz: () => { this.rackManager.autoArrangePairs(); this.soundManager.playCiftDiz(); },
      onSeriAc: () => this.gameEventHandler.handleOpenSeries(),
      onCiftAc: () => this.gameEventHandler.handleOpenPairs(),
      isAssistedMode: () => !this.currentRoomSettings || !!this.currentRoomSettings.isAssisted,
      showToast: (msg, type) => this.showToast(msg, type),
    });

    this.boardRenderer = new BoardRenderer({
      scene: this,
      colorToHex: (color) => this.colorToHex(color as OkeyColor),
      onProcessAll: () => this.processAllProcessableTiles(),
      onUndo: () => this.requestUndo(),
      onPlayTasIsle: () => this.soundManager.playTasIsle(),
      onSpawnDeckDrag: (x, y) => this.rackManager.spawnDeckDragTile(x, y),
    });

    this.rackManager = new RackManager({
      scene: this,
      colorToHex: (color) => this.colorToHex(color),
      getRackScale: () => this.rackScale,
      getRackY: () => this.rackY,
      getMyPlayerIndex: () => this.myPlayerIndex,
      getIsMyTurn: () => this.turnManager?.currentPlayerIndex === this.myPlayerIndex,
      getHasDrawn: () => !!this.turnManager?.hasDrawnThisTurn,
      getPickedTileId: () => this.players[this.myPlayerIndex]?.pickedTileId,
      getCurrentPlayers: () => this.players as any[],
      getRoomId: () => this.roomId,
      getRoomSettings: () => this.currentRoomSettings,
      onDrawTile: (roomId) => this.network.drawTile(roomId),
      onDiscardTile: (roomId, tileId) => this.network.discardTile(roomId, tileId),
      onProcessTile: (payload) => this.network.socket.emit('process_tile', payload),
      onPickDiscard: (roomId, userId) => this.network.socket.emit('pick_discard', { roomId, userId }),
      onRevertPickDiscard: (roomId, userId) => this.network.socket.emit('revert_pick_discard', { roomId, userId }),
      getBoardContainer: () => this.boardRenderer.boardContainer ?? null,
      getBoardContainerScale: () => this.boardRenderer.boardContainer?.scale ?? 1.0,
      getPlacedSets: () => this.boardRenderer.placedSets,
      getMainCellPos: (boardIndex, row, col) => this.boardRenderer.getMainCellPos(boardIndex, row, col),
      getHumanDiscardPos: () => this.discardManager.getHumanDiscardPos(),
      getDiscardPositions: () => this.discardManager.discardPositions as any,
      showToast: (msg, type) => this.showToast(msg, type),
      playDrawSound: () => this.soundManager.playDraw(),
      playDiscardSound: () => this.soundManager.playDraw(),
      playTasIsleSound: () => this.soundManager.playTasIsle(),
      playPlaceSound: () => this.soundManager.playPlace(),
      valueFontSize: this.VALUE_FONT_SIZE,
      getUserId: () => this.network?.userId,
      setHasDrawn: (v) => { if (this.turnManager) this.turnManager.hasDrawnThisTurn = v; },
    });

    this.countdownOverlay = new GameCountdownOverlay(this);
    if (this.pendingCountdownInfo) {
      this.countdownOverlay.show(this.pendingCountdownInfo);
      this.pendingCountdownInfo = null;
    }

    this.gameEventHandler = new GameEventHandler({
      scene: this,
      getPlayers: () => this.players,
      setPlayers: (p) => { this.players = p; },
      getMyPlayerIndex: () => this.myPlayerIndex,
      setMyPlayerIndex: (i) => { this.myPlayerIndex = i; },
      getRoomId: () => this.roomId,
      setRoomId: (id) => { this.roomId = id; },
      getJokerColor: () => this.jokerColor ?? '',
      getJokerValue: () => this.jokerValue ?? 0,
      setJokerColor: (c) => { this.jokerColor = c as OkeyColor; },
      setJokerValue: (v) => { this.jokerValue = v; },
      getCurrentRoomSettings: () => this.currentRoomSettings,
      setCurrentRoomSettings: (s) => { this.currentRoomSettings = s; },
      getCurrentDeckCount: () => this.currentDeckCount,
      setCurrentDeckCount: (n) => { this.currentDeckCount = n; },
      getIsGameActive: () => true,
      setIsGameActive: (_v) => {},
      getRackScale: () => this.rackScale,
      getRackY: () => this.rackY,
      getUiScale: () => this.uiScale,
      getCurrentMaxSeriesValue: () => this.currentMaxSeriesValue,
      setCurrentMaxSeriesValue: (v) => { this.currentMaxSeriesValue = v; },
      getCurrentMaxPairCount: () => this.currentMaxPairCount,
      setCurrentMaxPairCount: (v) => { this.currentMaxPairCount = v; },
      getTiles: () => this.tiles,
      setTiles: (t) => { this.tiles = t; },
      getPendingDrawSlot: () => this.pendingDrawSlot,
      setPendingDrawSlot: (v) => { this.pendingDrawSlot = v; },
      getPendingPickDropSlot: () => this.pendingPickDropSlot,
      setPendingPickDropSlot: (v) => { this.pendingPickDropSlot = v; },
      turnManager: this.turnManager,
      rackManager: this.rackManager,
      boardRenderer: this.boardRenderer,
      playerUI: this.playerUI,
      discardManager: this.discardManager,
      soundManager: this.soundManager,
      actionButtons: this.actionButtons,
      getNetwork: () => this.network,
      showToast: (msg, type) => this.showToast(msg, type as any),
      leaveRoom: () => this.leaveRoom(),
      getInitialNetwork: () => this.initialNetwork,
      clearTable: () => this.clearTable(),
      updateModeLabels: () => this.updateModeLabels(),
      updateSkipOpenButtonVisibility: () => this.updateSkipOpenButtonVisibility(),
      updateFoldedInfoLabel: () => this.updateFoldedInfoLabel(),
      updateDeckCountUI: () => this.updateDeckCountUI(),
      renderTiles: () => this.rackManager.renderTiles(),
      createInitialRackTiles: (hand) => this.rackManager.createInitialTiles(hand),
      checkProcessableTiles: () => this.rackManager.checkProcessableTiles(),
      findRackSets: () => this.rackManager.findRackSets(),
      detectPairsForOpen: () => this.rackManager.detectPairsForOpen(),
      animateTileToBoard: (tile, x, y) => this.rackManager.animateTileToBoard(tile, x, y),
      showRestartTimer: (s) => this.showRestartTimer(s),
      getResultOverlay: () => this.resultOverlay,
      setResultOverlay: (o) => { this.resultOverlay = o; },
      getRoundEndContainer: () => this.roundEndContainer,
      getCountdownOverlay: () => this.countdownOverlay,
      getWaitingText: () => this.waitingText,
      setWaitingText: (v) => { this.waitingText = v; },
      getActiveDeckDragCont: () => this.activeDeckDragCont,
      setActiveDeckDragCont: (v) => { this.activeDeckDragCont = v; },
      getChatPanel: () => this.chatPanel,
      getChatBubbles: () => this.chatBubbles as any,
      incrementChatUnread: () => this.incrementChatUnread(),
      colorToHex: (c) => this.colorToHex(c as OkeyColor),
      openSeries: (roomId, sets, userId) => this.network.openSeries(roomId, sets as any, userId),
      openPairs: (roomId, pairs) => this.network.openPairs(roomId, pairs as any),
      MAIN_COLS: this.MAIN_COLS,
      DOUBLE_ROWS: this.DOUBLE_ROWS,
    });

    // CALL RESIZE LOGIC AFTER ASSETS INIT
    this.handleResize(this.scale.gameSize);
    this.input.on(
      "dragstart",
      (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject) => {
        const cont = gameObject as Phaser.GameObjects.Container;
        cont.setDepth(999);
        if (this.rackContainer) this.rackContainer.setDepth(999);
      }
    );

    this.input.on(
      "drag",
      (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject, dragX: number, dragY: number) => {
        const obj = gameObject as any;
        obj.x = dragX;
        obj.y = dragY;
        const cont = gameObject as Phaser.GameObjects.Container;
        if (cont.getData('processable')) {
          this.rackManager.updateDropZoneHighlight(cont, _pointer.worldX, _pointer.worldY);
        }
      }
    );

    this.input.on(
      "dragend",
      (pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject) => {
        const cont = gameObject as Phaser.GameObjects.Container;
        this.rackManager.handleDragEnd(pointer, cont);
      }
    );

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (this.activeDeckDragCont && pointer.isDown) {
        this.activeDeckDragCont.x = pointer.worldX;
        this.activeDeckDragCont.y = pointer.worldY;
      }
    });

    this.input.on("pointerup", (_pointer: Phaser.Input.Pointer) => {
      if (this.activeDeckDragCont) {
        const cont = this.activeDeckDragCont;
        this.activeDeckDragCont = null;
        this.rackManager.handleDrawTileDragEnd(cont);
      }
    });

    // EVENT LISTENERS
    this.events.on("server_error", (data: any) => {
         const msg = data.message || JSON.stringify(data);
         this.showToast(msg, "error");
    });
    
    // CONNECTION EVENTS
    this.events.on("connection_lost", () => {
        this.showConnectionWarning(true);
        this.showToast("Sunucu bağlantısı koptu!", "error");
    });

    this.events.on("connection_restored", () => {
        this.showConnectionWarning(false);
        this.showToast("Sunucuya tekrar bağlandı!", "info");
        // Re-register with server so the new socket ID is stored in room state.
        // Without this, drawTile/discardTile fail with "Sıra sizde değil" because
        // player.id (old socket ID) no longer matches client.id (new socket ID).
        const userId = this.network?.userId;
        if (this.roomId && userId) {
            const playerName = "Player_" + userId.substring(0, 4);
            this.network.joinRoom(this.roomId, playerName, userId);
        }
    });

    this.events.on("player_drew", () => {
        if (this.currentDeckCount > 0) {
            this.currentDeckCount--;
            this.updateDeckCountUI();
        }
    });

    
    if (this.initialNetwork) {
        this.network = this.initialNetwork;
        this.network.setScene(this);
        // We are already connected, so maybe we don't need to join room again?
        // Or if the Lobby invoked joinRoom, we wait for 'room_state'.
        // But we need to listen for events immediately.
    } else {
        this.network = new NetworkManager(this);
    }

    // Listen for socket connection to trigger join (Only if new connection)
    if (!this.initialNetwork) {
        this.events.once("socket_connected", (evtData: any) => {
            const { userId } = evtData;
            const roomSettings = (this.scene.settings.data as any).roomSettings;
            const playerName = "Player_" + userId.substr(0,4); 
            
            console.log("Joined with settings:", roomSettings);
            this.network.joinRoom("default-room", playerName, userId, roomSettings);
        });
    }

    this.createUIControls();

    // ─── Scene Events: ÖNCE tüm olası dinleyicileri temizle, SONRA tek seferlik bağla ───
    const sceneEvents = [
      "game_started", "round_ended", "player_drew", "draw_success",
      "player_discarded", "open_series_success", "open_pairs_success",
      "player_picked_discard", "player_reverted_discard",
      "server_error", "connection_lost", "connection_restored",
      "your_player_index", "new_chat_message", "player_took_back",
      "player_undid_process", "hint_response", "new_emoji",
    ];
    for (const ev of sceneEvents) this.events.off(ev);

    this.events.on("game_started", (d: any) => this.gameEventHandler.handleGameStarted(d), this);
    this.events.on("round_ended", (d: any) => this.gameEventHandler.handleRoundEnded(d), this);
    this.events.on("player_drew", (d: any) => this.gameEventHandler.handlePlayerDrew(d), this);
    this.events.on("draw_success", (d: any) => this.gameEventHandler.handleDrawSuccess(d), this);
    this.events.on("player_discarded", (d: any) => this.gameEventHandler.handlePlayerDiscarded(d), this);
    this.events.on("open_series_success", (d: any) => this.gameEventHandler.handlePlayerOpenedSeries(d), this);
    this.events.on("open_pairs_success", (d: any) => this.gameEventHandler.handlePlayerOpenedPairs(d), this);
    this.events.on("player_picked_discard", (d: any) => this.gameEventHandler.handlePlayerPickedDiscard(d), this);
    this.events.on("player_reverted_discard", (d: any) => this.gameEventHandler.handlePlayerRevertedDiscard(d), this);
    this.events.on("new_chat_message", (d: any) => this.gameEventHandler.handleNewChatMessage(d), this);
    this.events.on("player_took_back", (d: any) => this.gameEventHandler.handlePlayerTookBack(d), this);
    this.events.on("player_undid_process", (d: any) => this.gameEventHandler.handlePlayerUndidProcess(d), this);
    this.events.on("hint_response", (d: any) => this.gameEventHandler.handleHintResponse(d), this);
    this.events.on("new_emoji", (d: any) => this.gameEventHandler.handleNewEmoji(d), this);

    // Chat altyapisi (her create'ta yeniden insa — panel DOM body'de yasar, resize'dan etkilenmez)
    if (!this.chatPanel) {
      this.chatPanel = new ChatPanel(
        (msg: string) => {
          if (!this.roomId) return;
          this.network.sendChatMessage(this.roomId, msg);
        },
        (emojiId: number) => {
          if (!this.roomId) return;
          this.network.sendEmoji(this.roomId, emojiId);
        },
      );
      // Panel artik overlay (canvas'i itmiyor) — resize tetiklenmiyor, kayma yok
    }
    this.chatPanel.setMyPlayerIndex(this.myPlayerIndex);

    if (!this.chatBubbles) {
      this.chatBubbles = new ChatBubbleManager(this, (idx) => this.playerUI.getChatBubbleAnchor(idx));
    }

    // Server error toast — TEK yer (LobbyUI hide() içinde kendini off eder)
    this.events.on("server_error", (data: any) => {
      this.showToast(data?.message || 'Bir hata oluştu', 'error');
    });

    // Server-authoritative myPlayerIndex — en güvenilir kaynak
    this.events.on("your_player_index", (data: any) => {
      if (typeof data?.myPlayerIndex === 'number') {
        const prev = this.myPlayerIndex;
        this.myPlayerIndex = data.myPlayerIndex;
        console.log(`[your_player_index] Server says myPlayerIndex=${data.myPlayerIndex} (was ${prev})`);
      }
    });

    // ─── Direct socket listeners ──
    // ÖNEMLI: socket.off(eventName) TÜM listener'ları siler (NetworkManager'ınki dahil).
    // Bu yüzden sadece KENDİMİZİN bağladıklarını track edip onları off ediyoruz.
    // Önceki create çağrısından kalmış handler'ları temizle:
    if (this._sceneSocketHandlers) {
      for (const { event, handler } of this._sceneSocketHandlers) {
        this.network.socket.off(event, handler);
      }
    }
    this._sceneSocketHandlers = [];

    const addSocket = (event: string, handler: (...args: any[]) => void) => {
      this.network.socket.on(event, handler);
      this._sceneSocketHandlers!.push({ event, handler });
    };

    addSocket("player_opened_series", (data: any) => {
        const pIndex = data.playerIndex;
        const player = this.players[pIndex];
        const name = player ? player.name : `Oyuncu ${pIndex + 1}`;
        this.showToast(`${name} seri açtı!`, "info");
    });

    addSocket("player_opened_pairs", (data: any) => {
        const pIndex = data.playerIndex;
        const player = this.players[pIndex];
        const name = player ? player.name : `Oyuncu ${pIndex + 1}`;
        this.showToast(`${name} çift açtı!`, "info");
    });

    addSocket("player_skipped_open", (data: any) => {
        const pIndex = data.playerIndex;
        const player = this.players[pIndex];
        const name = player ? player.name : `Oyuncu ${pIndex + 1}`;
        this.showToast(`${name} pas geçti`, "info");
        if (data.allSkipped) {
            this.showToast("Tüm oyuncular pas geçti. Açılış eşiği sıfırlandı.", "info");
        }
        if (typeof data.nextTurnIndex === "number") {
            this.turnManager.startTurn(data.nextTurnIndex);
        }
    });

    addSocket("joker_swapped", (data: any) => {
        const pIndex = data.playerIndex;
        const name = this.players[pIndex]?.name || `Oyuncu ${pIndex + 1}`;
        this.showToast(`${name} joker değiştirdi 🔄`, "info");
    });

    addSocket("round_cancelled", (data: any) => {
        this.showToast(data?.message || "Tur iptal edildi. Yeni el başlıyor.", "info");
    });

    addSocket("tile_processed", (data: any) => this.gameEventHandler.handleTileProcessed(data));

    addSocket("hand_update", (data: any) => {
        if (!data || !data.hand || data.hand.length === 0) return;
        this.tiles = [];
        this.tileContainerGroup.clear(true, true);
        this.rackManager.createInitialTiles(data.hand);
        this.rackManager.renderTiles();

        // Defensive fallback for dealer case (handleGameStarted already preset'ler).
        if (
            data.hand.length >= 22 &&
            this.turnManager.currentPlayerIndex === this.myPlayerIndex &&
            !this.turnManager.hasDrawnThisTurn
        ) {
            this.turnManager.hasDrawnThisTurn = true;
        }
    });

    addSocket("game_countdown", (data: any) => {
        this.countdownOverlay.show(data);
    });

    // Scene shutdown olunca scene-özel handler'ları kaldır
    this.events.once('shutdown', () => {
      if (this._sceneSocketHandlers) {
        for (const { event, handler } of this._sceneSocketHandlers) {
          this.network?.socket?.off(event, handler);
        }
        this._sceneSocketHandlers = [];
      }
    });

    // Auto-Restart Event
    addSocket("restart_timer_start", (data: { seconds: number }) => {
        console.log("Restart timer started:", data.seconds);
        this.showRestartTimer(data.seconds);
    });

    // NestJS WS exception filter events (NetworkManager'dan geçmez)
    addSocket("exception", (data: any) => {
          console.error("Server Exception:", data);
          const msg = data.message || "Hata";
          this.showToast(msg, "error");
    });

    // 🛑 REMOVED: Global pointerup was causing triple event firing with dragend
    // this.input.on("pointerup", () => {
    //     if (this.activeDeckDragCont) {
    //         console.log("Global PointerUp Failsafe: Destroying deck tile.");
    //         if (this.activeDeckDragCont.getData("fromDeck")) {
    //              if (this.roomId) this.network.drawTile(this.roomId);
    //         }
    //         this.activeDeckDragCont.destroy();
    //         this.activeDeckDragCont = undefined;
    //     }
    // });

    // this.events.on("game_over", this.handleGameOver, this); // If separate
  }




  private currentDeckCount: number = 0;
  private connectionWarningContainer?: Phaser.GameObjects.Container;

  private updateDeckCountUI() {
      if (this.boardRenderer.deckCountText) {
          this.boardRenderer.deckCountText.setText(String(this.currentDeckCount));
          this.boardRenderer.deckCountText.setVisible(this.currentDeckCount > 0);
      }
  }

  // DOM overlay butonlari (Pas Gec, vb.)
  private domOverlay: HTMLDivElement | null = null;
  private skipBtnEl: HTMLButtonElement | null = null;

  // Scene'e özel socket.on handler'ları (cleanup için track ediliyor)
  private _sceneSocketHandlers?: Array<{ event: string; handler: (...args: any[]) => void }>;



  private ensureDomOverlay() {
    if (this.domOverlay) return this.domOverlay;
    const root = document.createElement('div');
    root.id = 'okey-dom-overlay';
    root.style.cssText = `
      position: fixed; inset: 0; pointer-events: none;
      z-index: 500; font-family: 'Inter', system-ui, sans-serif;
    `;
    document.body.appendChild(root);
    this.domOverlay = root;
    // Cleanup on scene shutdown
    const cleanup = () => {
      root.remove();
      this.domOverlay = null;
      this.skipBtnEl = null;
      this.foldedInfoEl = null;
    };
    this.events.once('shutdown', cleanup);
    this.events.once('destroy', cleanup);
    return root;
  }

  private createSkipOpenButton() {
    const root = this.ensureDomOverlay();
    if (this.skipBtnEl) return;
    const btn = document.createElement('button');
    btn.id = 'btn-skip-open';
    btn.innerHTML = '⏭ Pas Geç';
    btn.style.cssText = `
      position: absolute; top: 12px; left: 50%; transform: translateX(-50%);
      padding: 10px 20px; border-radius: 999px; border: 1px solid #fbbf24;
      background: linear-gradient(135deg, #0f172a, #1e293b);
      color: #fbbf24; font-weight: 700; font-size: 14px; letter-spacing: 0.4px;
      cursor: pointer; pointer-events: auto; display: none;
      box-shadow: 0 4px 16px rgba(251,191,36,0.25);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    `;
    btn.onmouseenter = () => { btn.style.transform = 'translateX(-50%) translateY(-1px)'; };
    btn.onmouseleave = () => { btn.style.transform = 'translateX(-50%)'; };
    btn.onclick = () => {
      if (!this.roomId) return;
      this.network.skipOpen(this.roomId);
    };
    root.appendChild(btn);
    this.skipBtnEl = btn;
  }

  /** Sıra bende + folded mod + henüz açmadım → Pas Geç butonu görünür */
  private updateSkipOpenButtonVisibility() {
    this.createSkipOpenButton();
    if (!this.skipBtnEl) return;
    const isFolded = !!this.currentRoomSettings?.isFolded;
    const myTurn = this.turnManager?.currentPlayerIndex === this.myPlayerIndex;
    const me = this.players?.[this.myPlayerIndex];
    const notOpened = me && !me.hasOpenedSeries && !me.hasOpenedPairs;
    const canSkip = isFolded && myTurn && notOpened;
    this.skipBtnEl.style.display = canSkip ? 'block' : 'none';
    this.updateFoldedInfoLabel();
  }

  /**
   * Folded mode'da minimum acma esigini gosterir ("Minimum X puan seri / Y cift").
   * Pas Gec butonunun altinda DOM label.
   */
  private updateFoldedInfoLabel() {
    const isFolded = !!this.currentRoomSettings?.isFolded;
    const myTurn = this.turnManager?.currentPlayerIndex === this.myPlayerIndex;
    const me = this.players?.[this.myPlayerIndex];
    const notOpened = !!me && !me.hasOpenedSeries && !me.hasOpenedPairs;

    if (!isFolded || !myTurn || !notOpened) {
      if (this.foldedInfoEl) this.foldedInfoEl.style.display = 'none';
      return;
    }

    const root = this.ensureDomOverlay();
    if (!this.foldedInfoEl) {
      const el = document.createElement('div');
      el.id = 'folded-info-label';
      el.style.cssText = `
        position: absolute; top: 58px; left: 50%; transform: translateX(-50%);
        padding: 5px 12px; border-radius: 999px;
        background: rgba(15,23,42,0.85); border: 1px solid rgba(251,191,36,0.4);
        color: #fde68a; font-size: 11px; font-weight: 600; letter-spacing: 0.3px;
        white-space: nowrap; pointer-events: none; display: none;
      `;
      root.appendChild(el);
      this.foldedInfoEl = el;
    }

    const minSeries = Math.max(101, this.currentMaxSeriesValue + 1);
    const minPairs = this.currentMaxPairCount > 0 ? this.currentMaxPairCount + 1 : 5;
    this.foldedInfoEl.textContent = `Min ${minSeries} puan seri · Min ${minPairs} çift`;
    this.foldedInfoEl.style.display = 'block';
  }

  private createUIControls() {
    // DOM overlay butonlari hazirla
    this.createSkipOpenButton();

    // --- ENTRY FEE / BET DISPLAY (Top Left) ---
    let betAmount = "100";
    if (this.currentRoomSettings && this.currentRoomSettings.betAmount) {
         betAmount = this.currentRoomSettings.betAmount.split("-")[0].trim();
    }
    
    const feeContainer = this.add.container(110 * this.uiScale, 40 * this.uiScale); 
    feeContainer.setScale(this.uiScale);
    
    // Background Pill (Wider)
    const feeBg = this.add.rectangle(0, 0, 200, 36, 0x0f172a, 0.9);
    feeBg.setStrokeStyle(1, 0x3b82f6);
    feeBg.setOrigin(0.5);
    
    // Icon (Chip/Coin representation)
    const feeIcon = this.add.circle(-80, 0, 12, 0xeab308); // Gold coin circle
    const feeIconText = this.add.text(-80, 0, "₺", { fontSize: '16px', color: '#000', fontStyle: 'bold' }).setOrigin(0.5);
    
    // Label (Spaced out)
    const feeLabel = this.add.text(-60, 0, "MASA BAHİS:", {
        fontSize: '12px',
        color: '#94a3b8',
        fontFamily: 'Outfit, sans-serif',
        fontStyle: 'bold'
    }).setOrigin(0, 0.5);
    
    // Value (Right aligned or spaced)
    const feeValue = this.add.text(60, 0, betAmount, {
        fontSize: '18px',
        color: '#ffffff',
        fontStyle: 'bold',
        fontFamily: 'Outfit, sans-serif'
    }).setOrigin(0.5, 0.5); // Center origin relative to x=60

    feeContainer.add([feeBg, feeIcon, feeIconText, feeLabel, feeValue]);
    feeContainer.setDepth(100);

    // Initialize Exit Modal (needed by exit icon)
    this.exitModal = new ExitConfirmationModal(() => {
        window.location.reload();
    });

    // Premium icon bar: [chat] [sound] [trophy] [exit]
    const iconSize = 40;
    const iconGap = 10 * this.uiScale;
    const rightEdge = this.scale.width - (22 * this.uiScale);
    const iconY = 34 * this.uiScale;

    // Build right-to-left
    const exitIconEl = this.createPremiumIconButton(
        rightEdge - (iconSize * this.uiScale) / 2,
        iconY,
        iconSize,
        0xef4444,
        (g, s) => drawIconExit(g, s),
        () => { if (this.exitModal) this.exitModal.show(); },
    );

    const trophyX = rightEdge - (iconSize * this.uiScale) * 1.5 - iconGap;
    this.createPremiumIconButton(
        trophyX, iconY, iconSize, 0xfbbf24,
        (g, s) => drawIconTrophy(g, s),
        () => this.toggleScoreboard(),
    );

    const muteX = trophyX - (iconSize * this.uiScale) - iconGap;
    const muteBtn = this.createPremiumIconButton(
        muteX, iconY, iconSize, 0x14b8a6,
        (g, s) => drawIconSound(g, s, this.soundManager.muted),
        () => {
            const muted = this.soundManager.toggleMute();
            // Icon'u yeniden ciz
            const iconG = muteBtn.getData('iconGraphics') as Phaser.GameObjects.Graphics | undefined;
            if (iconG) {
                iconG.clear();
                drawIconSound(iconG, iconSize, muted);
            }
        },
    );

    const chatX = muteX - (iconSize * this.uiScale) - iconGap;
    const chatBtn = this.createPremiumIconButton(
        chatX, iconY, iconSize, 0x60a5fa,
        (g, s) => drawIconChat(g, s),
        () => {
            if (this.chatPanel) {
                this.chatPanel.toggle();
                this.clearChatUnread();
            }
        },
    );
    chatBtn.setData('anchor', 'chat');

    // Hint (ipucu) butonu
    const hintX = chatX - (iconSize * this.uiScale) - iconGap;
    this.createPremiumIconButton(
        hintX, iconY, iconSize, 0xfcd34d,
        (g, s) => this.drawIconHint(g, s),
        () => {
            if (!this.roomId) return;
            if (this.turnManager.currentPlayerIndex !== this.myPlayerIndex) {
                this.showToast('Sıranız değil!', 'error');
                return;
            }
            this.network.requestHint(this.roomId);
        },
    );

    // Ayarlar butonu
    const settingsX = hintX - (iconSize * this.uiScale) - iconGap;
    this.createPremiumIconButton(
        settingsX, iconY, iconSize, 0x94a3b8,
        (g, s) => drawIconSettings(g, s),
        () => {
            if (!this.settingsModal) {
                this.settingsModal = new SettingsModal((state: SettingsState) => {
                    this.applySettingsState(state);
                });
                // Mount aninda da mevcut state'i uygula
                this.applySettingsState(this.settingsModal.getState());
            }
            this.settingsModal.toggle();
        },
    );

    // Chat unread badge (overlay on chat icon)
    const badgeC = this.add.container(chatX + (15 * this.uiScale), iconY - (14 * this.uiScale));
    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(0xef4444, 1);
    badgeBg.fillCircle(0, 0, 9 * this.uiScale);
    badgeBg.lineStyle(1.5 * this.uiScale, 0x0b1220, 1);
    badgeBg.strokeCircle(0, 0, 9 * this.uiScale);
    const badgeText = this.add.text(0, 0, '0', {
        fontSize: (10 * this.uiScale) + 'px',
        color: '#ffffff',
        fontStyle: 'bold',
        fontFamily: 'Inter, sans-serif',
    }).setOrigin(0.5);
    badgeC.add([badgeBg, badgeText]);
    badgeC.setVisible(false);
    badgeC.setDepth(1001);
    this.chatUnreadBadge = badgeC;

    // Unused variable warning sustirma
    void exitIconEl;
      
    // Waiting UI (Visible by default until game starts)
    this.waitingText = this.add.container(this.scale.width / 2, this.scale.height / 2);
    const wBg = this.add.rectangle(0, 0, 400, 100, 0x000000, 0.7).setStrokeStyle(2, 0xffffff);
    const wTxt = this.add.text(0, 0, "Oyuncular Bekleniyor...", { 
        fontSize: '28px', 
        color: '#ffffff',
        fontFamily: "Outfit, sans-serif"
    }).setOrigin(0.5);
    this.waitingText.add([wBg, wTxt]);
    this.waitingText.setDepth(1000);
  }

  /**
   * Premium vector icon button — uniform dark slate base with accent color border/glow,
   * icon drawn via Graphics primitives (not emoji). Accent color is revealed on hover.
   * onDraw: called with (g, size) to draw the icon inside (0,0) center coords.
   */
  private createPremiumIconButton(
    x: number,
    y: number,
    baseSize: number,
    accentColor: number,
    onDraw: (g: Phaser.GameObjects.Graphics, size: number) => void,
    onTap: () => void,
  ): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const size = baseSize;
    const half = size / 2;
    const radius = size * 0.28;

    // Drop shadow
    const shadow = this.add.graphics();
    shadow.fillStyle(0x000000, 0.55);
    shadow.fillRoundedRect(-half, -half + 4, size, size, radius);

    // Main body — dark slate gradient (premium, not childish)
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x1e293b, 0x1e293b, 0x0f172a, 0x0f172a, 1);
    bg.fillRoundedRect(-half, -half, size, size, radius);

    // Outer accent border (thin, accent color)
    const border = this.add.graphics();
    border.lineStyle(1.5, accentColor, 0.45);
    border.strokeRoundedRect(-half + 0.75, -half + 0.75, size - 1.5, size - 1.5, radius - 0.5);

    // Top glossy highlight
    const hi = this.add.graphics();
    hi.fillStyle(0xffffff, 0.08);
    hi.fillRoundedRect(-half + 2, -half + 2, size - 4, size * 0.42, radius - 2);

    // Icon layer (drawn via callback)
    const icon = this.add.graphics();
    onDraw(icon, size);

    c.add([shadow, bg, border, hi, icon]);
    c.setSize(size, size);
    c.setScale(this.uiScale);
    c.setDepth(1000);
    c.setData('iconGraphics', icon);
    c.setData('borderGraphics', border);
    c.setData('accentColor', accentColor);

    c.setInteractive(
      new Phaser.Geom.Rectangle(-half, -half, size, size),
      Phaser.Geom.Rectangle.Contains,
    );

    const baseScale = this.uiScale;

    c.on('pointerover', () => {
      this.tweens.add({ targets: c, scale: baseScale * 1.08, duration: 140, ease: 'Quad.Out' });
      // Hover: accent border yogunlasir
      border.clear();
      border.lineStyle(2, accentColor, 0.95);
      border.strokeRoundedRect(-half + 0.75, -half + 0.75, size - 1.5, size - 1.5, radius - 0.5);
    });
    c.on('pointerout', () => {
      this.tweens.add({ targets: c, scale: baseScale, duration: 160, ease: 'Quad.Out' });
      border.clear();
      border.lineStyle(1.5, accentColor, 0.45);
      border.strokeRoundedRect(-half + 0.75, -half + 0.75, size - 1.5, size - 1.5, radius - 0.5);
    });
    c.on('pointerdown', () => {
      this.tweens.add({ targets: c, scale: baseScale * 0.92, duration: 80, ease: 'Quad.Out' });
    });
    c.on('pointerup', () => {
      this.tweens.add({ targets: c, scale: baseScale * 1.05, duration: 100, ease: 'Quad.Out', yoyo: true });
      onTap();
    });

    return c;
  }

  // Ikon cizim fonksiyonlari `ui/icons.ts`e tasindi — pure Phaser.Graphics drawers.

  /**
   * SettingsState geldiginde scene'e uygulanir (ses mute, volume vs).
   */
  private applySettingsState(state: SettingsState) {
    // Ses kontrolu
    this.soundManager.setMute(!state.soundEnabled);
    // Phaser master volume (0-1)
    if (this.sound && 'volume' in this.sound) {
      (this.sound as any).volume = state.soundVolume / 100;
    }
  }

  private drawIconHint(g: Phaser.GameObjects.Graphics, size: number) {
    const s = size * 0.5;
    const stroke = Math.max(2, size * 0.055);
    const gold = 0xfcd34d;
    g.lineStyle(stroke, gold, 1);

    // Ampul govdesi (daire)
    g.fillStyle(gold, 0.9);
    g.fillCircle(0, -s * 0.12, s * 0.3);
    g.strokeCircle(0, -s * 0.12, s * 0.3);

    // Isik Isinlari (3 ust ve 2 yan)
    g.lineStyle(stroke * 0.8, gold, 1);
    const rays = [
      { a: -Math.PI / 2, len: s * 0.22 },
      { a: -Math.PI / 2 - 0.7, len: s * 0.18 },
      { a: -Math.PI / 2 + 0.7, len: s * 0.18 },
      { a: Math.PI, len: s * 0.2 },
      { a: 0, len: s * 0.2 },
    ];
    rays.forEach(({ a, len }) => {
      const r0 = s * 0.36;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, -s * 0.12 + Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * (r0 + len), -s * 0.12 + Math.sin(a) * (r0 + len));
      g.strokePath();
    });

    // Alt kisim (vida kismi)
    g.fillStyle(0xe2e8f0, 1);
    g.fillRect(-s * 0.12, s * 0.18, s * 0.24, s * 0.1);
    g.lineStyle(stroke * 0.6, 0x94a3b8, 1);
    g.strokeRect(-s * 0.12, s * 0.18, s * 0.24, s * 0.1);
  }

  private incrementChatUnread() {
    this.chatUnreadCount = Math.min(99, this.chatUnreadCount + 1);
    if (this.chatUnreadBadge) {
      const t = this.chatUnreadBadge.list.find(o => o instanceof Phaser.GameObjects.Text) as Phaser.GameObjects.Text | undefined;
      if (t) t.setText(String(this.chatUnreadCount));
      this.chatUnreadBadge.setVisible(true);
      this.tweens.add({
        targets: this.chatUnreadBadge,
        scale: { from: 0.6, to: 1 },
        duration: 220,
        ease: 'Back.Out',
      });
    }
  }

  private clearChatUnread() {
    this.chatUnreadCount = 0;
    if (this.chatUnreadBadge) this.chatUnreadBadge.setVisible(false);
  }

  private scoreboardContainer?: Phaser.GameObjects.Container;
  private toggleScoreboard() {
    if (!this.scoreboardContainer) {
        const bg = this.add.rectangle(0, 0, 400, 300, 0x000000, 0.9);
        const title = this.add.text(0, -120, "SKOR TABLOSU", { fontSize: '24px', color: '#ffaa00' }).setOrigin(0.5);
        
        const lines: Phaser.GameObjects.Text[] = [];
        // Create 4 placeholder lines
        for(let i=0; i<4; i++) {
             const line = this.add.text(0, -50 + (i * 40), `waiting...`, { fontSize: '20px' }).setOrigin(0.5);
             lines.push(line);
        }
        
        this.scoreboardContainer = this.add.container(this.scale.width/2, this.scale.height/2, [bg, title, ...lines]);
        this.scoreboardContainer.setDepth(10000);
        this.scoreboardContainer.setData('lines', lines);
        
        // Close on click interaction
        bg.setInteractive();
        bg.on('pointerdown', () => {
            if (this.scoreboardContainer) this.scoreboardContainer.setVisible(false);
        });

    } 
    
    // Update scores
    const lines = this.scoreboardContainer.getData('lines') as Phaser.GameObjects.Text[];
    this.players.forEach((p, i) => {
        if (lines[i]) lines[i].setText(`${p.name}: ${p.score}`);
    });
    
    this.scoreboardContainer.setVisible(!this.scoreboardContainer.visible);
  }

  private showConnectionWarning(show: boolean) {
    if (show) {
        if (!this.connectionWarningContainer) {
            const bg = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x000000, 0.8);
            bg.setOrigin(0);
            bg.setInteractive(); // Block clicks
            
            const text = this.add.text(this.scale.width/2, this.scale.height/2 - 20, "SUNUCU BAĞLANTISI KOPTU", {
                fontSize: '32px', color: '#ff0000', fontStyle: 'bold'
            }).setOrigin(0.5);
            
            const subtext = this.add.text(this.scale.width/2, this.scale.height/2 + 30, "Yeniden bağlanılıyor...", {
                fontSize: '20px', color: '#ffffff'
            }).setOrigin(0.5);
            
            this.connectionWarningContainer = this.add.container(0, 0, [bg, text, subtext]);
            this.connectionWarningContainer.setDepth(9999);
            this.connectionWarningContainer.setScrollFactor(0);
        }
        this.connectionWarningContainer.setVisible(true);
    } else {
        if (this.connectionWarningContainer) {
            this.connectionWarningContainer.setVisible(false);
        }
    }
  }





  update(_time: number, delta: number) {
      this.turnManager.tick(delta);
      
      this.playerUI.containers.forEach((container, index) => {
          if (!container) return;
          if (index === this.turnManager.currentPlayerIndex) {
              // container.setScale(1 + Math.sin(time / 200) * 0.02);
          } else {
              // container.setScale(1);
          }
      });
  }


   private handleResize(gameSize: Phaser.Structs.Size) {
      // Guard: scene destroy sonrası bile resize event fire edebilir.
      // Yalnızca camera kontrolü yeterli — scene.isActive() create sırasında
      // false dönüp initial layout'u engelliyordu.
      if (!this.cameras?.main) return;

      const width = gameSize.width;
      const height = gameSize.height;

      this.cameras.main.setViewport(0, 0, width, height);
      const centerX = width / 2;
      const centerY = height / 2;

      // Update Background
      const bg = this.children.list.find(c => c.type === 'Image' && (c as Phaser.GameObjects.Image).texture.key === 'okey-bg') as Phaser.GameObjects.Image;
      if (bg) {
          bg.setDisplaySize(width, height);
      }

      // 📱 RESPONSIVE SCALING — telefon/tablet/PC
      // Device class detection
      const isSmallPhone = width < 420;                      // iPhone SE, küçük Android
      const isPhone      = width < 768 || height < 500;      // Genel telefon landscape
      const isTablet     = !isPhone && (width < 1200 || height < 800);
      const isMobile     = isPhone; // legacy alias

      // uiScale: oyuncu kartlari, floating UI icin
      if (isSmallPhone) {
          this.uiScale = Math.max(0.45, Math.min(0.75, height / 700));
      } else if (isPhone) {
          this.uiScale = Math.max(0.5, Math.min(0.9, height / 800));
      } else if (isTablet) {
          this.uiScale = Math.max(0.7, Math.min(1.0, height / 900));
      } else {
          this.uiScale = Math.max(0.8, Math.min(1.1, height / 900));
      }

      // Very short screens (landscape phone) — tighten further
      if (height < 400) this.uiScale = Math.max(0.4, height / 750);

      // Button bumpers at bottom corners
      const btnSizeEst   = isSmallPhone ? 60 : (isPhone ? 72 : 88 * this.uiScale);
      const btnMarginEst = isSmallPhone ? 6  : (isPhone ? 10 : 18 * this.uiScale);
      const totalSideBumper = btnSizeEst + btnMarginEst + 6;

      const availableRackWidth = width - (2 * totalSideBumper);
      let targetScale = availableRackWidth / this.RACK_WIDTH;

      // Caps
      targetScale = Math.min(targetScale, 1.25);
      if (!isMobile) {
          targetScale = Math.min(targetScale, Math.max(this.uiScale, 1.0));
      }

      this.rackScale = Math.max(targetScale, 0.40); // Absolute min for visibility

      if (isSmallPhone) {
          // Çok küçük ekran — 15% daha küçült, grid sığabilsin
          this.rackScale = Math.max(this.rackScale * 0.8, 0.38);
      } else if (isPhone) {
          // Standart telefon: 10% küçült
          this.rackScale = Math.max(this.rackScale * 0.88, 0.45);
      }
      // Tablet ve PC'de normal kalsin

      // rackY: alt kenara hizali, safe-area uyumlu
      const bottomSafe = height * (isPhone ? 0.015 : 0.02);
      this.rackY = height - (90 * this.uiScale) - bottomSafe;

      if (height < 500) {
         this.rackY = height - (72 * this.uiScale) - bottomSafe;
      }
      
      // ---------------------------------------------

      // Redraw Components
      this.boardRenderer.draw(centerX, centerY, this.uiScale, this.rackScale, this.rackY, this.currentRoomSettings, this.currentDeckCount);
      this.rackManager.draw(centerX, this.rackY, this.rackScale);
      this.playerUI.draw(centerX, centerY, this.rackY, this.players, this.uiScale, this.rackScale);
      this.discardManager.setJokerInfo(this.jokerColor ?? '', this.jokerValue ?? 0);
      this.boardRenderer.setJokerInfo(this.jokerColor ?? '', this.jokerValue ?? 0);
      this.discardManager.draw(this.rackScale, this.rackY, this.uiScale);

      this.actionButtons.draw(width, this.uiScale, this.rackY, this.rackScale);
      this.rackManager.createRackSlots();
      this.rackManager.renderTiles();

      // drawBoardAreas() yeni boardContainer olusturdu — kalici setleri/ciftleri yeniden ciz
      this.boardRenderer.rerenderPlacedBoardItems();
      
      if (this.dropZoneGraphic) this.dropZoneGraphic.clear();
   }



  private updateModeLabels() {
      if (!this.currentRoomSettings) return;
      const isCoop = this.currentRoomSettings.gameMode === 'Co-op';
      const isAssisted = this.currentRoomSettings.isAssisted !== false; 
      const isFolded = this.currentRoomSettings.isFolded !== false;     

      this.boardRenderer.modeLabelObjects.forEach(obj => {
          if (obj.type === 'mode') {
              obj.text.setText(isCoop ? "Eşli" : "Tek");
              obj.bg.setFillStyle(isCoop ? 0x7e22ce : 0x05294a);
          } else if (obj.type === 'assisted') {
              obj.text.setText(isAssisted ? "Yardımlı" : "Yardımsız");
              obj.bg.setFillStyle(isAssisted ? 0x16a34a : 0x475569);
          } else if (obj.type === 'folded') {
              obj.text.setText(isFolded ? "Katlamalı" : "Katlamasız");
              obj.bg.setFillStyle(isFolded ? 0xb91c1c : 0x05294a);
          }
      });
  }


  /** CSS injector — bir kez çalışır */
  private injectToastStyles() {
    if (document.getElementById('okt-styles')) return;
    const s = document.createElement('style');
    s.id = 'okt-styles';
    s.textContent = `
      @keyframes okt-in  { from { transform:translateX(60px) scale(.94); opacity:0; } to { transform:translateX(0) scale(1); opacity:1; } }
      @keyframes okt-out { from { transform:translateX(0) scale(1);      opacity:1; } to { transform:translateX(60px) scale(.94); opacity:0; } }
      @keyframes okt-bar { from { width:100%; } to { width:0%; } }

      #okt-root {
        position: absolute;
        top: 14px;
        right: 14px;
        z-index: 8500;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        pointer-events: none;
        font-family: 'Inter','Segoe UI',system-ui,sans-serif;
      }
      .okt-toast {
        position: relative;
        display: flex;
        align-items: flex-start;
        gap: 11px;
        padding: 12px 16px 16px;
        min-width: 220px;
        max-width: 300px;
        background: linear-gradient(135deg,#0d1b2e 0%,#091426 100%);
        border: 1px solid rgba(255,255,255,.07);
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.03);
        animation: okt-in .28s cubic-bezier(.34,1.28,.64,1) both;
        overflow: hidden;
      }
      .okt-toast.okt-hiding { animation: okt-out .2s ease-in both; }
      .okt-accent {
        position: absolute;
        top: 0; left: 0; right: 0;
        height: 2px;
      }
      .okt-toast.info  .okt-accent { background: linear-gradient(90deg,#1e3a5f,#3b82f6,#60a5fa); }
      .okt-toast.error .okt-accent { background: linear-gradient(90deg,#7f1d1d,#ef4444,#f87171); }
      .okt-icon {
        font-size: 20px;
        line-height: 1;
        flex-shrink: 0;
        margin-top: 1px;
      }
      .okt-body { flex: 1; }
      .okt-msg {
        font-size: 13px;
        font-weight: 600;
        color: #e2e8f0;
        line-height: 1.45;
      }
      .okt-toast.error .okt-msg { color: #fca5a5; }
      .okt-progress {
        position: absolute;
        bottom: 0; left: 0;
        height: 2px;
        border-radius: 0 1px 1px 0;
      }
      .okt-toast.info  .okt-progress { background: #3b82f6; }
      .okt-toast.error .okt-progress { background: #ef4444; }
    `;
    document.head.appendChild(s);
  }

  private showToast(message: string, variant: "info" | "error" = "info") {
    this.injectToastStyles();

    // Toast container (tüm toastlar burada yığılır)
    const canvas = document.querySelector('canvas');
    const parent = canvas?.parentElement || document.body;
    let root = document.getElementById('okt-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'okt-root';
      parent.appendChild(root);
    }

    // İkon seç
    const icon =
      variant === 'error' ? '⚠️'
      : message.includes('Sıra Sizde') || message.includes('sıra sizde') ? '🎯'
      : message.includes('seri') || message.includes('Seri') ? '🎴'
      : message.includes('çift') || message.includes('Çift') ? '♦️'
      : message.includes('kazandı') || message.includes('Kazandı') || message.includes('bitti') ? '🏆'
      : message.includes('taş çek') || message.includes('desteden') ? '🃏'
      : message.includes('Bağlan') || message.includes('bağlan') ? '🔌'
      : 'ℹ️';

    const duration = 2800;
    const toast = document.createElement('div');
    toast.className = `okt-toast ${variant}`;
    toast.innerHTML = `
      <div class="okt-accent"></div>
      <div class="okt-icon">${icon}</div>
      <div class="okt-body">
        <div class="okt-msg">${message}</div>
      </div>
      <div class="okt-progress" style="animation:okt-bar ${duration}ms linear forwards;"></div>
    `;

    root.appendChild(toast);

    // Eski Phaser toastı temizle (uyumluluk)
    if (this.toastCont) { this.toastCont.destroy(); this.toastCont = undefined; }

    setTimeout(() => {
      toast.classList.add('okt-hiding');
      setTimeout(() => toast.remove(), 200);
    }, duration);
  }












  private colorToHex(color: OkeyColor): number {
    switch (color) {
      case "red":
        return 0xdc2626;
      case "blue":
        return 0x1d4ed8;
      case "black":
        return 0x111827;
      case "yellow":
        return 0xeab308;
      case "joker":
      default:
        return 0xf97316;
    }
  }
  // Helper to create a non-interactive visual tile



  private clearTable() {
      // Clear visual tiles on rack
      this.tiles = [];
      this.tileContainerGroup.clear(true, true);
      
      // Clear discard piles via manager
      this.discardManager.clearAll();
  }

  private resultOverlay: GameResultOverlay | null = null;


  private leaveRoom() {
      console.log("Leaving room...");
      if (this.network && this.network.socket) {
          this.network.socket.disconnect();
      }
      this.scene.start("lobby");
  }


  private showRestartTimer(seconds: number) {
      if (this.resultOverlay) {
          this.resultOverlay.startRestartSequence(seconds, () => {
               console.log("Restart timer finished.");
          });
      }
      this.showToast(`Yeni oyun ${seconds} saniye içinde başlayacak...`, "info");
  }

  private requestUndo() {
      if (!this.roomId) return;
      if (this.turnManager.currentPlayerIndex !== this.myPlayerIndex) {
          this.showToast('Sıranız değil!', 'error');
          return;
      }
      // Server son aksiyona bakarak dispatch eder (open/process/batch_process)
      this.network.undoAction(this.roomId);
  }

  private processAllProcessableTiles() {
      const me = this.players[this.myPlayerIndex];
      if (!me) return;
      if (!me.hasOpenedSeries && !me.hasOpenedPairs) {
          this.showToast('Önce elinizi açmalısınız.', 'error');
          return;
      }
      if (this.turnManager.currentPlayerIndex !== this.myPlayerIndex) {
          this.showToast('Sıranız değil!', 'error');
          return;
      }

      // Guncel liste: checkProcessableTiles'in son markladigi
      this.rackManager.checkProcessableTiles();

      const processable = this.tiles.filter(t =>
        t.container && t.container.getData('processable') === true,
      );

      if (processable.length === 0) {
          this.showToast('İşlenecek taş yok.', 'info');
          return;
      }

      this.showToast(`${processable.length} taş işleniyor…`, 'info');

      // Toplu isleme — batch flag true → server undo'yu kapatir
      processable.forEach((t, i) => {
          setTimeout(() => {
              if (!t.container) return;
              const targetPlayerId = t.container.getData('targetPlayerId');
              const targetSetIndex = t.container.getData('targetSetIndex');
              const targetPos = t.container.getData('targetPos');
              if (targetPlayerId === undefined || targetSetIndex === undefined) return;

              this.network.socket.emit('process_tile', {
                  roomId: this.roomId,
                  tileId: t.id,
                  targetPlayerId,
                  targetSetIndex,
                  position: targetPos,
                  batch: true,
                  userId: this.network.userId,
              });

              // Optimistic local remove
              t.container.destroy();
              const idx = this.tiles.findIndex(x => x.id === t.id);
              if (idx !== -1) this.tiles.splice(idx, 1);
          }, i * 280);
      });
  }

}

