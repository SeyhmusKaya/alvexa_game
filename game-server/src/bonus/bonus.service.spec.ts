import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BonusService } from './bonus.service';
import { User } from '../game/entity/user.entity';
import { Transaction } from '../game/entity/transaction.entity';

class InMemoryRepo<T extends { id?: any }> {
  private store = new Map<any, T>();
  private autoId = 1;
  public manager: any;

  create(dto: Partial<T>): T { return { ...dto } as T; }
  async save(entity: any): Promise<T> {
    if (!entity.id) entity.id = this.autoId++;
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
  seed(entity: any): T {
    if (!entity.id) entity.id = this.autoId++;
    this.store.set(entity.id, entity);
    return entity;
  }
}

describe('BonusService', () => {
  let service: BonusService;
  let users: InMemoryRepo<User>;
  let txs: InMemoryRepo<Transaction>;

  beforeEach(async () => {
    users = new InMemoryRepo<User>();
    txs = new InMemoryRepo<Transaction>();
    users.manager = {
      transaction: async (fn: any) => fn({
        getRepository: (cls: any) => (cls === User ? users : txs),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BonusService,
        { provide: getRepositoryToken(User), useValue: users },
        { provide: getRepositoryToken(Transaction), useValue: txs },
      ],
    }).compile();

    service = module.get<BonusService>(BonusService);
  });

  describe('getDailyStatus', () => {
    it('hic alinmamis → available=true + cooldownRemainingMs=0', async () => {
      users.seed({ id: 1, username: 'alice', chips: 100, lastDailyBonusAt: null } as any);
      const status = await service.getDailyStatus(1);
      expect(status.available).toBe(true);
      expect(status.amount).toBe(100);
      expect(status.lastClaimedAt).toBeNull();
      expect(status.cooldownRemainingMs).toBe(0);
    });

    it('24 saat gecmis → available=true', async () => {
      const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
      users.seed({ id: 2, username: 'bob', chips: 100, lastDailyBonusAt: yesterday } as any);
      const status = await service.getDailyStatus(2);
      expect(status.available).toBe(true);
    });

    it('1 saat once alindi → available=false + cooldown ~23 saat', async () => {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      users.seed({ id: 3, username: 'carol', chips: 100, lastDailyBonusAt: oneHourAgo } as any);
      const status = await service.getDailyStatus(3);
      expect(status.available).toBe(false);
      expect(status.cooldownRemainingMs).toBeGreaterThan(22 * 60 * 60 * 1000);
      expect(status.cooldownRemainingMs).toBeLessThan(24 * 60 * 60 * 1000);
      expect(status.nextAvailableAt).toBeTruthy();
    });

    it('yok olan user → NotFoundException', async () => {
      await expect(service.getDailyStatus(9999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('claimDaily', () => {
    it('hic alinmamis → +100 chip + tx log + cooldown baslar', async () => {
      users.seed({ id: 1, username: 'alice', chips: 100, lastDailyBonusAt: null } as any);
      const result = await service.claimDaily(1);
      expect(result.amount).toBe(100);
      expect(result.newBalance).toBe(200); // 100 → 200
      expect(result.lastClaimedAt).toBeTruthy();
      expect(result.cooldownRemainingMs).toBe(24 * 60 * 60 * 1000);
      expect((txs as any).store.size).toBe(1);
    });

    it('24 saat gecmeden claim → BadRequestException', async () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      users.seed({ id: 2, username: 'bob', chips: 100, lastDailyBonusAt: twoHoursAgo } as any);
      await expect(service.claimDaily(2)).rejects.toThrow(BadRequestException);
    });

    it('yok olan user → NotFoundException', async () => {
      await expect(service.claimDaily(9999)).rejects.toThrow(NotFoundException);
    });

    it('ikinci claim hemen sonrasi → BadRequest', async () => {
      users.seed({ id: 3, username: 'carol', chips: 50, lastDailyBonusAt: null } as any);
      await service.claimDaily(3); // ilk ok
      await expect(service.claimDaily(3)).rejects.toThrow(BadRequestException); // ikinci reddedilir
    });
  });
});
