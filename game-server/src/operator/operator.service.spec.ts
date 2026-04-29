import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { OperatorService } from './operator.service';
import { Operator } from '../game/entity/operator.entity';
import { SessionToken } from '../game/entity/session-token.entity';

class InMemoryRepo<T extends { id?: any }> {
  private store = new Map<any, T>();

  create(dto: Partial<T>): T { return { ...dto } as T; }
  async save(entity: any): Promise<T> {
    if (!entity.id) entity.id = require('crypto').randomUUID();
    this.store.set(entity.id, entity);
    return entity;
  }
  async findOne(options: any): Promise<T | null> {
    const where = options.where || {};
    for (const v of this.store.values()) {
      let ok = true;
      for (const [k, val] of Object.entries(where)) {
        if ((v as any)[k] !== val) { ok = false; break; }
      }
      if (ok) return v;
    }
    return null;
  }
  async find(options: any = {}): Promise<T[]> {
    const where = options.where || {};
    const all = Array.from(this.store.values());
    if (Object.keys(where).length === 0) return all;
    return all.filter((v) => {
      for (const [k, val] of Object.entries(where)) {
        if ((v as any)[k] !== val) return false;
      }
      return true;
    });
  }
  async count(options: any = {}): Promise<number> {
    return (await this.find(options)).length;
  }
  createQueryBuilder() {
    return {
      delete: () => this,
      where: () => this,
      execute: async () => ({ affected: 0 }),
    };
  }
}

describe('OperatorService', () => {
  let service: OperatorService;
  let operators: InMemoryRepo<Operator>;
  let tokens: InMemoryRepo<SessionToken>;

  beforeEach(async () => {
    operators = new InMemoryRepo<Operator>();
    tokens = new InMemoryRepo<SessionToken>();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OperatorService,
        { provide: getRepositoryToken(Operator), useValue: operators },
        { provide: getRepositoryToken(SessionToken), useValue: tokens },
      ],
    }).compile();

    service = module.get<OperatorService>(OperatorService);
  });

  describe('create', () => {
    it('yeni operator olusturur + plain apiKey doner', async () => {
      const res = await service.create({ name: 'Casino X', slug: 'casino-x' });
      expect(res.operator.slug).toBe('casino-x');
      expect(res.operator.status).toBe('active');
      expect(res.apiKey).toHaveLength(48); // randomBytes(24) hex
      expect(res.operator.apiKeyHash).not.toBe(res.apiKey);
      expect(res.operator.apiKeyHash.startsWith('$2')).toBe(true); // bcrypt prefix
    });

    it('slug duplicate → ConflictException', async () => {
      await service.create({ name: 'Casino X', slug: 'dup' });
      await expect(service.create({ name: 'Casino Y', slug: 'dup' })).rejects.toThrow(ConflictException);
    });

    it('slug kucuk harfe donusturulur', async () => {
      const res = await service.create({ name: 'Test', slug: 'MixedCase' });
      expect(res.operator.slug).toBe('mixedcase');
    });
  });

  describe('verifyApiKey', () => {
    it('dogru key → operator doner', async () => {
      const { operator, apiKey } = await service.create({ name: 'Verified', slug: 'verified' });
      const found = await service.verifyApiKey(apiKey);
      expect(found.id).toBe(operator.id);
    });

    it('yanlis key → UnauthorizedException', async () => {
      await service.create({ name: 'Test', slug: 'test' });
      await expect(service.verifyApiKey('wrong-key-abcdef123456')).rejects.toThrow(UnauthorizedException);
    });

    it('hic operator yok → UnauthorizedException', async () => {
      await expect(service.verifyApiKey('anything')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('findById', () => {
    it('var olan → operator', async () => {
      const { operator } = await service.create({ name: 'Test', slug: 'findme' });
      const found = await service.findById(operator.id);
      expect(found.slug).toBe('findme');
    });

    it('yok olan → NotFoundException', async () => {
      await expect(service.findById('no-such-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('createLaunchToken', () => {
    it('aktif operator icin token + 5dk TTL', async () => {
      const { operator } = await service.create({ name: 'Test', slug: 'launch-op' });
      const t = await service.createLaunchToken({
        operatorId: operator.id,
        operatorPlayerId: 'player-123',
        initialBalance: 500,
        currency: 'TL',
      });
      expect(t.token).toHaveLength(96); // randomBytes(48) hex
      expect(t.operatorPlayerId).toBe('player-123');
      expect(t.initialBalance).toBe(500);
      expect(t.consumed).toBe(false);
      const ttlMs = t.expiresAt.getTime() - Date.now();
      expect(ttlMs).toBeGreaterThan(4 * 60 * 1000);
      expect(ttlMs).toBeLessThanOrEqual(5 * 60 * 1000);
    });
  });

  describe('consumeLaunchToken', () => {
    it('ilk consume basarili + consumed=true', async () => {
      const { operator } = await service.create({ name: 'Test', slug: 'consume-op' });
      const t = await service.createLaunchToken({ operatorId: operator.id, operatorPlayerId: 'p1' });

      const consumed = await service.consumeLaunchToken(t.token);
      expect(consumed.consumed).toBe(true);
      expect(consumed.operatorPlayerId).toBe('p1');
    });

    it('ikinci consume → UnauthorizedException (already consumed)', async () => {
      const { operator } = await service.create({ name: 'Test', slug: 'double-op' });
      const t = await service.createLaunchToken({ operatorId: operator.id, operatorPlayerId: 'p2' });

      await service.consumeLaunchToken(t.token);
      await expect(service.consumeLaunchToken(t.token)).rejects.toThrow(UnauthorizedException);
    });

    it('gecersiz token → UnauthorizedException', async () => {
      await expect(service.consumeLaunchToken('invalid-token')).rejects.toThrow(UnauthorizedException);
    });
  });
});
