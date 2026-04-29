import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from '../game/entity/user.entity';
import { Transaction } from '../game/entity/transaction.entity';
import { MetricsService } from '../metrics/metrics.service';

/**
 * AuthService unit tests — DB mocked, JWT gercek (HS256 test secret).
 */

class InMemoryUsers {
  private store = new Map<number, User>();
  private autoId = 1;
  manager: any;

  create(dto: Partial<User>): User { return { ...(dto as any) } as User; }
  async save(entity: any): Promise<User> {
    if (!entity.id) entity.id = this.autoId++;
    this.store.set(entity.id, entity);
    return entity;
  }
  async findOne(options: any): Promise<User | null> {
    const where = options.where || {};
    for (const u of this.store.values()) {
      let ok = true;
      for (const [k, v] of Object.entries(where)) {
        if ((u as any)[k] !== v) { ok = false; break; }
      }
      if (ok) return u;
    }
    return null;
  }
  seedGuest(username: string, chips: number): User {
    const u: any = { id: this.autoId++, username, passwordHash: null, email: null, role: 'guest', chips, currency: 'TL', wins: 0, losses: 0, gamesPlayed: 0 };
    this.store.set(u.id, u);
    return u;
  }
}

class InMemoryTxs {
  public saved: any[] = [];
  manager: any;
  create(x: Partial<Transaction>): Transaction { return { ...(x as any) } as Transaction; }
  async save(x: any): Promise<Transaction> { this.saved.push(x); return x; }
  async findOne(): Promise<Transaction | null> { return null; }
}

const mockConfig: Partial<ConfigService> = {
  get: (key: string, def?: any) => {
    if (key === 'JWT_SECRET') return 'test-secret-at-least-32-chars-long-abc';
    if (key === 'JWT_ACCESS_EXPIRES') return '15m';
    if (key === 'JWT_REFRESH_EXPIRES') return '7d';
    return def;
  },
};

const mockMetrics: any = { authOps: { inc: jest.fn() } };

describe('AuthService', () => {
  let service: AuthService;
  let users: InMemoryUsers;
  let txs: InMemoryTxs;

  beforeEach(async () => {
    users = new InMemoryUsers();
    txs = new InMemoryTxs();

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({ secret: 'test-secret-at-least-32-chars-long-abc', signOptions: { expiresIn: '15m' } }),
      ],
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: users },
        { provide: getRepositoryToken(Transaction), useValue: txs },
        { provide: ConfigService, useValue: mockConfig },
        { provide: MetricsService, useValue: mockMetrics },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    it('yeni kayit: accessToken + refreshToken doner + initial chip 1000', async () => {
      const res = await service.register({ username: 'alice', password: 'secret123' } as any);
      expect(res.accessToken).toBeTruthy();
      expect(res.refreshToken).toBeTruthy();
      expect(res.user.username).toBe('alice');
      expect(res.user.chips).toBe(1000);
      expect(res.user.role).toBe('player');
      // INITIAL_BONUS transaction kaydedildi mi?
      expect(txs.saved.length).toBe(1);
      expect(txs.saved[0].reason).toBe('INITIAL_BONUS');
      expect(txs.saved[0].amount).toBe(1000);
    });

    it('ayni username ile 2. register → ConflictException', async () => {
      await service.register({ username: 'bob', password: 'secret123' } as any);
      await expect(
        service.register({ username: 'bob', password: 'other123' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('guest uzerine register → chip korunur, role player olur, tx log YOK', async () => {
      users.seedGuest('guest_user', 250);
      const res = await service.register({ username: 'guest_user', password: 'newpass123' } as any);
      expect(res.user.chips).toBe(250); // korundu
      expect(res.user.role).toBe('player');
      expect(txs.saved.length).toBe(0); // guest upgrade → INITIAL_BONUS yok
    });
  });

  describe('login', () => {
    it('dogru credential → token + user doner', async () => {
      await service.register({ username: 'carol', password: 'mypass123' } as any);
      const res = await service.login({ username: 'carol', password: 'mypass123' } as any);
      expect(res.accessToken).toBeTruthy();
      expect(res.user.username).toBe('carol');
    });

    it('yanlis password → UnauthorizedException', async () => {
      await service.register({ username: 'dave', password: 'rightpass' } as any);
      await expect(
        service.login({ username: 'dave', password: 'wrongpass' } as any),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('guest hesapla (passwordHash null) login → UnauthorizedException', async () => {
      users.seedGuest('guesty', 100);
      await expect(
        service.login({ username: 'guesty', password: 'anything' } as any),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('verifyToken & refresh', () => {
    it('access token verify → payload', async () => {
      const reg = await service.register({ username: 'eve', password: 'pass123' } as any);
      const payload = await service.verifyToken(reg.accessToken);
      expect(payload.username).toBe('eve');
      expect(payload.sub).toBeGreaterThan(0);
    });

    it('refresh token verify edilirse access olarak reddedilir', async () => {
      const reg = await service.register({ username: 'frank', password: 'pass123' } as any);
      await expect(service.verifyToken(reg.refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it('refreshTokens ile yeni access + refresh cifti', async () => {
      const reg = await service.register({ username: 'grace', password: 'pass123' } as any);
      const refreshed = await service.refreshTokens(reg.refreshToken);
      expect(refreshed.accessToken).toBeTruthy();
      expect(refreshed.refreshToken).toBeTruthy();
      expect(refreshed.user.username).toBe('grace');
    });
  });

  describe('getMeById', () => {
    it('var olan id → user detay', async () => {
      const reg = await service.register({ username: 'harry', password: 'pass123' } as any);
      const me = await service.getMeById(reg.user.id);
      expect(me.username).toBe('harry');
      expect(me.chips).toBe(1000);
    });

    it('yok olan id → UnauthorizedException', async () => {
      await expect(service.getMeById(9999)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('bcrypt roundtrip', () => {
    it('password hash formati + compare pass', async () => {
      const hash = await bcrypt.hash('test123', 10);
      expect(hash.startsWith('$2b$10$') || hash.startsWith('$2a$10$')).toBe(true);
      expect(await bcrypt.compare('test123', hash)).toBe(true);
      expect(await bcrypt.compare('wrong', hash)).toBe(false);
    });
  });
});
