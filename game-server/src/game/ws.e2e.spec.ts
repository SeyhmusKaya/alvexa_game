import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { io, Socket } from 'socket.io-client';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GameGateway } from './game.gateway';
import { GameService } from './game.service';
import { AuthService } from '../auth/auth.service';
import { MetricsService } from '../metrics/metrics.service';
import { OperatorService } from '../operator/operator.service';
import { WalletService } from '../wallet/wallet.service';
import { User } from './entity/user.entity';
import { Transaction } from './entity/transaction.entity';
import { GameHistory } from './entity/game-history.entity';
import { UserGameHistory } from './entity/user-game-history.entity';
import { Room } from './entity/room.entity';
import { DisconnectHandler } from './services/DisconnectHandler';
import { RoomManager } from './services/RoomManager';
import { TurnEngine } from './services/TurnEngine';

/**
 * WS E2E smoke — gercek socket.io-client + gateway baglantisi.
 *
 * DB gerektirmez (mock repo'lar). Oyun iskeleti tam spin-up degil — sadece
 * handshake + event wiring dogrulanir.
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
    manager: { transaction: jest.fn() },
  };
}

const mockMetrics: any = {
  activeSockets: { inc: jest.fn(), dec: jest.fn() },
  wsEvents: { inc: jest.fn() },
  gamesPlayed: { inc: jest.fn() },
};

const mockAuthService: Partial<AuthService> = {
  verifyToken: jest.fn().mockResolvedValue({ sub: 1, username: 't', role: 'player' }),
};

describe('WebSocket E2E', () => {
  let app: INestApplication;
  let clientSocket: Socket;
  let port: number;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GameGateway,
        GameService,
        { provide: AuthService, useValue: mockAuthService },
        { provide: MetricsService, useValue: {
            ...mockMetrics,
            authOps: { inc: jest.fn() },
            walletOps: { inc: jest.fn() },
          },
        },
        { provide: getRepositoryToken(User), useFactory: createMockRepo },
        { provide: getRepositoryToken(Transaction), useFactory: createMockRepo },
        { provide: getRepositoryToken(GameHistory), useFactory: createMockRepo },
        { provide: getRepositoryToken(UserGameHistory), useFactory: createMockRepo },
        { provide: getRepositoryToken(Room), useFactory: createMockRepo },
        { provide: OperatorService, useValue: { findBySlug: jest.fn().mockResolvedValue(null) } },
        { provide: WalletService, useValue: { debit: jest.fn(), credit: jest.fn() } },
        { provide: DisconnectHandler, useValue: { removePlayer: jest.fn().mockResolvedValue(null), handleReconnect: jest.fn().mockReturnValue(null), cancelGracePeriod: jest.fn() } },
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
        { provide: TurnEngine, useValue: { startTurnTimer: jest.fn(), extendTurnTimer: jest.fn(), advanceTurn: jest.fn() } },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useWebSocketAdapter(new IoAdapter(app));
    await app.listen(0); // Rastgele port
    const server = app.getHttpServer();
    port = (server.address() as any).port;
  });

  afterAll(async () => {
    if (clientSocket) clientSocket.close();
    if (app) await app.close();
  });

  it('client handshake basarili + connection event', (done) => {
    clientSocket = io(`http://localhost:${port}`, {
      transports: ['websocket'],
      reconnection: false,
    });

    clientSocket.on('connect', () => {
      expect(clientSocket.connected).toBe(true);
      expect(clientSocket.id).toBeTruthy();
      done();
    });

    clientSocket.on('connect_error', (err) => {
      done(err);
    });
  }, 10000);

  it('list_rooms event → room_list response', (done) => {
    const sock = io(`http://localhost:${port}`, {
      transports: ['websocket'],
      reconnection: false,
    });

    sock.on('connect', () => {
      sock.emit('list_rooms');
    });

    sock.on('room_list', (data) => {
      expect(Array.isArray(data)).toBe(true);
      sock.close();
      done();
    });

    sock.on('connect_error', (err) => {
      sock.close();
      done(err);
    });

    // Fallback: 5sn sonra timeout
    setTimeout(() => {
      if (sock.connected) sock.close();
    }, 5000);
  }, 10000);
});
