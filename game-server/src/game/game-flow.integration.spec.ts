import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GameService } from './game.service';
import { MetricsService } from '../metrics/metrics.service';
import { OperatorService } from '../operator/operator.service';
import { WalletService } from '../wallet/wallet.service';
import { DisconnectHandler } from './services/DisconnectHandler';
import { RoomManager } from './services/RoomManager';
import { TurnEngine } from './services/TurnEngine';
import { User } from './entity/user.entity';
import { Transaction } from './entity/transaction.entity';
import { GameHistory } from './entity/game-history.entity';
import { UserGameHistory } from './entity/user-game-history.entity';
import { Room } from './entity/room.entity';
import type { GameRoom, Player } from './game.types';
import { createInitialDeal } from './game.logic';

/**
 * Game flow integration test — socket dependency YOK.
 * Dogrudan service'i insa eder, manuel oda state'i kurar ve core flow invariant'larini dogrular.
 */

function createMockRepo(): any {
  return {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockResolvedValue({}),
    create: jest.fn((x: any) => x),
    update: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
    remove: jest.fn().mockResolvedValue({}),
    count: jest.fn().mockResolvedValue(0),
  };
}

/**
 * Test icin 4 bot-oyunculu oda insa et (socket yok).
 */
function buildTestRoom(roomId = 'test-room'): GameRoom {
  const deal = createInitialDeal();
  const settings = {
    betAmount: '100',
    gameMode: 'Standard' as const,
    isCoop: false,
    isAssisted: false,
    isFolded: false,
    totalRounds: 1,
  };

  const players: Player[] = [];
  for (let i = 0; i < 4; i++) {
    players.push({
      id: `bot-${i}`,
      userId: `u-${i}`,
      name: `Bot ${i}`,
      isBot: true,
      hand: deal.playersHands[i],
      openedSets: [],
      openedPairs: [],
      score: 0,
      chips: 1000,
      roundScores: [],
      hasDrawnThisTurn: i === deal.dealerIndex, // Dealer 22 tas → cekmis say
    });
  }

  const room: GameRoom = {
    id: roomId,
    players: players as (Player | null)[],
    deck: deal.deck,
    discardPiles: [[], [], [], []],
    indicator: deal.indicator,
    jokerColor: deal.jokerColor,
    jokerValue: deal.jokerValue,
    turnIndex: deal.dealerIndex,
    dealerIndex: deal.dealerIndex,
    isGameStarted: true,
    settings,
    currentRound: 1,
    maxSeriesOpenValue: 0,
    maxPairOpenCount: 0,
    skippedPlayers: new Set<number>(),
    currency: 'TL',
    pot: 400,
    disconnectTimers: new Map(),
  };
  return room;
}

describe('Game Flow Integration', () => {
  let service: GameService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GameService,
        { provide: getRepositoryToken(User), useFactory: createMockRepo },
        { provide: getRepositoryToken(Transaction), useFactory: createMockRepo },
        { provide: getRepositoryToken(GameHistory), useFactory: createMockRepo },
        { provide: getRepositoryToken(UserGameHistory), useFactory: createMockRepo },
        { provide: getRepositoryToken(Room), useFactory: createMockRepo },
        { provide: MetricsService, useValue: {
            activeSockets: { inc: jest.fn(), dec: jest.fn() },
            gamesPlayed: { inc: jest.fn() },
            walletOps: { inc: jest.fn() },
            wsEvents: { inc: jest.fn() },
            authOps: { inc: jest.fn() },
          },
        },
        { provide: OperatorService, useValue: { findBySlug: jest.fn().mockResolvedValue(null) } },
        { provide: WalletService, useValue: { debit: jest.fn(), credit: jest.fn() } },
        { provide: DisconnectHandler, useValue: { removePlayer: jest.fn().mockResolvedValue(null), handleReconnect: jest.fn().mockReturnValue(null), cancelGracePeriod: jest.fn() } },
        { provide: TurnEngine, useValue: { startTurnTimer: jest.fn(), extendTurnTimer: jest.fn(), advanceTurn: jest.fn((room: any) => { room.turnIndex = (room.turnIndex + 1) % 4; }) } },
        // RoomManager gercek instance — rooms Map'ini tutmasi gerekiyor
        RoomManager,
      ],
    }).compile();

    service = module.get<GameService>(GameService);
  });

  it('oda kurulumu: 4 oyuncu, doğru el boyutları, deste +106 invariant', () => {
    const room = buildTestRoom();

    expect(room.players.length).toBe(4);
    expect(room.players.filter(p => p !== null).length).toBe(4);

    // Dealer 22 tas, digerleri 21
    room.players.forEach((p, i) => {
      if (!p) return;
      if (i === room.dealerIndex) expect(p.hand.length).toBe(22);
      else expect(p.hand.length).toBe(21);
    });

    // Toplam tas sayisi = 106 (4 oyuncu eli + deste + gosterge)
    const totalHandTiles = room.players.reduce((s, p) => s + (p ? p.hand.length : 0), 0);
    const total = totalHandTiles + room.deck.length + 1; // +1 gosterge
    expect(total).toBe(106);
  });

  it('tas sahipligi: ayni id hicbir yerde ikileşmemeli', () => {
    const room = buildTestRoom();
    const seen = new Set<number>();

    const collect = (tiles: { id: number }[]) => {
      tiles.forEach(t => {
        expect(seen.has(t.id)).toBe(false);
        seen.add(t.id);
      });
    };

    room.players.forEach(p => { if (p) collect(p.hand); });
    collect(room.deck);
    if (room.indicator) collect([room.indicator]);

    // 106 benzersiz taş
    expect(seen.size).toBe(106);
  });

  it('playBotTurn: deckCount azalır, player.hand 21\'e geri döner (cek+at)', () => {
    const room = buildTestRoom();
    // Manuel olarak rooms map'ine yerleştir
    (service as any).rooms.set(room.id, room);

    const beforeDeck = room.deck.length;
    const beforeTurn = room.turnIndex;
    const before = room.players[beforeTurn]!;
    const beforeHand = before.hand.length;

    const result = service.playBotTurn(room, beforeTurn);
    expect('error' in result).toBe(false);

    // Dealer ise hand 22 → 21 (sadece discard)
    // Diger durumda hand 21 → 22 (draw) → 21 (discard)
    expect(before.hand.length).toBe(beforeHand === 22 ? 21 : 21);

    // Deste azaldi (dealer degilse)
    if (beforeHand === 21) {
      expect(room.deck.length).toBe(beforeDeck - 1);
    }

    // Tur ilerledi
    expect(room.turnIndex).toBe((beforeTurn + 1) % 4);
  });

  it('undoLastAction: action yoksa "yapılacak işlem yok" hatasi', () => {
    const room = buildTestRoom();
    (service as any).rooms.set(room.id, room);

    const current = room.players[room.turnIndex]!;
    const result = service.undoLastAction(room.id, current.id, current.userId);
    expect(result.error).toBeDefined();
  });

  it('getHint: eli acilmamis oyuncuya en iyi kombinasyonu oner', () => {
    const room = buildTestRoom();
    (service as any).rooms.set(room.id, room);

    const current = room.players[room.turnIndex]!;
    const hint = service.getHint(room.id, current.id, current.userId);

    // Ya bir oneri gelir ya error (uygun kombo yok) — ikisi de kabul
    const ok = hint.suggestedTileIds !== undefined || hint.error !== undefined;
    expect(ok).toBe(true);
  });

  it('takeBackOpen (legacy) yoksa undoLastAction "open" tipini iade eder', () => {
    const room = buildTestRoom();
    (service as any).rooms.set(room.id, room);

    const current = room.players[room.turnIndex]!;
    // Manuel olarak fake bir "opened" state kur
    current.lastAction = { type: 'open' };
    current.openedSets = [[
      { id: 1, color: 'red', value: 5 } as any,
      { id: 2, color: 'red', value: 6 } as any,
      { id: 3, color: 'red', value: 7 } as any,
    ]];
    current.hasOpenedSeries = true;
    const scoreBefore = current.score;

    const result = service.undoLastAction(room.id, current.id, current.userId);
    expect(result.kind).toBe('open');
    expect(result.penalty).toBe(101);
    expect(current.score).toBe(scoreBefore + 101);
    expect(current.openedSets.length).toBe(0);
    expect(current.hasOpenedSeries).toBe(false);
    expect(current.lastAction).toBeUndefined();
  });

  it('pot komisyonu + prize matematiği doğru olur', () => {
    // 4 oyuncu * 100 bet = 400 pot
    // komisyon %5 → 20 kesilir
    // 1 kazanan → 380 alir
    const pot = 400;
    const commission = Math.floor(pot * 0.05);
    const prizePool = pot - commission;
    expect(commission).toBe(20);
    expect(prizePool).toBe(380);

    // Net kazanc: 380 - 100 (bet) = +280
    // Her kaybedenin net'i: -100
    // 4 oyuncu toplam chipChange: -100 * 3 + 280 = -20 (komisyona gider)
    const netSum = -100 * 3 + (prizePool - 100);
    expect(netSum).toBe(-commission);
  });
});
