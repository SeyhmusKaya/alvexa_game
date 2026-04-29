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

/**
 * Minimal mock repository — test ortaminda DB'siz cagirilabilir.
 * TypeORM repository kontrat'i kismi uyumlu.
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

describe('GameService', () => {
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
        { provide: TurnEngine, useValue: { startTurnTimer: jest.fn(), extendTurnTimer: jest.fn(), advanceTurn: jest.fn() } },
        { provide: RoomManager, useValue: {
            getRoom: jest.fn().mockReturnValue(null),
            getAllRoomsMap: jest.fn().mockReturnValue(new Map()),
            getRooms: jest.fn().mockReturnValue([]),
            createRoom: jest.fn().mockResolvedValue(undefined),
            saveRoomToDB: jest.fn().mockResolvedValue(undefined),
            saveAllRoomsToDB: jest.fn().mockResolvedValue(undefined),
            initializeRooms: jest.fn().mockResolvedValue(undefined),
            cleanupEmptyRooms: jest.fn().mockResolvedValue(0),
            clearAllTimers: jest.fn(),
            evictFromOtherRooms: jest.fn().mockResolvedValue(undefined),
            resetBotOnlyRoomIfNeeded: jest.fn(),
            joinRoom: jest.fn().mockResolvedValue({ playerIndex: 0, room: null }),
            deleteRoom: jest.fn().mockResolvedValue(undefined),
            deleteRoomFromMemory: jest.fn(),
            getLeaguesWithStats: jest.fn().mockReturnValue([]),
            getRoomsByLeague: jest.fn().mockReturnValue([]),
          }
        },
      ],
    }).compile();

    service = module.get<GameService>(GameService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('getPlayerIndex returns -1 for unknown room', () => {
    expect(service.getPlayerIndex('nonexistent', 'anyone')).toBe(-1);
  });

  it('getRoom returns null for unknown room', () => {
    expect(service.getRoom('nonexistent')).toBeNull();
  });
});
