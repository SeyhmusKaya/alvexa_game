import {
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { UsePipes, ValidationPipe, Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { GameService } from './game.service';
import { AuthService } from '../auth/auth.service';
import { MetricsService } from '../metrics/metrics.service';
import { JoinRoomDto } from './dto/join-room.dto';
import { RoomIdDto } from './dto/room-id.dto';
import { DiscardTileDto } from './dto/discard-tile.dto';
import { OpenSeriesDto } from './dto/open-series.dto';
import { OpenPairsDto } from './dto/open-pairs.dto';
import { ProcessTileDto } from './dto/process-tile.dto';
import { FinishHandDto } from './dto/finish-hand.dto';
import { SkipOpenDto } from './dto/skip-open.dto';
import { SwapJokerDto } from './dto/swap-joker.dto';
import { ChatMessageDto } from './dto/chat-message.dto';
import { TakeBackDto } from './dto/take-back.dto';
import { HintRequestDto } from './dto/hint-request.dto';
import { SendEmojiDto } from './dto/send-emoji.dto';
import { checkRateLimit } from './ws-rate-limit';
import type { GameRoom, Player, GameSettings } from './game.types';
import type { OkeyTile } from './game.logic';

// ---------------------------------------------------------------------------
// Local helper types — servis metodlarinin infer edilen union tiplerini
// gateway'de `as any` olmadan kullanabilmek icin minimal interface'ler.
// ---------------------------------------------------------------------------
interface RoundEndFields {
  roundEnded: true;
  room: GameRoom;
  winnerIndices: number[];
  isDraw: boolean;
  scores: number[];
  reason: string;
  prizeWon?: number;
  gameOver?: boolean;
  currentRound?: number;
  totalRounds?: number;
  scoresTable?: Array<{ name: string; score: number } | null>;
  discardedTile?: OkeyTile;
  okeyDiscarded?: boolean;
  entryFee?: number;
}

interface DrawSuccess { room: GameRoom; tile: OkeyTile }
interface DiscardSuccess { room: GameRoom; discardedTile: OkeyTile; okeyDiscarded?: boolean }
interface OpenPairsSuccess { room: GameRoom; player: Player; roundCancelled?: boolean }
interface FinishHandSuccess { room: GameRoom; gameOver?: boolean; nextRound?: boolean; currentRound?: number; totalRounds?: number }
interface RevertSuccess { success: true; tile?: OkeyTile; playerIndex?: number; penalty?: number }

@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true
  }
})
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(GameGateway.name);

  constructor(
    private readonly gameService: GameService,
    private readonly authService: AuthService,
    private readonly metrics: MetricsService,
  ) {}

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    this.metrics.activeSockets.inc();

    // JWT handshake — opsiyonel. Token varsa dogrula, gecersizse guest olarak devam.
    // (Guest flow bozulmasin diye disconnect atmıyoruz; gelecekte guard'i zorunlu yapabiliriz.)
    const token = (client.handshake.auth as { token?: string })?.token
      || (client.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (token) {
      try {
        const payload = await this.authService.verifyToken(token);
        client.data = client.data || {};
        client.data.auth = {
          userId: payload.sub,
          username: payload.username,
          role: payload.role,
        };
        this.logger.log(`[Auth] ${client.id} authenticated as ${payload.username} (id=${payload.sub}, role=${payload.role})`);
      } catch (err: unknown) {
        this.logger.warn(`[Auth] ${client.id} invalid token: ${(err as Error)?.message || String(err)}`);
        // Gecersiz token → guest muamele. Client isterse yeniden login olur.
      }
    }

    // WS-level rate limit middleware — her gelen message icin cooldown check
    // Client flood yaparsa ilk limitlenen event'ten sonra o event reject edilir (error emit + socket'a geri).
    client.use((packet, next) => {
      const eventName = Array.isArray(packet) ? packet[0] : undefined;
      if (!eventName || typeof eventName !== 'string') return next();

      // Prometheus counter — her WS event (rate-limit check'ten once)
      this.metrics.wsEvents.inc({ event: eventName });

      // userId yoksa socket.id fallback — herkes koruma altinda
      const payload: Record<string, unknown> | null = Array.isArray(packet) && packet.length > 1 ? packet[1] as Record<string, unknown> : null;
      const identity = (payload && typeof payload.userId === 'string')
        ? payload.userId
        : client.id;

      if (!checkRateLimit(identity, eventName)) {
        this.logger.warn(`[RateLimit] BLOCKED ${identity} on ${eventName}`);
        client.emit('error', { message: 'Çok hızlı istek gönderildi. Lütfen bekleyin.' });
        return; // Drop — handler cagirilmaz
      }
      next();
    });
  }

  /** Tüm odaya countdown gönderir, sonra oyunu başlatır */
  private scheduleRoundStart(roomId: string, isNextRound: boolean, currentRound: number, totalRounds: number) {
    const COUNTDOWN = 5;
    const SCENE_READY_DELAY = isNextRound ? 0 : 600;

    // Duplicate guard: odanın durumunu doğrudan kontrol et
    const roomSnap = this.gameService.getRoom(roomId);
    if (!roomSnap) return;
    if (roomSnap.isGameStarted || roomSnap.pendingStart) {
      this.logger.log(`[scheduleRoundStart] Skip: room ${roomId} already ${roomSnap.isGameStarted ? 'started' : 'pending'}`);
      return;
    }
    roomSnap.pendingStart = true;

    setTimeout(() => {
      const room = this.gameService.getRoom(roomId);
      if (!room) return;

      this.server.to(roomId).emit('game_countdown', {
        seconds: COUNTDOWN,
        isNextRound,
        currentRound,
        totalRounds,
        players: room.players.map((p: Player | null) => p ? { name: p.name, isBot: p.isBot } : null),
      });
    }, SCENE_READY_DELAY);

    setTimeout(() => {
      const newRoom = this.gameService.startGame(roomId, isNextRound);
      if (!newRoom) {
        // startGame failed: release pending flag
        if (roomSnap) roomSnap.pendingStart = false;
        return;
      }
      newRoom.pendingStart = false;

      this.server.to(roomId).emit('game_started', {
        roomId: newRoom.id,  // ← Client bu ile bu.roomId'yi gunceller
        deckCount: newRoom.deck.length,
        indicator: newRoom.indicator,
        jokerColor: newRoom.jokerColor,
        jokerValue: newRoom.jokerValue,
        settings: newRoom.settings,
        players: newRoom.players.map((p: Player | null) => {
          if (!p) return null;
          return {
            id: p.id, userId: p.userId, name: p.name, isBot: p.isBot,
            score: p.score, chips: p.chips, handCount: p.hand.length,
            openedSets: p.openedSets, openedPairs: p.openedPairs,
            roundScores: p.roundScores, hand: [],
          };
        }),
        turnIndex: newRoom.turnIndex,
        currentRound: newRoom.currentRound,
        totalRounds: newRoom.settings.totalRounds,
      });

      // Her oyuncuya kendi elini + kendi slot index'ini gönder
      newRoom.players.forEach((p: Player | null, idx: number) => {
        if (!p || p.isBot) return;
        this.server.to(p.id).emit('hand_update', { hand: p.hand });
        this.server.to(p.id).emit('your_player_index', {
            myPlayerIndex: idx,
            roomId: newRoom.id,
        });
      });

      this.gameService.startTurnTimer(newRoom, (r) => this.onTurnTimeout(r));

      if (newRoom.players[newRoom.turnIndex]?.isBot) {
        setTimeout(() => this.triggerBotTurn(roomId, newRoom!), 100);
      }
    }, SCENE_READY_DELAY + COUNTDOWN * 1000);
  }

  async handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    this.metrics.activeSockets.dec();

    const result = await this.gameService.removePlayer(client.id);

    if (result && !result.roomClosed) {
      // Notify remaining players in the room
      this.server.to(result.roomId).emit('player_left', {
        playerIndex: result.playerIndex
      });
    } else if (result?.roomClosed) {
      this.logger.log(`[Disconnect] Room ${result.roomId} closed — no broadcast needed.`);
    }
  }

  @SubscribeMessage('list_rooms')
  handleListRooms(client: Socket) {
    const rooms = this.gameService.getRooms();
    client.emit('room_list', rooms);
  }

  @SubscribeMessage('list_leagues')
  handleListLeagues(client: Socket) {
    const leagues = this.gameService.getLeaguesWithStats();
    client.emit('league_list', leagues);
  }

  @SubscribeMessage('list_rooms_by_league')
  handleListRoomsByLeague(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { leagueId: string },
  ) {
    try {
      const rooms = this.gameService.getRoomsByLeague(payload?.leagueId);
      client.emit('league_rooms', { leagueId: payload?.leagueId, rooms });
    } catch (err) {
      this.logger.error('[list_rooms_by_league] Error:', err);
      client.emit('league_rooms', { leagueId: payload?.leagueId, rooms: [] });
    }
  }

  @SubscribeMessage('get_user_stats')
  async handleGetUserStats(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { username: string },
  ) {
    this.logger.log(`[get_user_stats] username=${payload?.username}`);
    try {
      const stats = await this.gameService.getUserStats(payload?.username);
      client.emit('user_stats', stats);
    } catch (err) {
      this.logger.error('[get_user_stats] Error:', err);
      client.emit('user_stats', null);
    }
  }

  @SubscribeMessage('get_game_history')
  async handleGetGameHistory(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { username: string; limit?: number },
  ) {
    this.logger.log(`[get_game_history] username=${payload?.username} limit=${payload?.limit}`);
    try {
      const history = await this.gameService.getUserGameHistory(payload?.username, payload?.limit || 20);
      this.logger.log(`[get_game_history] returning ${history.length} records for ${payload?.username}`);
      client.emit('game_history', history);
    } catch (err) {
      this.logger.error('[get_game_history] Error:', err);
      client.emit('game_history', []);
    }
  }

  @SubscribeMessage('join_room')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinRoomDto,
  ) {
    const { roomId, name, userId, roomSettings, autoStart } = payload;
    if (userId) client.data.userId = userId; // Persist for draw/discard validation
    const result = await this.gameService.joinRoom(client, roomId, name, userId, roomSettings as GameSettings | undefined);

    if ('error' in result) {
      client.emit('error', { message: result.error });
      return;
    }

    client.join(roomId);
    
    // Broadcast to room that a player joined
    this.server.to(roomId).emit('player_joined', {
      playerIndex: result.playerIndex,
      player: result.room.players[result.playerIndex],
    });

    // Check Auto-Start: countdown goster, sonra oyunu basalt
    if (autoStart) {
        this.logger.log(`Auto-starting game for room ${roomId} with countdown`);
        this.scheduleRoundStart(roomId, false, 1, result.room.settings?.totalRounds || 1);
    }

    // Check if game is running but needs Timer initialization (e.g. after restart/reconnect)
    if (result.room.isGameStarted) {
    // ... (rest of logic)
        if (!result.room.timer) {
             this.logger.log("Game active but no timer. Starting timer...");
             this.gameService.startTurnTimer(result.room, (r) => this.onTurnTimeout(r));
        }

        // If client just joined an already started game, we might want to send 'game_started' 
        // to them specifically so their UI builds the board (NetworkManager expects it).
        // OR rely on 'room_state' -> if room.isGameStarted -> triggers 'game_started' event on client.
        // But let's be safe and emit it if it's the specific user joining?
        // Actually, NetworkManager handles 'room_state' by emitting 'game_started'.
        // So we just ensure serverside state is correct.
        
        // Ensure bot is triggered if it's bot turn (and timer wasn't running)
        const currentPlayer = result.room.players[result.room.turnIndex];
        if (currentPlayer && currentPlayer.isBot && !result.room.timer) {
             this.triggerBotTurn(roomId, result.room);
        }
    }

    // Helper to serialize room without circular references
    // GIZLILIK: deck icerigi ve diger oyuncularin elleri gizlenir
    const serializeRoomForPlayer = (room: GameRoom, myIndex: number) => ({
      id: room.id,
      players: room.players.map((p: Player | null, idx: number) => {
        if (!p) return null;
        return {
          ...p,
          hand: idx === myIndex ? p.hand : [], // Sadece kendi eli gorulur
        };
      }),
      deckCount: room.deck ? room.deck.length : 0, // Sadece kart sayisi
      discardPiles: room.discardPiles,
      indicator: room.indicator,
      jokerColor: room.jokerColor,
      jokerValue: room.jokerValue,
      turnIndex: room.turnIndex,
      isGameStarted: room.isGameStarted,
      settings: room.settings,
      currentRound: room.currentRound,
      maxSeriesOpenValue: room.maxSeriesOpenValue,
      maxPairOpenCount: room.maxPairOpenCount,
      turnStartTime: room.turnStartTime
    });

    // Send room state to the joining player (only their own hand visible)
    // autoStart ise countdownInfo ekle -- Okey101Scene bu bilgiyi create() icinde kullanir
    client.emit('room_state', {
        room: serializeRoomForPlayer(result.room, result.playerIndex),
        myPlayerIndex: result.playerIndex,
        ...(autoStart ? {
          countdownInfo: {
            seconds: 5,
            isNextRound: false,
            currentRound: 1,
            totalRounds: result.room.settings?.totalRounds || 1,
            players: result.room.players.map((p: Player | null) => p ? { name: p.name, isBot: p.isBot } : null),
          }
        } : {}),
    });
  }
  @SubscribeMessage('start_game')
  handleStartGame(
    @ConnectedSocket() _client: Socket,
    @MessageBody() payload: RoomIdDto,
  ) {
    const room = this.gameService.startGame(payload.roomId);
    if (!room) return;

    this.broadcastGameStarted(payload.roomId, room);
  }

  /**
   * game_started broadcast + timer kurulumu + bot turu + her oyuncuya kendi eli.
   * Hem handleStartGame hem de scheduleAutoRestart callback'i buradan cagirir (BUG-006 fix).
   */
  private broadcastGameStarted(roomId: string, room: GameRoom) {
    // Timer
    this.gameService.startTurnTimer(room, (r) => this.onTurnTimeout(r));

    // AutoRestart callback: game-over'dan sonra yeni game basladiginda da broadcast yapmak icin
    room.onAutoRestart = (r: GameRoom) => this.broadcastGameStarted(roomId, r);

    // Bot turu kontrolu
    if (room.players[room.turnIndex]?.isBot) {
        setTimeout(() => {
            this.triggerBotTurn(roomId, room);
        }, 100);
    }

    // Broadcast game_started to all players WITHOUT hands (gizlilik)
    this.server.to(roomId).emit('game_started', {
      roomId: room.id,
      deckCount: room.deck.length,
      indicator: room.indicator,
      jokerColor: room.jokerColor,
      jokerValue: room.jokerValue,
      settings: room.settings,
      players: room.players.map((p: Player | null) => {
        if (!p) return null;
        return {
          id: p.id,
          userId: p.userId,
          name: p.name,
          isBot: p.isBot,
          score: p.score,
          chips: p.chips,
          handCount: p.hand.length,
          openedSets: p.openedSets,
          openedPairs: p.openedPairs,
          roundScores: p.roundScores,
          hand: [],
        };
      }),
      turnIndex: room.turnIndex,
      currentRound: room.currentRound,
      totalRounds: room.settings.totalRounds,
    });

    // Her oyuncuya kendi elini ayri gonder
    room.players.forEach((p: Player | null) => {
      if (!p || p.isBot) return;
      this.server.to(p.id).emit('hand_update', { hand: p.hand });
    });
  }

  @SubscribeMessage('draw_tile')
  handleDrawTile(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: RoomIdDto,
  ) {
    const result = this.gameService.drawTile(payload.roomId, client.id, payload.userId || client.data?.userId) as { error: string } | RoundEndFields | DrawSuccess;
    if ('error' in result) {
      client.emit('error', { message: result.error });
      return;
    }

    if ('roundEnded' in result) {
         // Emit Round End
         this.server.to(payload.roomId).emit('round_ended', {
             winnerIndex: result.winnerIndices && result.winnerIndices.length === 1 ? result.winnerIndices[0] : -1,
             winnerIndices: result.winnerIndices,
             isDraw: result.isDraw,
             scores: result.scores,
             reason: result.reason,
             nextRoundIn: 10,
             scoresTable: result.room.players.map((p: Player | null) => p ? { name: p.name, score: p.score } : null),
             prizeWon: result.prizeWon
         });

         if (result.gameOver) {
             this.server.to(payload.roomId).emit('game_over', {
                scores: result.scores,
                winnerIndices: result.winnerIndices,
                isDraw: result.isDraw
             });
         } else {
             const room = this.gameService.getRoom(payload.roomId);
             this.scheduleRoundStart(payload.roomId, true, (room?.currentRound ?? 1) + 1, room?.settings?.totalRounds ?? 1);
         }
         return;
    }

    // Notify room that player drew a tile (don't show tile content to others!)
    client.to(payload.roomId).emit('player_drew', {
      playerIndex: result.room.turnIndex,
      deckCount: result.room.deck.length
    });

    // Send the tile ONLY to the drawer
    client.emit('draw_success', { tile: result.tile, deckCount: result.room.deck.length });
  }

  @SubscribeMessage('discard_tile')
  handleDiscardTile(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: DiscardTileDto,
  ) {
    const result = this.gameService.discardTile(payload.roomId, client.id, payload.tileId, payload.userId || client.data?.userId) as { error: string } | RoundEndFields | DiscardSuccess;
    if ('error' in result) {
      client.emit('error', { message: result.error });
      return;
    }

    // CHECK ROUND END
    if ('roundEnded' in result) {
         // Emit the final discard
         this.server.to(payload.roomId).emit('player_discarded', {
            playerIndex: result.room.players.findIndex(p => p && p.id === client.id), // Ensure correct discarder index
            discardedTile: result.discardedTile,
            nextTurnIndex: -1,
            okeyDiscarded: result.okeyDiscarded // Pass flag
         });

         // Emit Round End - DO NOT send room object (circular reference!)
         this.server.to(payload.roomId).emit('round_ended', {
             winnerIndex: result.winnerIndices && result.winnerIndices.length === 1 ? result.winnerIndices[0] : -1,
             winnerIndices: result.winnerIndices,
             isDraw: result.isDraw,
             scores: result.scores,
             scoresTable: result.scoresTable, // Already provided by service
             reason: result.reason,
             gameOver: result.gameOver,
             currentRound: result.currentRound,
             totalRounds: result.totalRounds,
             entryFee: result.entryFee,
             prizeWon: result.prizeWon
         });

         if (result.gameOver) {
             this.server.to(payload.roomId).emit('game_over', { 
                 winnerIndex: result.winnerIndices && result.winnerIndices.length === 1 ? result.winnerIndices[0] : -1,
                 winnerIndices: result.winnerIndices,
                 isDraw: result.isDraw
             });
         } else {
             this.scheduleRoundStart(payload.roomId, true, (result.currentRound ?? 1) + 1, result.totalRounds ?? 1);
         }
         return;
    }

    // Normal Discard
    this.server.to(payload.roomId).emit('player_discarded', {
      playerIndex: result.room.players.findIndex(p => p && p.id === client.id),
      discardedTile: result.discardedTile,
      nextTurnIndex: result.room.turnIndex,
      okeyDiscarded: result.okeyDiscarded // Pass flag
    });
    
    // Trigger Bot for next turn
    const nextPlayer = result.room.players[result.room.turnIndex];
    if (nextPlayer && nextPlayer.isBot) {
        this.triggerBotTurn(payload.roomId, result.room);
    }
  }

  private triggerBotTurn(roomId: string, room: GameRoom) {
    // Start timer for bot as well? Yes, to keep consistent state, though likely won't hit.
    // Actually, bot handles itself. 
    // But if we use "Turn Timer" for everyone, we must ensure it's running.
    
    setTimeout(() => {
        const botIndex = room.turnIndex;
        const botPlayer = room.players[botIndex];
        if (!botPlayer || !botPlayer.isBot) return;

        const result = this.gameService.playBotTurn(room, botIndex);
        if (result.error) {
            this.logger.error('Bot turn error:', result.error);
            return;
        }

        // Deste bitti — bot çekemedi, round'u bitir
        if (result.deckEmpty) {
            this.logger.log(`[triggerBotTurn] Deck empty, finalizing round for ${roomId}`);
            if (room.timer) { clearTimeout(room.timer); room.timer = null; }
            const payload = this.gameService.finalizeRoundDeckEmpty(room);
            this.server.to(roomId).emit('round_ended', payload);

            if (payload.gameOver) {
                this.server.to(roomId).emit('game_over', {
                    winnerIndex: payload.winnerIndices.length === 1 ? payload.winnerIndices[0] : -1,
                    winnerIndices: payload.winnerIndices,
                    isDraw: payload.isDraw,
                });
            } else {
                // Sonraki round'u zamanla
                this.scheduleRoundStart(roomId, true, payload.currentRound + 1, payload.totalRounds);
            }
            return;
        }

        // Only emit if drawn? Bot plays automatically.
        // Usually bot draws then discards immediately.
        if (result.drawnTile) {
            this.server.to(roomId).emit('player_drew', {
                playerIndex: botIndex,
                deckCount: room.deck.length
            });
        }

        // --- Broadcast Opened Hand (if any) ---
        if (result.openedSeries) {
             this.logger.log(`[Bot] ${botPlayer.name} opened series.`);
             setTimeout(() => {
                 this.server.to(roomId).emit('player_opened_series', {
                    playerIndex: botIndex,
                    sets: result.openedSeries,
                    score: botPlayer.score 
                });
             }, 500); // Slight delay after draw
        }

        if (result.openedPairs) {
             this.logger.log(`[Bot] ${botPlayer.name} opened pairs.`);
             setTimeout(() => {
                 this.server.to(roomId).emit('player_opened_pairs', {
                    playerIndex: botIndex,
                    pairs: result.openedPairs,
                    score: botPlayer.score 
                });
             }, 500);
        }
        // --------------------------------------
        
        setTimeout(() => {
            this.server.to(roomId).emit('player_discarded', {
                playerIndex: botIndex,
                discardedTile: result.discardedTile,
                nextTurnIndex: result.nextTurnIndex
            });


            // Start timer for NEXT player (bot or human) - HANDLED BY SERVICE NOW
            // this.gameService.startTurnTimer(room, (r) => this.onTurnTimeout(r));

            const nextIdx = result.nextTurnIndex;

            if (nextIdx !== undefined) {
                const nextPlayer = room.players[nextIdx];
                if (nextPlayer && nextPlayer.isBot) {
                    this.triggerBotTurn(roomId, room);
                }
            }
        }, 1500); // Increased delay to allow Open animation 

    }, 500); // Initial delay
  }

  @SubscribeMessage('pick_discard')
  handlePickDiscard(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: RoomIdDto,
  ) {
    const result = this.gameService.pickDiscard(payload.roomId, client.id);
    if (result.error) {
       client.emit('error', { message: result.error });
       return;
    }
    
    // Broadcast
    this.server.to(payload.roomId).emit('player_picked_discard', {
        playerIndex: this.gameService.getPlayerIndex(payload.roomId, client.id),
        tile: result.tile
    });
  }

  @SubscribeMessage('revert_pick_discard')
  handleRevertPickDiscard(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: RoomIdDto,
  ) {
      const userId = payload.userId || client.data?.userId;
      const result = this.gameService.revertPickDiscard(payload.roomId, client.id, userId) as { error: string } | RevertSuccess;
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      const pIndex = typeof result.playerIndex === 'number'
        ? result.playerIndex
        : this.gameService.getPlayerIndex(payload.roomId, client.id);

      // Update score in UI
      this.server.to(payload.roomId).emit('player_score_update', {
          playerIndex: pIndex,
          scoreDelta: result.penalty
      });

      // Event for returning tile
      this.server.to(payload.roomId).emit('player_reverted_discard', {
          playerIndex: pIndex,
          penalty: result.penalty,
          tile: (result as RevertSuccess).tile
      });
  }

  private onTurnTimeout(room: GameRoom) {
      // 1) Sure bitmeden once yandan tas alinmissa, handleTurnTimeout otomatik geri birakti.
      //    Clientlere de yansit (ceza 0 — timeout muafiyeti).
      const revertInfo = room._timeoutRevertInfo;
      room._timeoutRevertInfo = undefined;
      if (revertInfo) {
          this.server.to(room.id).emit('player_score_update', {
              playerIndex: revertInfo.playerIndex,
              scoreDelta: 0,
          });
          this.server.to(room.id).emit('player_reverted_discard', {
              playerIndex: revertInfo.playerIndex,
              penalty: 0,
              tile: revertInfo.tile,
              autoReverted: true,
          });
      }

      const turnIndex = room.turnIndex; // playBotTurn advance sonrasi yeni index
      const prevTurnIndex = (turnIndex - 1 + 4) % 4; // Timeout olan oyuncu
      const discardPile = room.discardPiles[prevTurnIndex];
      const lastDiscard = discardPile[discardPile.length - 1];

      // Cekilen tas (deck count guncellemesi icin herkese haber ver)
      this.server.to(room.id).emit('player_drew', {
          playerIndex: prevTurnIndex,
          deckCount: room.deck.length,
      });

      // Atilan tas retrospektif
      this.server.to(room.id).emit('player_discarded', {
          playerIndex: prevTurnIndex,
          discardedTile: lastDiscard,
          nextTurnIndex: turnIndex,
      });

      this.logger.log(`Timeout handled for room ${room.id}. Next: ${turnIndex}`);

      // Sonraki oyuncu bot ise tetikle
      const nextPlayer = room.players[turnIndex];
      if (nextPlayer && nextPlayer.isBot) {
          this.triggerBotTurn(room.id, room);
      }
      // Else: Timer zaten advanceTurn tarafindan yeniden baslatildi
  }

  @SubscribeMessage('open_series')
  handleOpenSeries(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: OpenSeriesDto,
  ) {
      const result = this.gameService.openSeries(payload.roomId, client.id, payload.sets, payload.userId);
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      client.emit('series_opened', { success: true, newHand: result.player!.hand });

      this.server.to(payload.roomId).emit('player_opened_series', {
          playerIndex: result.room!.players.findIndex(p => p && p.id === client.id),
          sets: payload.sets,
          score: result.player!.score,
          // Folded mode: acilan en buyuk seri puani — rakipler artan minimum'u bilir
          maxSeriesOpenValue: result.room!.maxSeriesOpenValue,
      });
  }


  @SubscribeMessage('open_pairs')
  handleOpenPairs(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: OpenPairsDto,
  ) {
      const result = this.gameService.openPairs(payload.roomId, client.id, payload.pairs, payload.userId) as { error: string } | OpenPairsSuccess;
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      client.emit('pairs_opened', { success: true, newHand: result.player!.hand });

      this.server.to(payload.roomId).emit('player_opened_pairs', {
          playerIndex: result.room!.players.findIndex((p: Player | null) => p && p.id === client.id),
          pairs: payload.pairs,
          score: result.player!.score,
          // Folded mode: acilan en fazla cift sayisi — rakipler artan minimum'u bilir
          maxPairOpenCount: result.room!.maxPairOpenCount,
      });

      // 4 oyuncu da cift actiysa tur iptal
      if (result.roundCancelled) {
          this.server.to(payload.roomId).emit('round_cancelled', {
              reason: 'all_pairs',
              message: 'Tüm oyuncular çift açtı. Tur iptal, yeni el dağıtılıyor.'
          });
          // Yeni el dagit
          setTimeout(() => {
              this.scheduleRoundStart(
                payload.roomId,
                true,
                result.room!.currentRound,
                result.room!.settings.totalRounds,
              );
          }, 2500);
      }
  }

  @SubscribeMessage('skip_open')
  handleSkipOpen(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SkipOpenDto,
  ) {
      const result = this.gameService.skipOpen(
          payload.roomId,
          client.id,
          payload.userId || client.data?.userId,
      );
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      this.server.to(payload.roomId).emit('player_skipped_open', {
          playerIndex: result.playerIndex,
          nextTurnIndex: result.nextTurnIndex,
          allSkipped: result.allSkipped || false,
      });

      // Trigger bot if next player is bot
      const room = this.gameService.getRoom(payload.roomId);
      if (room && room.players[room.turnIndex]?.isBot) {
          this.triggerBotTurn(payload.roomId, room);
      }
  }

  @SubscribeMessage('swap_joker')
  handleSwapJoker(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SwapJokerDto,
  ) {
      const result = this.gameService.swapJoker(
          payload.roomId,
          client.id,
          payload.replacementTileId,
          payload.targetPlayerIndex,
          payload.targetSetIndex,
          payload.userId || client.data?.userId,
      );
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      const playerIndex = this.gameService.getPlayerIndex(payload.roomId, client.id);
      this.server.to(payload.roomId).emit('joker_swapped', {
          playerIndex,
          targetPlayerIndex: payload.targetPlayerIndex,
          targetSetIndex: payload.targetSetIndex,
          replacementTileId: payload.replacementTileId,
          jokerTile: result.jokerTile,
      });

      // Send updated hand only to the swapping player
      const room = this.gameService.getRoom(payload.roomId);
      const me = room?.players[playerIndex];
      if (me) client.emit('hand_update', { hand: me.hand });
  }

  @SubscribeMessage('process_tile')
  handleProcessTile(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ProcessTileDto,
  ) {
      const result = this.gameService.processTile(
          payload.roomId,
          client.id,
          payload.tileId,
          payload.targetPlayerId,
          payload.targetSetIndex,
          payload.position,
          { batch: !!payload.batch },
      );

      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      // Success -> Broadcast Update
      // We need to tell everyone that:
      // 1. A tile was removed from player's hand (update hand count/content)
      // 2. A set was modified (update set content)
      
      const pIndex = result.room!.players.findIndex(p => p && p.id === client.id);
      
      this.server.to(payload.roomId).emit('tile_processed', {
          playerIndex: pIndex,
          processedTileId: payload.tileId,
          targetPlayerId: payload.targetPlayerId,
          targetSetIndex: payload.targetSetIndex,
          newSet: result.newSet
      });
      
      // Also send updated hand to the processing player
      const player = result.room!.players[pIndex];
      client.emit('hand_update', { hand: player!.hand });
  }

  @SubscribeMessage('finish_hand')
  handleFinishHand(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: FinishHandDto,
  ) {
      // Reuse discard but check finish
      const result = this.gameService.finishHand(payload.roomId, client.id, payload.tileId);
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      this.server.to(payload.roomId).emit('round_ended', {
          winnerIndex: result.room!.players.findIndex(p => p && p.id === client.id),
          winnerIndices: [result.room!.players.findIndex(p => p && p.id === client.id)],
          isDraw: false,
          scores: result.room!.players.map(p => p ? p.score : 0),
          scoresTable: result.room!.players.map(p => p ? { name: p.name, score: p.score } : null),
          reason: 'finish_hand',
          gameOver: (result as FinishHandSuccess).gameOver || false,
          currentRound: result.room!.currentRound,
          totalRounds: result.room!.settings.totalRounds,
      });

      const fhRes = result as FinishHandSuccess;
      if (fhRes.nextRound) {
          this.scheduleRoundStart(payload.roomId, true, (fhRes.currentRound ?? 1) + 1, fhRes.totalRounds ?? 1);
      }
  }

  @SubscribeMessage('undo_action')
  handleUndoAction(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: TakeBackDto,
  ) {
      const result = this.gameService.undoLastAction(payload.roomId, client.id, payload.userId);
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }

      const pIndex = result.playerIndex!;

      if (result.kind === 'open') {
          // +101 ceza
          this.server.to(payload.roomId).emit('player_score_update', {
              playerIndex: pIndex,
              scoreDelta: result.penalty,
          });
          this.server.to(payload.roomId).emit('player_took_back', {
              playerIndex: pIndex,
              penalty: result.penalty,
              handSize: result.handSize,
          });
          // Yeni el'i sadece undo yapan oyuncuya gonder
          client.emit('hand_update', { hand: result.hand });
      } else if (result.kind === 'process') {
          // Ceza yok — tas sahibine geri iade
          this.server.to(payload.roomId).emit('player_undid_process', {
              playerIndex: pIndex,
              tileId: result.tileId,
              tile: result.tile,
              targetPlayerId: result.targetPlayerId,
              targetSetIndex: result.targetSetIndex,
              newSet: result.newSet,
              handSize: result.handSize,
          });
          // Yeni el'i undo yapan oyuncuya iade et
          client.emit('hand_update', { hand: result.hand });
      }
  }

  @SubscribeMessage('send_emoji')
  handleSendEmoji(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendEmojiDto,
  ) {
      const room = this.gameService.getRoom(payload.roomId);
      if (!room) return;

      let playerIndex = -1;
      if (payload.userId) {
        playerIndex = room.players.findIndex((p: Player | null) => p && p.userId === payload.userId);
      }
      if (playerIndex === -1) {
        playerIndex = room.players.findIndex((p: Player | null) => p && p.id === client.id);
      }
      if (playerIndex === -1) return;

      this.server.to(payload.roomId).emit('new_emoji', {
          playerIndex,
          emojiId: payload.emojiId,
      });
  }

  @SubscribeMessage('hint_request')
  handleHintRequest(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: HintRequestDto,
  ) {
      const result = this.gameService.getHint(payload.roomId, client.id, payload.userId);
      if ('error' in result) {
          client.emit('error', { message: result.error });
          return;
      }
      // Sadece isteyen kisiye gonder (digerlerine gitmesin — hile onleme)
      client.emit('hint_response', {
          suggestedTileIds: result.suggestedTileIds,
          suggestedType: result.suggestedType,
          score: result.score,
      });
  }

  @SubscribeMessage('chat_message')
  handleChatMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ChatMessageDto,
  ) {
    const text = (payload.message || '').trim().slice(0, 200);
    if (!text) return;

    const room = this.gameService.getRoom(payload.roomId);
    if (!room) return;

    // userId primary, socket.id fallback
    let playerIndex = -1;
    if (payload.userId) {
      playerIndex = room.players.findIndex((p: Player | null) => p && p.userId === payload.userId);
    }
    if (playerIndex === -1) {
      playerIndex = room.players.findIndex((p: Player | null) => p && p.id === client.id);
    }
    if (playerIndex === -1) return;

    const player = room.players[playerIndex];
    if (!player) return;

    // Rate limit: 2 msg/sec per player
    const now = Date.now();
    const last = player._lastChatMs || 0;
    if (now - last < 500) return;
    player._lastChatMs = now;

    this.server.to(payload.roomId).emit('new_chat_message', {
      playerIndex,
      playerName: player.name,
      message: text,
      timestamp: now,
    });
  }
}
