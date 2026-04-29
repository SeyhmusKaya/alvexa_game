// src/game/NetworkManager.ts
import { io, Socket } from "socket.io-client";
import { getStoredToken, getStoredProfile } from "./ui/LoginModal";

export class NetworkManager {
  public socket: Socket;
  private scene: Phaser.Scene;
  public userId: string;   // artik senkron olarak set edilir, null degil

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    // SENKRON userId init — login yapilmissa JWT user id'si kullan, yoksa guest.
    const profile = getStoredProfile();
    if (profile) {
      this.userId = `u${profile.id}`;
      // localStorage'a da yazip refresh'te tutarli kalsin
      localStorage.setItem("okey_user_id", this.userId);
    } else {
      let userId = localStorage.getItem("okey_user_id");
      if (!userId) {
        userId = "user_" + Math.random().toString(36).substring(2, 11);
        localStorage.setItem("okey_user_id", userId);
      }
      this.userId = userId;
    }

    // JWT token varsa handshake auth'a ekle
    const token = getStoredToken();
    this.socket = io("http://localhost:3000", {
      transports: ["websocket"],
      path: "/socket.io",
      auth: token ? { token } : {},
    });

    this.setupListeners();
  }

  public setScene(scene: Phaser.Scene) {
    this.scene = scene;
  }

  private setupListeners() {
    this.socket.on("connect", () => {
      // userId zaten constructor'da senkron init edildi — tekrar setlemiyoruz
      this.scene.events.emit("connection_restored");
      this.scene.events.emit("socket_connected", { socketId: this.socket.id, userId: this.userId });
    });

    this.socket.on("connect_error", (err) => {
      console.error("Connection Failed:", err);
      this.scene.events.emit("connection_lost", err);
    });

    this.socket.on("disconnect", (reason) => {
      console.warn("Disconnected:", reason);
      this.scene.events.emit("connection_lost", reason);
    });

    this.socket.on("room_list", (data) => {
      this.scene.events.emit("room_list", data);
    });

    this.socket.on("league_list", (data) => {
      this.scene.events.emit("league_list", data);
    });

    this.socket.on("league_rooms", (data) => {
      this.scene.events.emit("league_rooms", data);
    });

    this.socket.on("user_stats", (data) => {
      this.scene.events.emit("user_stats", data);
    });

    this.socket.on("game_history", (data) => {
      this.scene.events.emit("game_history", data);
    });

    this.socket.on("room_state", (data: any) => {
      const room = data.room || data;
      const myPlayerIndex = data.myPlayerIndex !== undefined ? data.myPlayerIndex : 0;
      const countdownInfo = data.countdownInfo ?? null;

      this.scene.events.emit("room_state", { room, myPlayerIndex, countdownInfo });
      this.scene.events.emit("room_joined", { room, myPlayerIndex });

      // Oyun zaten baslamissa game_started tetikle (yeniden baglanan oyuncu icin)
      if (room.isGameStarted) {
        this.scene.events.emit("game_started", {
          roomId: room.id,
          deckCount: room.deckCount ?? (room.deck ? room.deck.length : 0),
          indicator: room.indicator,
          jokerColor: room.jokerColor,
          jokerValue: room.jokerValue,
          players: room.players,
          myPlayerIndex: myPlayerIndex,
          settings: room.settings,
          turnIndex: room.turnIndex,
          currentRound: room.currentRound,
        });
      }
    });

    this.socket.on("player_joined", (data) => {
      this.scene.events.emit("player_joined", data);
    });

    this.socket.on("game_started", (data) => {
      this.scene.events.emit("game_started", data);
    });

    this.socket.on("hand_update", (data: any) => {
      this.scene.events.emit("hand_update", data);
    });

    // Server-authoritative "senin oyuncu index'in" emit'i (game_started sonrasi kisisel)
    this.socket.on("your_player_index", (data: any) => {
      this.scene.events.emit("your_player_index", data);
    });

    this.socket.on("draw_success", (data: any) => {
      this.scene.events.emit("draw_success", data);
    });

    this.socket.on("player_drew", (data) => {
      this.scene.events.emit("player_drew", data);
    });

    this.socket.on("player_discarded", (data) => {
      this.scene.events.emit("player_discarded", data);
    });

    this.socket.on("player_opened_series", (data) => {
      this.scene.events.emit("open_series_success", data);
    });

    this.socket.on("player_opened_pairs", (data) => {
      this.scene.events.emit("open_pairs_success", data);
    });

    this.socket.on("player_picked_discard", (data) => {
      this.scene.events.emit("player_picked_discard", data);
    });

    this.socket.on("player_reverted_discard", (data) => {
      this.scene.events.emit("player_reverted_discard", data);
    });

    this.socket.on("tile_processed", (data) => {
      this.scene.events.emit("tile_processed", data);
    });

    this.socket.on("player_skipped_open", (data) => {
      this.scene.events.emit("player_skipped_open", data);
    });

    this.socket.on("joker_swapped", (data) => {
      this.scene.events.emit("joker_swapped", data);
    });

    this.socket.on("round_cancelled", (data) => {
      this.scene.events.emit("round_cancelled", data);
    });

    this.socket.on("player_score_update", (data) => {
      this.scene.events.emit("player_score_update", data);
    });

    this.socket.on("player_left", (data) => {
      this.scene.events.emit("player_left", data);
    });

    // round_ended tek bir yerde tanimlaniyor (BUG-002 fix)
    this.socket.on("round_ended", (data: any) => {
      this.scene.events.emit("round_ended", data);
    });

    // game_over tek bir yerde tanimlaniyor (BUG-002 fix)
    this.socket.on("game_over", (data: any) => {
      this.scene.events.emit("game_over", data);
    });

    this.socket.on("error", (data: any) => {
      this.scene.events.emit("server_error", data);
    });

    this.socket.on("series_opened", (data) => {
      this.scene.events.emit("series_opened", data);
    });

    this.socket.on("pairs_opened", (data) => {
      this.scene.events.emit("pairs_opened", data);
    });

    this.socket.on("new_chat_message", (data) => {
      this.scene.events.emit("new_chat_message", data);
    });

    this.socket.on("player_took_back", (data) => {
      this.scene.events.emit("player_took_back", data);
    });

    this.socket.on("player_undid_process", (data) => {
      this.scene.events.emit("player_undid_process", data);
    });

    this.socket.on("hint_response", (data) => {
      this.scene.events.emit("hint_response", data);
    });

    this.socket.on("new_emoji", (data) => {
      this.scene.events.emit("new_emoji", data);
    });
  }

  public listRooms() {
    this.socket.emit("list_rooms");
  }

  public listLeagues() {
    this.socket.emit("list_leagues");
  }

  public listRoomsByLeague(leagueId: string) {
    this.socket.emit("list_rooms_by_league", { leagueId });
  }

  public getUserStats(username: string) {
    this.socket.emit("get_user_stats", { username });
  }

  public getGameHistory(username: string, limit: number = 20) {
    this.socket.emit("get_game_history", { username, limit });
  }

  public joinRoom(roomId: string, name: string, userId: string, roomSettings?: any, autoStart: boolean = false) {
    this.socket.emit("join_room", { roomId, name, userId, roomSettings, autoStart });
  }

  public drawTile(roomId: string) {
    if (!roomId) {
      console.error("NetworkManager: drawTile called with empty roomId!");
      return;
    }
    this.socket.emit("draw_tile", { roomId, userId: this.userId });
  }

  public discardTile(roomId: string, tileId: number) {
    this.socket.emit("discard_tile", { roomId, tileId, userId: this.userId });
  }

  public startGame(roomId: string) {
    this.socket.emit("start_game", { roomId });
  }

  public openSeries(roomId: string, sets: any[][], userId?: string) {
    this.socket.emit("open_series", { roomId, sets, userId });
  }

  public openPairs(roomId: string, pairs: any[][], userId?: string) {
    this.socket.emit("open_pairs", { roomId, pairs, userId });
  }

  public finishHand(roomId: string, tileId: number) {
    this.socket.emit("finish_hand", { roomId, tileId });
  }

  public pickDiscard(roomId: string) {
    this.socket.emit("pick_discard", { roomId, userId: this.userId });
  }

  public revertPickDiscard(roomId: string) {
    this.socket.emit("revert_pick_discard", { roomId, userId: this.userId });
  }

  public processTile(
    roomId: string,
    tileId: number,
    targetPlayerId: string,
    targetSetIndex: number,
    position?: 'start' | 'end',
    opts: { batch?: boolean } = {},
  ) {
    this.socket.emit("process_tile", {
      roomId,
      tileId,
      targetPlayerId,
      targetSetIndex,
      position,
      batch: !!opts.batch,
      userId: this.userId,
    });
  }

  public skipOpen(roomId: string) {
    this.socket.emit("skip_open", { roomId, userId: this.userId });
  }

  public swapJoker(roomId: string, replacementTileId: number, targetPlayerIndex: number, targetSetIndex: number) {
    this.socket.emit("swap_joker", {
      roomId,
      replacementTileId,
      targetPlayerIndex,
      targetSetIndex,
      userId: this.userId,
    });
  }

  public sendChatMessage(roomId: string, message: string) {
    this.socket.emit("chat_message", { roomId, message, userId: this.userId });
  }

  public undoAction(roomId: string) {
    this.socket.emit("undo_action", { roomId, userId: this.userId });
  }

  public requestHint(roomId: string) {
    this.socket.emit("hint_request", { roomId, userId: this.userId });
  }

  public sendEmoji(roomId: string, emojiId: number) {
    this.socket.emit("send_emoji", { roomId, emojiId, userId: this.userId });
  }

  public destroy() {
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}
