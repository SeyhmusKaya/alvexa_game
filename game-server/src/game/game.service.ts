import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Socket } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import {
  createInitialDeal,
  isValidSeries,
  isValidPair,
  calculateSeriesPoints,
  OkeyInitialDeal,
  OkeyTile,
  sortTiles,
  findBestSets,
  findBestPairs,
  OkeyColor,
  secureRandomInt,
} from './game.logic';
import {
  INITIAL_CHIPS,
  TURN_DURATION_MS,
  TIMER_EXTENSION_MS,
  RESTART_DELAY_MS,
  PENALTY_OKEY_DISCARD,
  WINNER_BONUS,
  PENALTY_NO_OPEN,
  JOKER_IN_HAND_PENALTY,
  SCORE_OPENING_MINIMUM,
  PAIRS_OPENING_MINIMUM,
  FinishType,
  FINISH_MULTIPLIERS,
  ALL_PAIRS_OPEN_CANCEL_ROUND,
} from './game.constants';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entity/user.entity';
import { Transaction, TransactionReason } from './entity/transaction.entity';
import { GameHistory, ReplayMove } from './entity/game-history.entity';
import { UserGameHistory } from './entity/user-game-history.entity';
import { Room } from './entity/room.entity';
import { LEAGUES, parseBetAmount } from './league.constants';
import type { Player, GameSettings, GameRoom } from './game.types';
import { calculateScoresFor } from './scoring-engine';
import { pickBestDiscardIndex } from './bot-heuristics';
import { MetricsService } from '../metrics/metrics.service';
import { OperatorService } from '../operator/operator.service';
import { WalletService } from '../wallet/wallet.service';
import type { Operator } from './entity/operator.entity';
import { DisconnectHandler } from './services/DisconnectHandler';
import { RoomManager } from './services/RoomManager';
import { TurnEngine } from './services/TurnEngine';

// Re-export for downstream consumers (gateway, tests)
export type { Player, GameSettings, GameRoom };

@Injectable()
export class GameService implements OnApplicationShutdown {
  private readonly logger = new Logger(GameService.name);
  private periodicCleanupHandle: NodeJS.Timeout | null = null;
  private moveLogs = new Map<string, ReplayMove[]>();

  /**
   * RoomManager'daki rooms Map'ine kolayca erisim icin proxy getter.
   * GameService metodlari hala this.rooms kullanabilir.
   */
  private get rooms(): Map<string, GameRoom> {
    return this.roomManager.getAllRoomsMap();
  }

  /**
   * Graceful shutdown: tum timer'lari temizle, odalari persist et.
   * enableShutdownHooks() + SIGTERM/SIGINT handler'i tarafindan tetiklenir.
   */
  async onApplicationShutdown(signal?: string) {
    this.logger.warn(`onApplicationShutdown: signal=${signal} — cleaning rooms/timers…`);
    // Periodik cleanup timer'i durdur
    if (this.periodicCleanupHandle) {
      clearInterval(this.periodicCleanupHandle);
      this.periodicCleanupHandle = null;
    }
    // Tum oda timer'larini kaldir
    this.roomManager.clearAllTimers();
    // Son bir save
    const rooms = this.roomManager.getAllRoomsMap();
    await this.roomManager.saveAllRoomsToDB();
    this.logger.log(`onApplicationShutdown: saved ${rooms.size} rooms, cleanup complete.`);
  }

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Transaction)
    private transactionRepository: Repository<Transaction>,
    @InjectRepository(GameHistory)
    private historyRepository: Repository<GameHistory>,
    @InjectRepository(UserGameHistory)
    private userHistoryRepository: Repository<UserGameHistory>,
    @InjectRepository(Room)
    private roomRepository: Repository<Room>,
    private readonly metrics: MetricsService,
    private readonly operatorService: OperatorService,
    private readonly walletService: WalletService,
    private readonly disconnectHandler: DisconnectHandler,
    private readonly roomManager: RoomManager,
    private readonly turnEngine: TurnEngine,
  ) {
    this.roomManager.initializeRooms();
    this.startPeriodicCleanup();
  }

  // --- REPLAY HELPERS ---

  /**
   * Bir tur icin yapilan hamleyi kayit altina alir.
   * Her room icin bellekte tutulur, oyun bitince GameHistory'e yazilir.
   */
  private recordMove(roomId: string, move: ReplayMove): void {
    const log = this.moveLogs.get(roomId) ?? [];
    log.push(move);
    this.moveLogs.set(roomId, log);
  }

  /**
   * Oyun replay'ini GameHistory kaydinden doner.
   * @param gameHistoryId - GameHistory uuid
   */
  async getReplay(gameHistoryId: string): Promise<{ moves: ReplayMove[]; players: string[]; scores: number[] } | { error: string }> {
    const history = await this.historyRepository.findOne({ where: { id: gameHistoryId } });
    if (!history) return { error: 'Oyun bulunamadı' };
    return {
      moves: history.moves ?? [],
      players: history.players,
      scores: history.scores ?? [],
    };
  }

  /**
   * Operator-backed player mi? Username format'i `op:{slug}:{playerId}` ise true.
   * Ucuncu parti operator entegrasyonu var ve chip ledger'i operator'da tutulmali.
   */
  private parseOperatorUsername(username: string): { slug: string; playerId: string } | null {
    if (!username || !username.startsWith('op:')) return null;
    const parts = username.split(':');
    if (parts.length < 3) return null;
    const slug = parts[1];
    const playerId = parts.slice(2).join(':');
    if (!slug || !playerId) return null;
    return { slug, playerId };
  }

  // --- PERIODIC CLEANUP (delegated to RoomManager) ---
  private startPeriodicCleanup() {
    this.periodicCleanupHandle = setInterval(() => {
      this.roomManager.cleanupEmptyRooms().catch(err => this.logger.error('Periodic cleanup error:', err));
    }, 5 * 60 * 1000);
    this.periodicCleanupHandle.unref?.();
  }

  // --- LEAGUES (delegated to RoomManager) ---
  getLeaguesWithStats() {
    return this.roomManager.getLeaguesWithStats();
  }

  getRoomsByLeague(leagueId: string) {
    return this.roomManager.getRoomsByLeague(leagueId);
  }

  async getUserStats(username: string) {
    const user = await this.usersRepository.findOne({ where: { username } });
    if (!user) return null;
    const winRate = user.gamesPlayed > 0 ? Math.round((user.wins / user.gamesPlayed) * 100) : 0;
    return {
      username: user.username,
      chips: user.chips,
      currency: user.currency,
      wins: user.wins,
      losses: user.losses,
      gamesPlayed: user.gamesPlayed,
      winRate,
      totalChipsWon: Number(user.totalChipsWon || 0),
      totalChipsLost: Number(user.totalChipsLost || 0),
      biggestWin: user.biggestWin,
      currentStreak: user.currentStreak,
      bestStreak: user.bestStreak,
      createdAt: user.createdAt,
    };
  }

  async getUserGameHistory(username: string, limit: number = 20) {
    const user = await this.usersRepository.findOne({ where: { username } });
    if (!user) return [];
    const records = await this.userHistoryRepository.find({
      where: { userId: user.id },
      order: { playedAt: 'DESC' },
      take: limit,
    });
    return records.map(r => ({
      id: r.id,
      roomId: r.roomId,
      leagueId: r.leagueId,
      betAmount: r.betAmount,
      chipChange: r.chipChange,
      chipsBefore: r.chipsBefore,
      chipsAfter: r.chipsAfter,
      finalScore: r.finalScore,
      isWinner: r.isWinner,
      position: r.position,
      roundsPlayed: r.roundsPlayed,
      currency: r.currency,
      playedAt: r.playedAt,
    }));
  }

  // ---------------------------------------------------------------------------
  // ROOM CRUD — delegated to RoomManager
  // ---------------------------------------------------------------------------

  /** Delegated: Odayi al. */
  getRoom(roomId: string) {
    return this.roomManager.getRoom(roomId);
  }

  /** Delegated: Lobi icin oda listesi. */
  getRooms() {
    return this.roomManager.getRooms();
  }

  /** Delegated: Oda olustur ve DB'ye kaydet. */
  async createRoom(roomId: string, settings?: GameSettings, currency: string = 'TL') {
    return this.roomManager.createRoom(roomId, settings, currency);
  }

  /** Delegated: Odayi DB'ye persist et. */
  private saveRoomToDB(roomId: string) {
    return this.roomManager.saveRoomToDB(roomId);
  }

  /** Delegated: Oyuncuyu odaya ekle (reconnect, currency, fee check dahil). */
  async joinRoom(
    client: Socket,
    roomId: string,
    playerName: string,
    userId: string = '',
    roomSettings?: GameSettings,
  ): Promise<{ playerIndex: number; room: GameRoom } | { error: string }> {
    const result = await this.roomManager.joinRoom(client, roomId, playerName, userId, roomSettings);
    if (result.error) return { error: result.error };
    // On success both playerIndex and room are guaranteed to be defined
    return { playerIndex: result.playerIndex as number, room: result.room as GameRoom };
  }

  /**
   * Oyuncu WebSocket koptu: ilgili odayi bul, grace period veya aninda sil.
   * Gercek mantik DisconnectHandler'da; bu metot GameService callback'lerini saglar.
   */
  async removePlayer(clientId: string) {
    return this.disconnectHandler.removePlayer(this.roomManager.getAllRoomsMap(), clientId, {
      saveRoomToDB: (roomId) => this.saveRoomToDB(roomId),
      playBotTurn:  (room, idx) => this.playBotTurn(room, idx),
    });
  }

  // convertToBot DisconnectHandler'a tasindi.

  startGame(roomId: string, isNextRound: boolean = false) {
    const room = this.roomManager.getRoom(roomId);
    if (!room) return;

    // RESET POT & DEDUCT FEES FOR ALL PLAYERS (Real & Bot)
    if (!isNextRound) {
        room.pot = 0; // Reset pot for new game
        const betAmount = parseInt(room.settings.betAmount) || 100;

        for (let i = 0; i < 4; i++) {
            // Fill empty slots with bots
            if (!room.players[i]) {
                room.players[i] = {
                    id: `bot-${i}`,
                    userId: `bot-user-${i}`,
                    name: `Bot ${i+1}`,
                    isBot: true,
                    hand: [],
                    openedSets: [],
                    openedPairs: [],
                    score: 0,
                    chips: INITIAL_CHIPS,
                    roundScores: []
                };
            }

            const p = room.players[i];
            if (p) {
                if (p.isBot) {
                    // Bot: Sanal chip kesintisi
                    p.chips -= betAmount;
                    room.pot += betAmount;
                } else {
                    // Gercek oyuncu: Negatif balance'a dusmeyi engelle (BUG-003 fix)
                    if (p.chips < betAmount) {
                        this.logger.warn(`[Fee] Player ${p.name} has insufficient chips (${p.chips} < ${betAmount}). Skipping deduction.`);
                        // Oyuncu yetersiz bakiyeyle oyunda - bu joinRoom'da yakalanmali
                        // Burada sadece pot'a 0 ekliyoruz, chips negatife dusmez
                    } else {
                        p.chips -= betAmount;
                        room.pot += betAmount;
                    }
                }
            }
        }
    }

    // DEALER SELECTION — İnsan oyunculara öncelik ver.
    // Kural: En az 1 insan varsa → dealer insan. Birden fazla insan varsa rastgele bir insan.
    // Hiç insan yoksa (tümü bot) → rastgele bot.
    const humanIndices: number[] = [];
    room.players.forEach((p, idx) => {
        if (p && !p.isBot) humanIndices.push(idx);
    });
    let preferredDealer: number | undefined;
    if (humanIndices.length > 0) {
        preferredDealer = humanIndices[secureRandomInt(0, humanIndices.length)];
        this.logger.log(`[Dealer] Picked human at index ${preferredDealer} (from ${humanIndices.length} humans)`);
    } else {
        this.logger.log(`[Dealer] No humans in room — random bot dealer`);
    }

    const deal = createInitialDeal({ dealerIndex: preferredDealer });
    room.deck = deal.deck;
    room.indicator = deal.indicator;
    room.jokerColor = deal.jokerColor;
    room.jokerValue = deal.jokerValue;
    room.discardPiles = [[], [], [], []];
    room.isGameStarted = true;
    room.dealerIndex = deal.dealerIndex;
    room.turnIndex = deal.dealerIndex;
    room.maxSeriesOpenValue = 0;
    room.maxPairOpenCount = 0;
    room.skippedPlayers = new Set<number>();
    room.lastCalculatedRound = undefined;

    // Reset round state but KEEP SCORES if next round
    if (!isNextRound) {
        room.currentRound = 1;
        room.players.forEach(p => { if (p) p.score = 0; });
    }

    // Assign hands and reset per-round player flags
    room.players.forEach((p, idx) => {
      if (p) {
        p.hand = sortTiles(deal.playersHands[idx]);
        p.openedSets = [];
        p.openedPairs = [];
        p.hasOpenedSeries = false;
        p.hasOpenedPairs = false;
        p.pickedTileId = undefined;
        p.pickedFromJokerDiscard = false;
        p.openedFromClosed = false;
        p.skipOpenThisCycle = false;
        p.lastAction = undefined;
        // Dealer 22 tas ile basladigi icin "cekmis" sayilir — direkt discard yapabilir
        p.hasDrawnThisTurn = (idx === deal.dealerIndex);
      }
    });

    // Save to database
    this.saveRoomToDB(roomId);

    return room;
  }

  /**
   * Kullanıcıyı userId (öncelikli) veya socket.id (fallback) ile bulur.
   * Stale socket ID'yi otomatik heal eder. Game logic buna güvenip çalışır.
   */
  private resolveCaller(room: GameRoom, playerId: string, userId?: string): { player: Player; playerIdx: number } | null {
    // 1. userId primary match (persistent, localStorage-backed)
    let playerIdx = -1;
    if (userId) {
      playerIdx = room.players.findIndex(p => p && p.userId === userId);
    }
    // 2. socket id fallback
    if (playerIdx === -1) {
      playerIdx = room.players.findIndex(p => p && p.id === playerId);
    }
    if (playerIdx === -1) {
      // Diagnostic: why did we fail? Dump room state
      const roster = room.players.map((p, i) => p ? `[${i}]${p.name}(bot=${p.isBot},uid=${p.userId},sid=${p.id})` : `[${i}]null`).join(' | ');
      this.logger.log(`[resolveCaller][FAIL] Room roster: ${roster}`);
      this.logger.log(`[resolveCaller][FAIL] Looking for userId='${userId}' or socketId='${playerId}'`);
      return null;
    }

    const player = room.players[playerIdx]!;

    // Auto-heal socket ID (reconnect or fresh session)
    if (player.id !== playerId) {
      this.logger.log(`[resolveCaller] Healing ${player.name}: ${player.id} → ${playerId}`);
      player.id = playerId;
    }
    return { player, playerIdx };
  }

  /**
   * Deste bittiginde round'u bitirir. Hem drawTile (insan oyuncu) hem
   * playBotTurn (bot) yolundan cagrilabilir. saveGameResult + calculateScores
   * yapar ve broadcast icin payload doner.
   */
  finalizeRoundDeckEmpty(room: GameRoom) {
    this.calculateScores(room, null);

    let minPenalty = Infinity;
    let winnerIds: string[] = [];
    let winnerIndices: number[] = [];
    room.players.forEach((p, idx) => {
      if (!p || !p.roundScores.length) return;
      const lastScore = p.roundScores[p.roundScores.length - 1];
      if (lastScore < minPenalty) {
        minPenalty = lastScore;
        winnerIds = [p.id];
        winnerIndices = [idx];
      } else if (lastScore === minPenalty) {
        winnerIds.push(p.id);
        winnerIndices.push(idx);
      }
    });

    let gameOver = false;
    if (room.currentRound >= room.settings.totalRounds) {
      gameOver = true;
      if (room.settings.totalRounds >= 1) {
        let minTotal = Infinity;
        winnerIds = [];
        winnerIndices = [];
        room.players.forEach((p, idx) => {
          if (!p) return;
          if (p.score < minTotal) {
            minTotal = p.score;
            winnerIds = [p.id];
            winnerIndices = [idx];
          } else if (p.score === minTotal) {
            winnerIds.push(p.id);
            winnerIndices.push(idx);
          }
        });
      }
      this.saveGameResult(room, winnerIds).catch(e => this.logger.error(e));
      room.isGameStarted = false;
    }

    const betAmount = parseInt(room.settings.betAmount) || 100;
    let prizeWon = 0;
    if (gameOver && winnerIds.length > 0) {
      const comm = room.pot * 0.05;
      const prizePool = room.pot - comm;
      prizeWon = Math.floor(prizePool / winnerIds.length);
    }

    return {
      roundEnded: true,
      winnerIndices,
      scores: room.players.map(p => p ? p.score : 0),
      scoresTable: room.players.map(p => p ? {
        name: p.name,
        score: p.score,
        roundScores: p.roundScores,
      } : null),
      reason: 'deck_empty',
      nextRoundIn: 10,
      gameOver,
      currentRound: room.currentRound,
      totalRounds: room.settings.totalRounds,
      entryFee: betAmount,
      prizeWon,
      isDraw: winnerIndices.length > 1,
    };
  }

  drawTile(roomId: string, playerId: string, userId?: string) {
    const room = this.roomManager.getRoom(roomId);
    if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };

    const caller = this.resolveCaller(room, playerId, userId);
    if (!caller) {
      this.logger.log(`[drawTile][REJECT] Cannot resolve caller: playerId=${playerId} userId=${userId}`);
      return { error: 'Oyuncu bulunamadı' };
    }
    const { player, playerIdx } = caller;

    this.logger.log(`[drawTile] room=${roomId} turnIndex=${room.turnIndex} caller=${player.name}(slot ${playerIdx})`);

    if (room.turnIndex !== playerIdx) {
      this.logger.log(`[drawTile][REJECT] Not your turn: turnIndex=${room.turnIndex}, you=${playerIdx}`);
      return { error: 'Sıra sizde değil' };
    }

    // Bu turda zaten taş çekti mi?
    if (player.hasDrawnThisTurn) return { error: 'Bu turda zaten taş çektiniz' };
    if (player.hand.length >= 22) return { error: 'Already drew a tile' };
    if (player.pickedTileId) return { error: 'Cannot draw from deck after picking discard' };

    if (room.deck.length === 0) {
         this.logger.log(`[DrawTile] Deck Empty -> Ending Round for Room ${roomId}`);
         // DRY: tek kaynakli finalize (BUG-005 fix)
         return { room, ...this.finalizeRoundDeckEmpty(room) };
    }

    const tile = room.deck.pop();
    if (tile) {
      player.hand.push(tile);
      player.hand = sortTiles(player.hand);
      player.hasDrawnThisTurn = true; // çekti → atabilir
      this.recordMove(roomId, { t: room.turnIndex, p: playerIdx, a: 'draw', tileId: tile.id });
    }

    return { tile, room };
  }

  discardTile(roomId: string, playerId: string, tileId: number, userId?: string) {
    const room = this.roomManager.getRoom(roomId);
    if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };

    const caller = this.resolveCaller(room, playerId, userId);
    if (!caller) {
        this.logger.log(`[discardTile][REJECT] Cannot resolve caller: playerId=${playerId} userId=${userId}`);
        return { error: 'Oyuncu bulunamadı' };
    }
    const { player, playerIdx } = caller;

    this.logger.log(`[discardTile] room=${roomId} turnIndex=${room.turnIndex} caller=${player.name}(slot ${playerIdx}) tile=${tileId}`);

    if (room.turnIndex !== playerIdx) {
        this.logger.log(`[discardTile][REJECT] Not your turn: turnIndex=${room.turnIndex}, you=${playerIdx}`);
        return { error: 'Sıra sizde değil' };
    }

    // SERVER-SIDE DRAW KONTROLÜ (client-side guard bypass edilse bile)
    if (!player.hasDrawnThisTurn && !player.pickedTileId) {
        this.logger.log(`[discardTile][REJECT] ${player.name} hasn't drawn and no picked tile`);
        return { error: 'Önce taş çekmelisin' };
    }

    const tileIndex = player.hand.findIndex((t) => t.id === tileId);
    if (tileIndex === -1) return { error: 'Taş bulunamadı' };

    // 101 OKEY KURALI: Yandan taş aldıysan (pickedTileId set ise) ATMADAN ÖNCE
    // o taşı bir seri/çift açılışında KULLANMAK ZORUNDASIN.
    // (openSeries/openPairs içinde pickedTileId set edilen flatTiles içinde
    //  bulunursa otomatik temizlenir, sonra discard serbest olur.)
    if (player.pickedTileId) {
        return { error: 'Aldığınız taşı seri veya çift açılışında kullanmalısınız.' };
    }

    const playerIndex = playerIdx;
    const [discardedTile] = player.hand.splice(tileIndex, 1);
    room.discardPiles[playerIndex].push(discardedTile);
    this.recordMove(roomId, { t: room.turnIndex, p: playerIndex, a: 'discard', tileId: discardedTile.id });

    // PENALTY CHECK: Discarding Real Joker/Okey?
  let okeyDiscarded = false;
  if (room.jokerColor && room.jokerValue) {
       const isRealJoker = !discardedTile.isFakeOkey && 
                           discardedTile.color === room.jokerColor && 
                           discardedTile.value === room.jokerValue;
       
       if (isRealJoker) {
           okeyDiscarded = true;
           this.logger.log(`Player ${player.name} discarded a Joker! Applying penalty.`);
           player.score += PENALTY_OKEY_DISCARD;

           // CO-OP: Apply penalty to partner too
           if (room.settings.isCoop) {
               const partnerIndex = (playerIndex + 2) % 4;
               const partner = room.players[partnerIndex];
               if (partner) {
                   partner.score += PENALTY_OKEY_DISCARD;
                   this.logger.log(`[Co-op] Applied penalty to partner ${partner.name}`);
               }
           }
       }
  }

  // DEBUG LOGS
  this.logger.log(`[DiscardTile] Room: ${roomId}, Player: ${player.name}`);
  this.logger.log(`[DiscardTile] Hand Size: ${player.hand.length}, Deck Size: ${room.deck.length}`);

  // CHECK ROUND END CONDITIONS
  let roundEnded = false;
  let winner: Player | null = null; // Single winner logic for standard end
  let winnerIds: string[] = []; // Multiple winners logic
  let endReason = "";

  // 1. Player Finished (Hand Empty)
  if (player.hand.length === 0) {
      roundEnded = true;
      winner = player;
      winnerIds = [player.id];
      endReason = "finish";
  } 
  // 2. Deck Empty (Last tile drawn and discarded)
  else if (room.deck.length === 0) {
      roundEnded = true;
      endReason = "deck_empty";
      // Determine winner logic duplicated from drawTile... 
      // Ideally refactor into common method, but for now assuming discard doesn't happen on empty deck usually?
      // Wait, if deck is empty, player CAN discard to finish turn.
      // So we need score calculation here too if deck empty.
      // But usually 'deck_empty' happens in drawTile. discardTile triggering 'deck_empty' means last tile drawn, hand not finished, discarded.
      // We should calculate penalties.
      this.calculateScores(room, null);
      // Find winners (same logic as drawTile)
      let minPenalty = Infinity;
      room.players.forEach((p, idx) => {
             if (!p || !p.roundScores.length) return;
             const lastScore = p.roundScores[p.roundScores.length - 1];
             if (lastScore < minPenalty) {
                 minPenalty = lastScore;
                 winnerIds = [p.id];
             } else if (lastScore === minPenalty) {
                 winnerIds.push(p.id);
             }
      });
  }

  if (roundEnded) {
      this.logger.log(`Round Ended in Room ${roomId}. Reason: ${endReason}`);
      if (endReason === 'finish') {
          const ft = this.detectFinishType(room, winner, discardedTile);
          this.logger.log(`[Finish] type=${ft} by ${winner?.name}`);
          this.calculateScores(room, winner ? winner.id : null, ft);
      }
      
      let gameOver = false;
      if (room.currentRound >= room.settings.totalRounds) {
          gameOver = true;
           // Game Winner Logic (Total Score)
           if (room.settings.totalRounds >= 1) { 
               let minTotal = Infinity;
               winnerIds = []; // Reset for game winner
               room.players.forEach(p => {
                  if (!p) return;
                  if (p.score < minTotal) {
                      minTotal = p.score;
                      winnerIds = [p.id];
                  } else if (p.score === minTotal) {
                      winnerIds.push(p.id);
                  }
               });
           }
          this.saveGameResult(room, winnerIds).catch(e => this.logger.error(e));
          room.isGameStarted = false;
      } else {
          // Increment round for display
          room.currentRound++; 
      }

      // Calculate prize distribution for display (only if game is over)
      const betAmount = parseInt(room.settings.betAmount) || 100;
      const entryFee = betAmount;
      let prizeWon = 0;
      
      if (gameOver && winnerIds.length > 0) {
          const comm = room.pot * 0.05;
          const prizePool = room.pot - comm;
          prizeWon = Math.floor(prizePool / winnerIds.length);
      }
      
      // Need indices for Frontend
      const winnerIndices = winnerIds.map(wid => room.players.findIndex(p => p && p.id === wid));

      return { 
          discardedTile, 
          room, 
          roundEnded: true, 
          winnerIndex: winnerIndices.length === 1 ? winnerIndices[0] : -1,
          winnerIndices: winnerIndices,
          scores: room.players.map(p => p ? p.score : 0),
          scoresTable: room.players.map(p => p ? {
              name: p.name,
              score: p.score,
              roundScores: p.roundScores
          } : null),
          reason: endReason,
          nextRoundIn: 10,
          gameOver,
          currentRound: room.currentRound,
          totalRounds: room.settings.totalRounds,
          entryFee: entryFee,
          prizeWon: prizeWon,
          isDraw: winnerIndices.length > 1,
          okeyDiscarded: okeyDiscarded // Pass flag even if round ended
      };
  }

  // Advance turn (Only if NOT ended)
  this.advanceTurn(room);

  return { discardedTile, room, okeyDiscarded };
  }

  /**
   * Determines the FinishType for the round based on state captured in the room
   * (winner flags, last discard, etc.).
   */
  private detectFinishType(
    room: GameRoom,
    winner: Player | null,
    lastDiscard: OkeyTile | null,
  ): FinishType {
    if (!winner) return FinishType.NORMAL;

    // Double-okey: winner's last discarded tile was a real joker
    if (
      lastDiscard &&
      !lastDiscard.isFakeOkey &&
      room.jokerColor &&
      room.jokerValue !== null &&
      lastDiscard.color === (room.jokerColor as any) &&
      lastDiscard.value === room.jokerValue
    ) {
      return FinishType.DOUBLE_OKEY;
    }

    // Open Okey: winner picked a joker from left neighbor and finished
    if (winner.pickedFromJokerDiscard) {
      return FinishType.OPEN_OKEY;
    }

    // Closed (elden): opened the entire hand in one go and finished same turn
    if (winner.openedFromClosed) {
      return FinishType.CLOSED;
    }

    // Pairs finish
    if (winner.hasOpenedPairs) {
      return FinishType.PAIRS;
    }

    return FinishType.NORMAL;
  }

  /**
   * Delegate to extracted ScoringEngine (game/scoring-engine.ts).
   * Gelecekte BotEngine/TurnEngine de benzer sekilde cikarilacak (D Faz 2).
   */
  private calculateScores(room: GameRoom, winnerId: string | null, finishType: FinishType = FinishType.NORMAL) {
      calculateScoresFor(room, winnerId, finishType);
     // So no further adjustment is needed.
  }

  // In openSeries
  openSeries(roomId: string, playerId: string, sets: OkeyTile[][], userId?: string) {
       const room = this.roomManager.getRoom(roomId);
       if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };

       let player = room.players.find(p => p && p.id === playerId);
       
       // Fallback to userId if not found
       if (!player && userId) {
           player = room.players.find(p => p && p.userId === userId);
           if (player) {
               this.logger.log(`[OpenSeries] Healed connection for user ${userId} (New Socket: ${playerId})`);
               player.id = playerId; // Update socket ID
           }
       }

       if (!player) {
            this.logger.log(`[OpenSeries] Player Not Found. Req: ${playerId}, User: ${userId}`);
            return { error: 'Oyuncu bulunamadı' };
       }

      // Ensure it's player's turn? Not strictly required in 101 to open, but normally yes.
      if (room.players[room.turnIndex]?.id !== playerId) {
          // Strict rules: only open on turn.
          return { error: 'Sıra sizde değil' };
      }

      // Validate each set
      let totalPoints = 0;
      const flatTiles: OkeyTile[] = [];

      for (const set of sets) {
          // Her setin en az 3 taşı var mı?
          if (set.length < 3) return { error: 'Her set en az 3 taş içermelidir' };
          // Her taş oyuncunun elinde mi?
          for (const t of set) {
              if (!player.hand.some(ht => ht.id === t.id)) {
                  return { error: 'Elinizde olmayan taş kullanılamaz' };
              }
              flatTiles.push(t);
          }

          if (!room.jokerColor || !room.jokerValue) return { error: 'Joker not set' };

          const valid = isValidSeries(set, room.jokerColor as any, room.jokerValue);
          if (!valid.isValid) return { error: 'Invalid set' };
          totalPoints += calculateSeriesPoints(set, room.jokerColor as any, room.jokerValue);
      }

      // Check minimum points limit
      let minPoints = SCORE_OPENING_MINIMUM;
      const isInitialOpen = player.openedSets.length === 0;

      // FOLDED MODE LOGIC (Only applies to initial opening)
      if (room.settings.isFolded && isInitialOpen) {
          minPoints = Math.max(SCORE_OPENING_MINIMUM, room.maxSeriesOpenValue + 1);
      }

      // If NOT initial open, we don't enforce 101 limit either (standard rule)? 
      // Actually standard rule says you can open any series after initial.
      // But if initial, must meet minPoints.
      if (isInitialOpen && totalPoints < minPoints) {
          return { error: `Açmak için en az ${minPoints} puan gerekli (mevcut: ${totalPoints})` };
      }
      
      // Update Max Series (Only on initial open? Or always? Usually only initial open sets the bar)
      if (isInitialOpen && room.settings.isFolded && totalPoints > room.maxSeriesOpenValue) {
          room.maxSeriesOpenValue = totalPoints;
      }
      

      
      // CHECK PICKED TILE USAGE
      if (player.pickedTileId) {
          const usedPickedTile = flatTiles.some(t => t.id === player.pickedTileId);
          if (!usedPickedTile) {
              return { error: 'You must use the picked tile in your open series.' };
          }
          // Cleared!
          player.pickedTileId = undefined;
      }
      
      // Closed-finish tracking: track whether this is a fresh open in a single turn
      const wasFreshThisRound = !player.hasOpenedSeries && !player.hasOpenedPairs;

      // Success: Move tiles from hand to openedSets
      const usedIds = new Set(flatTiles.map(t => t.id));
      player.hand = player.hand.filter(t => !usedIds.has(t.id));

      if (!player.openedSets) player.openedSets = [];
      player.openedSets.push(...sets);
      player.hasOpenedSeries = true;
      player.lastAction = { type: 'open' };
      if (wasFreshThisRound) player.openedFromClosed = true;

      // Record open_series move
      const playerIdxOs = room.players.indexOf(player);
      this.recordMove(roomId, {
        t: room.turnIndex,
        p: playerIdxOs,
        a: 'open_series',
        sets: sets.map(s => s.map(t => t.id)),
      });

      // Folded: succesful open clears per-player skip-this-cycle flag
      player.skipOpenThisCycle = false;
      room.skippedPlayers.delete(room.players.indexOf(player));

      // Bonus: Extend timer by 15s
      this.extendTurnTimer(room, TIMER_EXTENSION_MS);

      return { room, player };
  }

  openPairs(roomId: string, playerId: string, pairs: OkeyTile[][], userId?: string) {
      const room = this.roomManager.getRoom(roomId);
      if (!room || !room.isGameStarted) return { error: 'Game not active' };

      let player = room.players.find(p => p && p.id === playerId);
      
      // Fallback
      if (!player && userId) {
          player = room.players.find(p => p && p.userId === userId);
          if (player) {
              this.logger.log(`[OpenPairs] Healed connection for user ${userId}`);
              player.id = playerId;
          }
      }

      if (!player) return { error: 'Player not found' };

      // Ensure it's player's turn
      if (room.players[room.turnIndex]?.id !== playerId) {
          return { error: 'Not your turn' };
      }

      // Rule: Cannot open pairs if already opened series (unless game rules allow mixed, usually strictly distinctive in 101)
      if (player.openedSets.length > 0) {
          return { error: 'You have already opened series. Cannot open pairs.' };
      }
      
      // Rule: Minimum 5 pairs
      // Unless they are adding to existing pairs? Standard rule: Initial open must be 5.
      // If already opened pairs, can add 1 pair? Yes.
      const isInitialOpen = player.openedPairs.length === 0;
      if (isInitialOpen && pairs.length < PAIRS_OPENING_MINIMUM) {
          return { error: `En az ${PAIRS_OPENING_MINIMUM} cift acmalisiniz.` };
      }

      const flatTiles: OkeyTile[] = [];
      
      for (const pair of pairs) {
          // Her çift tam olarak 2 taş içeriyor mu?
          if (pair.length !== 2) return { error: 'Her çift tam olarak 2 taş içermelidir' };
          // Her taş oyuncunun elinde mi?
          for (const t of pair) {
             if (!player.hand.some(ht => ht.id === t.id)) {
                  return { error: 'Elinizde olmayan taş kullanılamaz' };
              }
              flatTiles.push(t);
          }

          if (!room.jokerColor || !room.jokerValue) return { error: 'Joker not set' };

          if (!isValidPair(pair, room.jokerColor as any, room.jokerValue)) {
              return { error: 'Invalid pair found' };
          }
      }

      // FOLDED MODE LOGIC FOR PAIRS
      // Usually "Max Pair Count" is tracked?
      // If Folded: Must exceed current max pair count?
      // FOLDED MODE LOGIC FOR PAIRS
      if (room.settings.isFolded && isInitialOpen) {
          const totalPairs = pairs.length; // + 0 since isInitialOpen
          if (totalPairs <= room.maxPairOpenCount) {
             return { error: `Must open more than ${room.maxPairOpenCount} pairs (Folded Rule)` }; 
          }
          room.maxPairOpenCount = totalPairs;
      }

      // CHECK PICKED TILE USAGE
      if (player.pickedTileId) {
          const usedPickedTile = flatTiles.some(t => t.id === player.pickedTileId);
          if (!usedPickedTile) {
              return { error: 'You must use the picked tile in your open pairs.' };
          }
          // Cleared!
          player.pickedTileId = undefined;
      }

      const wasFreshThisRound = !player.hasOpenedSeries && !player.hasOpenedPairs;

      const usedIds = new Set(flatTiles.map(t => t.id));
      player.hand = player.hand.filter(t => !usedIds.has(t.id));

      if (!player.openedPairs) player.openedPairs = [];
      player.openedPairs.push(...pairs);
      player.hasOpenedPairs = true;
      player.lastAction = { type: 'open' };
      if (wasFreshThisRound) player.openedFromClosed = true;

      // Record open_pairs move
      const playerIdxOp = room.players.indexOf(player);
      this.recordMove(roomId, {
        t: room.turnIndex,
        p: playerIdxOp,
        a: 'open_pairs',
        sets: pairs.map(pair => pair.map(t => t.id)),
      });

      player.skipOpenThisCycle = false;
      room.skippedPlayers.delete(room.players.indexOf(player));

      this.extendTurnTimer(room, TIMER_EXTENSION_MS);

      // 4 oyuncu da cift actiysa tur iptal
      const allOpenedPairs = room.players.every(p => p && p.hasOpenedPairs);
      let roundCancelled = false;
      if (ALL_PAIRS_OPEN_CANCEL_ROUND && allOpenedPairs) {
          this.logger.log(`[AllPairs] All 4 players opened pairs — cancelling round`);
          roundCancelled = true;
      }

      return { room, player, pairsCount: pairs.length, roundCancelled };
  }

  finishHand(roomId: string, playerId: string, tileId: number) {
      // Erken doğrulama: discardTile'a delege etmeden önce kritik kontroller
      const roomCheck = this.roomManager.getRoom(roomId);
      if (roomCheck && roomCheck.isGameStarted) {
          const callerCheck = this.resolveCaller(roomCheck, playerId);
          if (callerCheck) {
              const { player: pCheck } = callerCheck;
              // Son taş elde mi?
              if (!pCheck.hand.some((t) => t.id === tileId)) return { error: 'Bu taş elinizde yok' };
              // Taş çekildi mi?
              if (!pCheck.hasDrawnThisTurn && !pCheck.pickedTileId) return { error: 'Önce taş çekmelisiniz' };
          }
      }

      const { discardedTile, room } = this.discardTile(roomId, playerId, tileId) as any;
      if (!room) return { error: 'Error processing finish discard' };

      const player = room.players.find(p => p && p.id === playerId);
      if (!player) return { error: 'Player not found' };

      if (player.hand.length === 0) {
          // Record finish move
          const finishPlayerIdx = room.players.indexOf(player);
          this.recordMove(roomId, { t: room.turnIndex, p: finishPlayerIdx, a: 'finish', tileId: (discardedTile as OkeyTile | null)?.id });

          // Winner! Detect finish type for multiplier application
          const ft = this.detectFinishType(room, player, discardedTile as OkeyTile | null);
          this.logger.log(`[FinishHand] type=${ft} by ${player.name}`);
          this.calculateScores(room, player.id, ft);
          
          if (room.currentRound < room.settings.totalRounds) {
              // NEXT ROUND
              room.currentRound++;
              // Gateway handles the new hand start after delay
              return { room, winner: player, nextRound: true };
          } else {
              // GAME OVER
              // Determine True Game Winner(s) (Lowest Total Score, may be multiple on tie)
              const gameWinnerIds: string[] = [];
              let minScore = Infinity;

              room.players.forEach(p => {
                  if (!p) return;
                  if (p.score < minScore) {
                      minScore = p.score;
                      gameWinnerIds.length = 0;
                      gameWinnerIds.push(p.id);
                  } else if (p.score === minScore) {
                      gameWinnerIds.push(p.id);
                  }
              });

              this.saveGameResult(room, gameWinnerIds).catch(err => this.logger.error("Save Result Error:", err));
              room.isGameStarted = false; // End game

              // AUTO-RESTART (15 Seconds)
              this.scheduleAutoRestart(room);

              return { room, winner: player, gameOver: true };
          }
      }

      return { error: 'Hand not empty' };
  }



  private async saveGameResult(room: GameRoom, winnerIds: string[]) {
      this.metrics.gamesPlayed.inc();
      // BUG-004 fix: winnerIds her zaman string[] — upstream normalizasyonu
      const winnersList = winnerIds;

      // Collect and clear move log for this room
      const moves = this.moveLogs.get(room.id) ?? [];
      this.moveLogs.delete(room.id);

      const history = this.historyRepository.create({
          roomId: room.id,
          startTime: new Date(room.turnStartTime || Date.now()),
          endTime: new Date(),
          players: room.players.map(p => p ? p.name : "Empty"),
          winnerName: winnersList.map(wid => room.players.find(p => p?.id === wid)?.name).join(", "),
          scores: room.players.map(p => p ? p.score : 0),
          moves,
      });
      await this.historyRepository.save(history);

      // --- PRIZE DISTRIBUTION ---
      const totalPot = room.pot;
      const commissionRate = 0.05;
      const commission = Math.floor(totalPot * commissionRate);
      const prizePool = totalPot - commission; // 95%
      
      this.logger.log(`[GameEnd] Pot: ${totalPot}, Comm: ${commission}, Prize: ${prizePool}`);

      // Identify Winners
      const winnersSet = new Set<Player>();

      // Validate inputs
      if (!winnersList || winnersList.length === 0) {
           this.logger.error("[SaveGameResult] No winners provided!");
           return;
      }

      this.logger.log("[SaveGameResult] Raw Winner IDs:", winnersList);

      winnersList.forEach(wid => {
           const p = room.players.find(player => player && player.id === wid);
           if (p) {
               winnersSet.add(p);
               if (room.settings.isCoop) {
                   const wIdx = room.players.indexOf(p);
                   const pIdx = (wIdx + 2) % 4;
                   const partner = room.players[pIdx];
                   if (partner) winnersSet.add(partner);
               }
           } else {
               this.logger.warn(`[SaveGameResult] Winner ID ${wid} not found in room players.`);
           }
      });

      const winners = Array.from(winnersSet);
      this.logger.log("[SaveGameResult] Final Winner Objects:", winners.map(w => w.name));

      const prizePerWinner = winners.length > 0 ? Math.floor(prizePool / winners.length) : 0;

      // Position calculation: sort players by score (lower = better in 101 Okey)
      const ranked = room.players
          .map((p, idx) => ({ player: p, idx, score: p ? p.score : Infinity }))
          .filter(e => e.player !== null)
          .sort((a, b) => a.score - b.score);
      const positionMap = new Map<number, number>();
      ranked.forEach((e, rank) => positionMap.set(e.idx, rank + 1));

      const betEntry = parseBetAmount(room.settings?.betAmount);
      const leagueId = LEAGUES.find(l => betEntry >= l.minBet && betEntry <= l.maxBet)?.id || 'baslangic';

      // Operator-backed oyuncular icin wallet settle planlanir; internal tx icinde chip mutation YAPILMAZ.
      // Bu sayede operator wallet authoritative kalir (proxy mode'da).
      const operatorSettlements: Array<{ username: string; slug: string; playerId: string; chipChange: number; isWinner: boolean }> = [];

      // Update DB — ATOMIC: tum oyunculara writes tek transaction icinde
      // Crash/hata olursa hicbiri commit olmaz → chip integrity korunur.
      try {
        await this.usersRepository.manager.transaction(async (manager) => {
          const userRepo = manager.getRepository(User);
          const txnRepo = manager.getRepository(Transaction);
          const histRepo = manager.getRepository(UserGameHistory);

          for (let i = 0; i < room.players.length; i++) {
              const p = room.players[i];
              if (!p || p.isBot) continue;

              const isWinner = winners.includes(p);
              // Pessimistic lock ile user row'u kilitle — concurrent games ayni user'a carpisirsa race yok
              const user = await userRepo.findOne({
                  where: { username: p.name },
                  lock: { mode: 'pessimistic_write' },
              });
              if (!user) continue;

              const chipsBefore = user.chips;
              const chipChange = isWinner ? (prizePerWinner - betEntry) : -betEntry;

              // Operator-backed user? Chip mutation'i operator wallet'a birak, burada SKIP.
              const opParsed = this.parseOperatorUsername(user.username);
              if (opParsed) {
                operatorSettlements.push({
                  username: user.username,
                  slug: opParsed.slug,
                  playerId: opParsed.playerId,
                  chipChange,
                  isWinner,
                });
                // user.chips degistirilmez — proxy tarafindan mirror'lanacak
              } else {
                user.chips = Math.max(0, user.chips + chipChange);
              }

              if (isWinner) {
                  user.wins += 1;
                  user.totalChipsWon = Number(user.totalChipsWon || 0) + prizePerWinner;
                  user.currentStreak = (user.currentStreak || 0) + 1;
                  if (user.currentStreak > (user.bestStreak || 0)) user.bestStreak = user.currentStreak;
                  if (chipChange > (user.biggestWin || 0)) user.biggestWin = chipChange;

                  const txn = txnRepo.create({
                      user: user,
                      userId: user.id,
                      amount: chipChange,
                      reason: TransactionReason.GAME_WIN,
                      relatedGameId: room.id,
                  });
                  await txnRepo.save(txn);
                  this.logger.log(`[Prize][TX] +${chipChange} to ${p.name}`);
              } else {
                  user.losses += 1;
                  user.totalChipsLost = Number(user.totalChipsLost || 0) + betEntry;
                  user.currentStreak = 0;

                  const txn = txnRepo.create({
                      user: user,
                      userId: user.id,
                      amount: -betEntry,
                      reason: TransactionReason.GAME_LOSS,
                      relatedGameId: room.id,
                  });
                  await txnRepo.save(txn);
                  this.logger.log(`[Loss][TX] -${betEntry} from ${p.name}`);
              }

              user.gamesPlayed = (user.gamesPlayed || 0) + 1;
              await userRepo.save(user);

              // Per-player history
              const record = histRepo.create({
                  userId: user.id,
                  username: user.username,
                  roomId: room.id,
                  leagueId,
                  betAmount: betEntry,
                  chipChange,
                  chipsBefore,
                  chipsAfter: user.chips,
                  finalScore: p.score,
                  isWinner,
                  position: positionMap.get(i) || 0,
                  roundsPlayed: room.currentRound,
                  currency: room.currency,
              });
              await histRepo.save(record);
          }
        });
      } catch (txErr) {
        this.logger.error('[SaveGameResult][TX FAILED] Rolled back:', txErr);
        return; // Rollback: hicbir field kaydedilmedi
      }

      // --- OPERATOR WALLET SETTLE ---
      // Internal tx basarili; simdi operator-backed oyunculari wallet uzerinden settle et.
      // WalletService internal/proxy hybrid modu kendi icinde handle eder.
      // Hata olursa log + Sentry — manuel reconcile gerekebilir (idempotencyKey ile retry edilebilir).
      if (operatorSettlements.length > 0) {
        // Slug bazli operator cache — tek lookup per slug
        const operatorCache = new Map<string, Operator>();
        for (const s of operatorSettlements) {
          try {
            let op = operatorCache.get(s.slug);
            if (!op) {
              const found = await this.operatorService.findBySlug(s.slug);
              if (!found) {
                this.logger.warn(`[Settle] operator slug='${s.slug}' bulunamadi — skip ${s.username}`);
                continue;
              }
              op = found;
              operatorCache.set(s.slug, op);
            }

            const idempKey = `game:${room.id}:round:${room.currentRound}:${s.username}`;
            if (s.chipChange >= 0) {
              await this.walletService.credit(op, s.playerId, s.chipChange, idempKey, room.id);
            } else {
              await this.walletService.debit(op, s.playerId, -s.chipChange, idempKey, room.id);
            }
            this.logger.log(`[Settle] ${s.username} chipChange=${s.chipChange} idemp=${idempKey} OK`);
          } catch (err: any) {
            this.logger.error(`[Settle] ${s.username} FAIL: ${err.message}`, err.stack);
            // TODO: Sentry capture + manuel reconcile queue
          }
        }
      }

      // Log Commission (Optional System Log)
      // ...
      
      // Reset Pot?
      // Since room persists/restarts, we MUST reset pot for next game.
      // But wait, `startGame` creates a new deal but reuses room object.
      // We should reset `pot` in `startGame`?
      // Yes, `createInitialDeal` resets game state. We should also reset pot there or here.
      // Currently `startGame` does NOT reset pot explicitly in my previous view.
      // I should reset it here to be safe, or ensure `startGame` sets it to 0.
      room.pot = 0; 
      await this.saveRoomToDB(room.id);
  }

  playBotTurn(room: GameRoom, playerIndex: number): {
      success?: boolean;
      drawnTile?: OkeyTile;
      discardedTile?: OkeyTile;
      nextTurnIndex?: number;
      error?: string;
      openedSeries?: OkeyTile[][];
      openedPairs?: OkeyTile[][];
      deckEmpty?: boolean;
  } {
      this.logger.log(`playBotTurn called for P${playerIndex}`);
      if (room.turnIndex !== playerIndex) {
           this.logger.error(`playBotTurn fail: Not turn index (Room: ${room.turnIndex}, Req: ${playerIndex})`);
           return { error: 'Not bot turn' };
      }
      const player = room.players[playerIndex];
      if (!player) {
           this.logger.error(`playBotTurn fail: Player not found at ${playerIndex}`);
           return { error: 'Player not found' };
      }

      // 1. Draw Tile (if needed) -> Check if < 22 (Okey 101)
      let drawnTile: OkeyTile | undefined;

      if (player.hand.length < 22) {
          if (room.deck.length > 0) {
             drawnTile = room.deck.pop();
             if (drawnTile) {
                player.hand.push(drawnTile);
                player.hasDrawnThisTurn = true;
             }
          } else {
             // Deste bitmiş — bot çekemez. Round burada biter.
             this.logger.log(`[playBotTurn] P${playerIndex} deck empty — ending round`);
             return { deckEmpty: true };
          }
      } else {
          // Zaten 22 (dealer veya yanlis state) — cekmis say
          player.hasDrawnThisTurn = true;
      }

      // 2. Open Hand Logic (Smart Bot)
      let openedSeries: OkeyTile[][] | undefined;
      let openedPairs: OkeyTile[][] | undefined;

      try {
           const hasOpenedPairs = player.openedPairs.length > 0;
           const hasOpenedSeries = player.openedSets.length > 0;
           let actionTaken = false;

           if (hasOpenedPairs) {
               // Bot committed to pairs
               const { pairs } = findBestPairs(player.hand, room.jokerColor! as OkeyColor, room.jokerValue!);
               if (pairs.length > 0) {
                   const res = this.openPairs(room.id, player.id, pairs);
                   if (!('error' in res)) {
                        openedPairs = pairs;
                        actionTaken = true;
                   }
               }
           } else {
               // Try Series
               const { sets, totalScore } = findBestSets(player.hand, room.jokerColor! as OkeyColor, room.jokerValue!);
               
               // If already opened series OR score sufficient
               if (hasOpenedSeries || totalScore >= SCORE_OPENING_MINIMUM) {
                   if (sets.length > 0) {
                        const res = this.openSeries(room.id, player.id, sets);
                        if (!('error' in res)) {
                             openedSeries = sets;
                             actionTaken = true;
                        }
                   }
               }
               
               // If failed series, check Pairs (only if haven't opened series)
               if (!actionTaken && !hasOpenedSeries) {
                    const { pairs, pairCount } = findBestPairs(player.hand, room.jokerColor! as OkeyColor, room.jokerValue!);
                    if (pairCount >= 5) {
                        const res = this.openPairs(room.id, player.id, pairs);
                        if (!('error' in res)) {
                             openedPairs = pairs;
                             actionTaken = true;
                        }
                    }
               }
           }
      } catch (e) {
          this.logger.error(`[Bot] Error in smart logic:`, e);
      }

      // 3. Smart Discard Logic — bot-heuristics.ts'e delege
      if (player.hand.length > 0) {
          let discardIndex = pickBestDiscardIndex({
              hand: player.hand,
              jokerColor: room.jokerColor,
              jokerValue: room.jokerValue,
          });
          if (discardIndex < 0 || discardIndex >= player.hand.length) {
              discardIndex = secureRandomInt(0, player.hand.length);
          }

          const [discardedTile] = player.hand.splice(discardIndex, 1);
          room.discardPiles[playerIndex].push(discardedTile);

          // 3. Advance Turn
          this.logger.log(`playBotTurn success: P${playerIndex} discarded tile ${discardedTile.id}. Advancing turn...`);
          this.advanceTurn(room);
          
          return { 
              success: true, 
              drawnTile, 
              discardedTile, 
              nextTurnIndex: room.turnIndex,
              openedSeries,
              openedPairs
          };
      }
      
      this.logger.error(`playBotTurn fail: No tiles to discard (Hand len: ${player.hand.length})`);
      return { error: "No tiles to discard" };
  }

  // --- TIMER LOGIC — TurnEngine'e delege edilir ---
  private get turnCbs() {
    return {
      revertPickDiscard: (roomId: string, playerId: string, userId?: string) =>
        this.revertPickDiscard(roomId, playerId, userId),
      playBotTurn: (room: GameRoom, playerIndex: number) =>
        this.playBotTurn(room, playerIndex),
    };
  }

  startTurnTimer(room: GameRoom, onTimeout?: (room: GameRoom) => void) {
    this.turnEngine.startTurnTimer(room, this.turnCbs, onTimeout);
  }

  extendTurnTimer(room: GameRoom, extraMs: number) {
    this.turnEngine.extendTurnTimer(room, this.turnCbs, extraMs);
  }

  private advanceTurn(room: GameRoom) {
    this.turnEngine.advanceTurn(room, this.turnCbs);
  }
  // --- PROCESSABLE TILE (İŞLEK TAŞ) LOGIC ---
  processTile(
      roomId: string,
      playerId: string,
      tileId: number,
      targetPlayerId: string,
      targetSetIndex: number,
      position: 'start' | 'end' = 'end',
      opts: { batch?: boolean } = {},
  ) {
      const room = this.roomManager.getRoom(roomId);
      if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };
      
      const playerIndex = room.turnIndex;
      const player = room.players[playerIndex];
      // 1. Check Turn
      if (!player || player.id !== playerId) return { error: 'Sıra sizde değil' };

      // 2. Check if Player Opened Hand (Series or Pairs)
      // Rule: You must have opened your hand to process tiles on others (or your own).
      if (player.openedSets.length === 0 && player.openedPairs.length === 0) {
          return { error: 'Önce elinizi açmalısınız.' };
      }

      // 3. Find Tile
      const tileIndex = player.hand.findIndex(t => t.id === tileId);
      if (tileIndex === -1) return { error: 'Taş bulunamadı' };
      const tile = player.hand[tileIndex];

      // 4. Find Target Set
      // Target could be any player (including self)
      const targetPlayer = room.players.find(p => p && p.id === targetPlayerId);
      if (!targetPlayer) return { error: 'Hedef oyuncu bulunamadı' };
      
      if (targetSetIndex < 0 || targetSetIndex >= targetPlayer.openedSets.length) {
          return { error: 'Hedef seri bulunamadı' };
      }
      
      const targetSet = targetPlayer.openedSets[targetSetIndex];
      // Clone to test validity
      const testSet = [...targetSet];
      
      // Determine existing type
      const checkOriginal = isValidSeries(targetSet, room.jokerColor! as OkeyColor, room.jokerValue!);
      const isGroup = checkOriginal.type === 'group';

      if (isGroup) {
          // Group: Position doesn't matter. Add to end.
          testSet.push(tile);
      } else {
          // Run: Position matters (start or end)
          if (position === 'start') testSet.unshift(tile);
          else testSet.push(tile);
      }
      
      // 5. Validate New Set
      const checkNew = isValidSeries(testSet, room.jokerColor! as OkeyColor, room.jokerValue!);
      if (!checkNew.isValid) {
          return { error: 'Taş bu seriye uymuyor' };
      }
      
      // 6. Execute Move
      // Snapshot previous set for undo
      const previousSet = [...targetSet];
      // Remove from hand
      player.hand.splice(tileIndex, 1);
      // Update target set
      targetPlayer.openedSets[targetSetIndex] = testSet; // Replaces ref

      // GERI AL takibi: batch ise undo YOK, tekil manuel drag ise tekil undo
      if (opts.batch) {
          player.lastAction = { type: 'batch_process' };
      } else {
          player.lastAction = {
              type: 'process',
              tile,
              tileId,
              targetPlayerId,
              targetSetIndex,
              position,
              previousSet,
          };
      }

      this.logger.log(`[ProcessTile] ${player.name} processed tile ${tile.id} (Val: ${tile.value}, Col: ${tile.color}) to ${targetPlayer.name}'s set #${targetSetIndex} (batch=${!!opts.batch})`);

      return {
          success: true,
          room,
          processedTileId: tileId, // For client animation
          targetPlayerId,
          targetSetIndex,
          newSet: testSet
      };
  }

  /**
   * GERI AL — Son geri-alinabilir aksiyonu iade eder.
   * Dispatch:
   *  - 'open'          → Acilmis tum taslari hand'e geri topla + 101 ceza
   *  - 'process'       → Son tekil islenen tasi istakaya geri al, ceza yok
   *  - 'batch_process' → Reddedilir (ISLE ile toplu islenen taslar geri alinamaz)
   *  - undefined       → Reddedilir (yapilacak isim yok)
   */
  undoLastAction(roomId: string, playerId: string, userId?: string): {
      success?: boolean;
      kind?: 'open' | 'process';
      playerIndex?: number;
      penalty?: number;
      hand?: OkeyTile[];
      handSize?: number;
      // process-undo icin
      tile?: OkeyTile;
      tileId?: number;
      targetPlayerId?: string;
      targetSetIndex?: number;
      newSet?: OkeyTile[];
      error?: string;
  } {
      const room = this.roomManager.getRoom(roomId);
      if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };

      const caller = this.resolveCaller(room, playerId, userId);
      if (!caller) return { error: 'Oyuncu bulunamadı' };
      const { player, playerIdx } = caller;

      if (playerIdx !== room.turnIndex) return { error: 'Sıra sizde değil' };

      const action = player.lastAction;
      if (!action) return { error: 'Geri alınacak işlem yok' };

      if (action.type === 'batch_process') {
          return { error: 'Toplu işleme geri alınamaz' };
      }

      if (action.type === 'open') {
          // Acilmis tum taslari hand'e geri topla + 101 ceza
          const returned: OkeyTile[] = [];
          (player.openedSets || []).forEach((s) => s.forEach((t) => returned.push(t)));
          (player.openedPairs || []).forEach((p) => p.forEach((t) => returned.push(t)));
          player.hand.push(...returned);

          player.openedSets = [];
          player.openedPairs = [];
          player.hasOpenedSeries = false;
          player.hasOpenedPairs = false;
          player.openedFromClosed = false;

          const penalty = 101;
          player.score += penalty;
          player.lastAction = undefined;

          this.logger.log(`[Undo/Open] ${player.name} took back ${returned.length} tiles. +${penalty}`);

          return {
              success: true,
              kind: 'open',
              playerIndex: playerIdx,
              penalty,
              hand: player.hand,
              handSize: player.hand.length,
          };
      }

      // action.type === 'process'
      const { tile, tileId, targetPlayerId, targetSetIndex, previousSet } = action;
      const targetPlayer = room.players.find(p => p && p.id === targetPlayerId);
      if (!targetPlayer) {
          player.lastAction = undefined;
          return { error: 'Hedef oyuncu artık bulunamıyor' };
      }
      if (!targetPlayer.openedSets[targetSetIndex]) {
          player.lastAction = undefined;
          return { error: 'Hedef seri artık bulunamıyor' };
      }

      // Hedef seti eski haline dondur, tasi istakaya iade et
      targetPlayer.openedSets[targetSetIndex] = previousSet;
      player.hand.push(tile);

      player.lastAction = undefined;
      this.logger.log(`[Undo/Process] ${player.name} undid process of tile ${tileId} from ${targetPlayer.name}'s set #${targetSetIndex}`);

      return {
          success: true,
          kind: 'process',
          playerIndex: playerIdx,
          tile,
          tileId,
          targetPlayerId,
          targetSetIndex,
          newSet: previousSet,
          hand: player.hand,
          handSize: player.hand.length,
      };
  }

  private scheduleAutoRestart(room: GameRoom) {
      if (!room.players || room.players.filter(p => !!p).length < 4) {
           this.logger.log("[AutoRestart] Room not full, skipping auto-restart.");
           return;
      }

      this.logger.log(`[AutoRestart] Scheduling for Room ${room.id} in ${RESTART_DELAY_MS / 1000}s`);

      setTimeout(() => {
          // Oda hala dolu + oyun manuel baslatilmamis olmalı
          if (room.players.filter(p => !!p).length !== 4 || room.isGameStarted) return;

          this.logger.log("[AutoRestart] Executing restart...");
          this.startGame(room.id);

          // Gateway'in game_started broadcast ve timer kurma islerini yapmasi icin callback (BUG-006 fix)
          if (room.onAutoRestart) {
              try {
                  room.onAutoRestart(room);
              } catch (e) {
                  this.logger.error('[AutoRestart] callback error:', e);
              }
          } else {
              this.logger.warn('[AutoRestart] room.onAutoRestart not set — clients may not receive game_started');
          }
      }, RESTART_DELAY_MS);
  }

  // --- PICK DISCARD LOGIC ---

  pickDiscard(roomId: string, userId: string): { success?: boolean; tile?: OkeyTile; error?: string } {
      const room = this.roomManager.getRoom(roomId);
      if (!room) return { error: "Room not found" };

      const playerIndex = room.players.findIndex(p => p && p.id === userId);
      if (playerIndex === -1) return { error: "Player not found" };

      if (room.turnIndex !== playerIndex) return { error: "Not your turn" };
      
      const player = room.players[playerIndex]!;
      if (player.hand.length >= 22) return { error: "Already drew a tile" };

      // Identify Left Player
      // Visual Left is previous in Turn Order (Counter-Clockwise?)
      // In Okey, turns go counter-clockwise (Right to Left).
      // So "Left" neighbor is the one who played BEFORE me.
      // previousIndex = (current - 1 + 4) % 4
      const leftPlayerIndex = (playerIndex - 1 + 4) % 4;
      const discardPile = room.discardPiles[leftPlayerIndex];

      if (discardPile.length === 0) return { error: "No tile to pick" };

      const tile = discardPile.pop();
      if (!tile) return { error: "No tile found" };

      player.hand.push(tile);
      player.pickedTileId = tile.id;
      player.hasDrawnThisTurn = true; // pick-discard da tas cekme yerine gecer

      // Open Okey tracking: left neighbor discarded a REAL joker (not fake okey)
      const wasJokerDiscard =
          !!room.jokerColor &&
          room.jokerValue !== null &&
          !tile.isFakeOkey &&
          tile.color === (room.jokerColor as any) &&
          tile.value === room.jokerValue;
      player.pickedFromJokerDiscard = wasJokerDiscard;

      this.logger.log(`[PickDiscard] ${player.name} picked tile ${tile.id} from P${leftPlayerIndex}${wasJokerDiscard ? ' (OKEY!)' : ''}`);

      return { success: true, tile };
  }

  revertPickDiscard(
    roomId: string,
    clientSocketId: string,
    userId?: string,
  ): { success?: boolean; penalty?: number; error?: string; tile?: OkeyTile; playerIndex?: number } {
      const room = this.roomManager.getRoom(roomId);
      if (!room) return { error: "Room not found" };

      // userId primary, socket.id fallback
      let playerIndex = -1;
      if (userId) {
        playerIndex = room.players.findIndex(p => p && p.userId === userId);
      }
      if (playerIndex === -1) {
        playerIndex = room.players.findIndex(p => p && p.id === clientSocketId);
      }
      if (playerIndex === -1) return { error: "Player not found" };

      const player = room.players[playerIndex]!;
      if (!player.pickedTileId) return { error: "No picked tile to revert" };

      const tileIdx = player.hand.findIndex(t => t.id === player.pickedTileId);
      if (tileIdx === -1) return { error: "Picked tile not found in hand" };

      const [tile] = player.hand.splice(tileIdx, 1);

      // Return to Left Player's Discard pile
      const leftPlayerIndex = (playerIndex - 1 + 4) % 4;
      room.discardPiles[leftPlayerIndex].push(tile);

      // Ceza yok — yandan alinan tas serbestce geri birakilabilir
      const penalty = 0;
      player.pickedTileId = undefined;
      player.pickedFromJokerDiscard = false;

      // Revert sonrasinda kullanici tekrar CEKMEK zorunda — hasDrawnThisTurn'u reset et
      player.hasDrawnThisTurn = false;

      this.logger.log(`[RevertPick] ${player.name} reverted tile ${tile.id}. Penalty: ${penalty}`);

      return { success: true, penalty, tile: tile as any, playerIndex };
  }

  // --- SKIP OPEN (Folded mode) ---
  skipOpen(roomId: string, playerId: string, userId?: string): {
    success?: boolean;
    playerIndex?: number;
    nextTurnIndex?: number;
    allSkipped?: boolean;
    error?: string;
  } {
    const room = this.roomManager.getRoom(roomId);
    if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };
    if (!room.settings.isFolded) return { error: 'Pas geçme sadece katlamalı modda' };

    const playerIndex = room.turnIndex;
    const player = room.players[playerIndex];
    if (!player) return { error: 'Sıra sizde değil' };

    // Socket healing
    if (player.id !== playerId && userId && player.userId === userId) {
      player.id = playerId;
    }
    if (player.id !== playerId) return { error: 'Sıra sizde değil' };

    // Already opened → cannot pass
    if (player.hasOpenedSeries || player.hasOpenedPairs) {
      return { error: 'Zaten eli açtınız' };
    }

    player.skipOpenThisCycle = true;
    room.skippedPlayers.add(playerIndex);

    // If ALL 4 (non-opened) players have skipped → reset folded thresholds (new cycle)
    const activeUnopened = room.players
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p && !p.hasOpenedSeries && !p.hasOpenedPairs);
    const allSkipped = activeUnopened.length > 0 &&
                       activeUnopened.every(({ i }) => room.skippedPlayers.has(i));

    if (allSkipped) {
      this.logger.log(`[SkipOpen] All players skipped — resetting folded thresholds`);
      room.maxSeriesOpenValue = 0;
      room.maxPairOpenCount = 0;
      room.skippedPlayers.clear();
      room.players.forEach(p => { if (p) p.skipOpenThisCycle = false; });
    }

    this.advanceTurn(room);
    return {
      success: true,
      playerIndex,
      nextTurnIndex: room.turnIndex,
      allSkipped,
    };
  }

  // --- SWAP JOKER (Yerdeki joker'i asil taslayla degistir) ---
  swapJoker(
    roomId: string,
    playerId: string,
    replacementTileId: number,
    targetPlayerIndex: number,
    targetSetIndex: number,
    userId?: string,
  ): { success?: boolean; jokerTile?: OkeyTile; error?: string } {
    const room = this.roomManager.getRoom(roomId);
    if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };
    if (!room.jokerColor || room.jokerValue === null) return { error: 'Joker yok' };

    const meIdx = room.players.findIndex(p => p && (p.id === playerId || (userId && p.userId === userId)));
    if (meIdx === -1) return { error: 'Oyuncu bulunamadı' };
    const me = room.players[meIdx]!;
    if (me.id !== playerId && userId && me.userId === userId) me.id = playerId;

    // Swap only on your turn AND only if you've opened at least once
    if (room.turnIndex !== meIdx) return { error: 'Sıra sizde değil' };
    if (!me.hasOpenedSeries && !me.hasOpenedPairs) return { error: 'Önce el açmalısınız' };

    const targetPlayer = room.players[targetPlayerIndex];
    if (!targetPlayer) return { error: 'Hedef oyuncu yok' };
    const targetSet = targetPlayer.openedSets?.[targetSetIndex];
    if (!targetSet) return { error: 'Hedef set bulunamadı' };

    const jokerIdx = targetSet.findIndex(t =>
      !t.isFakeOkey && t.color === room.jokerColor && t.value === room.jokerValue,
    );
    if (jokerIdx === -1) return { error: 'Bu sette joker yok' };

    const replacementInHand = me.hand.find(t => t.id === replacementTileId);
    if (!replacementInHand) return { error: 'Elinizde böyle bir taş yok' };
    if (replacementInHand.isFakeOkey) return { error: 'Sahte okey ile joker değiştirilemez' };

    // Determine what value/color the joker represents
    const { jokerRepresentation } = require('./game.logic') as typeof import('./game.logic');
    const repr = jokerRepresentation(targetSet, jokerIdx, room.jokerColor as any, room.jokerValue);
    if (!repr) return { error: 'Joker gösterimi belirlenemedi' };

    // Replacement tile must match
    if (replacementInHand.color !== repr.color || replacementInHand.value !== repr.value) {
      return { error: `Değiştirme taşı uygun değil (${repr.color} ${repr.value} gerekli)` };
    }

    // Perform swap
    const jokerTile = targetSet[jokerIdx];
    targetSet[jokerIdx] = replacementInHand;
    me.hand = me.hand.filter(t => t.id !== replacementTileId);
    me.hand.push(jokerTile);

    this.logger.log(`[SwapJoker] ${me.name} swapped ${replacementInHand.color} ${replacementInHand.value} with joker`);

    this.saveRoomToDB(roomId);
    return { success: true, jokerTile };
  }

  getPlayerIndex(roomId: string, clientId: string): number {
    const room = this.roomManager.getRoom(roomId);
    if (!room) return -1;
    return room.players.findIndex(p => p && p.id === clientId);
  }

  /**
   * Hint — oyuncuya "en iyi seri/cift kombinasyonunda hangi taslari kullanmali" ipucu verir.
   * Client bu tas ID'lerini highlight eder.
   * Kisitlama: Sadece kendi turunda, henuz acmamis oyuncular icin (yoksa cheat).
   */
  getHint(roomId: string, playerId: string, userId?: string): {
      suggestedTileIds?: number[];
      suggestedType?: 'series' | 'pairs';
      score?: number;
      error?: string;
  } {
      const room = this.roomManager.getRoom(roomId);
      if (!room || !room.isGameStarted) return { error: 'Oyun aktif değil' };

      const caller = this.resolveCaller(room, playerId, userId);
      if (!caller) return { error: 'Oyuncu bulunamadı' };
      const { player, playerIdx } = caller;

      if (playerIdx !== room.turnIndex) return { error: 'Sıra sizde değil' };

      const jokerColor = room.jokerColor as OkeyColor;
      const jokerValue = room.jokerValue!;

      // Hem series hem pairs dene — yuksek puan/cift sayisi olani onerelim
      const { sets, totalScore } = findBestSets(player.hand, jokerColor, jokerValue);
      const { pairs, pairCount } = findBestPairs(player.hand, jokerColor, jokerValue);

      // Series mevcut + skor 101+ ise onu oner
      if (totalScore >= SCORE_OPENING_MINIMUM && sets.length > 0) {
          const ids: number[] = [];
          sets.forEach(s => s.forEach(t => ids.push(t.id)));
          return { suggestedTileIds: ids, suggestedType: 'series', score: totalScore };
      }

      // Pairs yeterli sayida ise oner
      if (pairCount >= PAIRS_OPENING_MINIMUM && pairs.length > 0) {
          const ids: number[] = [];
          pairs.forEach(p => p.forEach(t => ids.push(t.id)));
          return { suggestedTileIds: ids, suggestedType: 'pairs', score: pairCount };
      }

      // Acilis yok — en kuvvetli partial kombinasyonu oner (series > pairs ise)
      if (sets.length > 0) {
          const ids: number[] = [];
          sets.forEach(s => s.forEach(t => ids.push(t.id)));
          return { suggestedTileIds: ids, suggestedType: 'series', score: totalScore };
      }
      if (pairs.length > 0) {
          const ids: number[] = [];
          pairs.forEach(p => p.forEach(t => ids.push(t.id)));
          return { suggestedTileIds: ids, suggestedType: 'pairs', score: pairCount };
      }

      return { error: 'Elinizde uygun kombinasyon bulunamadı' };
  }
}


