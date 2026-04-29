import { Test, TestingModule } from '@nestjs/testing';
import { GameGateway } from './game.gateway';
import { GameService } from './game.service';
import { AuthService } from '../auth/auth.service';
import { MetricsService } from '../metrics/metrics.service';

const mockGameService: Partial<GameService> = {
  getRoom: jest.fn().mockReturnValue(undefined),
  getPlayerIndex: jest.fn().mockReturnValue(-1),
  startTurnTimer: jest.fn(),
};

const mockAuthService: Partial<AuthService> = {
  verifyToken: jest.fn().mockResolvedValue({ sub: 1, username: 'test', role: 'player' }),
};

const mockMetrics: any = {
  activeSockets: { inc: jest.fn(), dec: jest.fn() },
  wsEvents: { inc: jest.fn() },
  gamesPlayed: { inc: jest.fn() },
};

describe('GameGateway', () => {
  let gateway: GameGateway;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GameGateway,
        { provide: GameService, useValue: mockGameService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: MetricsService, useValue: mockMetrics },
      ],
    }).compile();

    gateway = module.get<GameGateway>(GameGateway);
  });

  it('should be defined', () => {
    expect(gateway).toBeDefined();
  });
});
