import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';
import { WalletService } from './wallet.service';
import { User } from '../game/entity/user.entity';
import { Transaction, TransactionReason } from '../game/entity/transaction.entity';
import { MetricsService } from '../metrics/metrics.service';
import { OperatorWalletClient } from './operator-wallet.client';

/**
 * Wallet service unit testleri — DB'siz, mock repository.
 * Idempotency, balance check, transaction audit alanlari dogrulanir.
 */

class InMemoryRepo<T extends { id?: any }> {
  private store = new Map<any, T>();
  private autoId = 1;
  public manager: any; // Test tarafindan set edilir

  create(dto: Partial<T>): T { return { ...dto } as T; }
  async save(entity: any): Promise<T> {
    if (!entity.id) entity.id = this.autoId++;
    this.store.set(entity.id, entity);
    return entity;
  }
  async findOne(options: any): Promise<T | null> {
    for (const v of this.store.values()) {
      const where = options.where || {};
      let ok = true;
      for (const [k, val] of Object.entries(where)) {
        if ((v as any)[k] !== val) { ok = false; break; }
      }
      if (ok) return v;
    }
    return null;
  }
}

const mockOperator: any = {
  id: 'op-uuid-1',
  slug: 'testop',
  name: 'Test Operator',
  status: 'active',
  apiKeyHash: 'x',
  walletEndpoint: null,
  commissionRate: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('WalletService', () => {
  let service: WalletService;
  let userRepo: InMemoryRepo<User>;
  let txRepo: InMemoryRepo<Transaction>;

  beforeEach(async () => {
    userRepo = new InMemoryRepo<User>();
    txRepo = new InMemoryRepo<Transaction>();
    // Manager transaction proxy — her iki repo'yu da gonderir
    (userRepo as any).manager = {
      transaction: async (fn: any) => fn({
        getRepository: (cls: any) => (cls === User ? userRepo : txRepo),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WalletService,
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(Transaction), useValue: txRepo },
        { provide: MetricsService, useValue: { walletOps: { inc: jest.fn() } } },
        { provide: OperatorWalletClient, useValue: { call: jest.fn() } },
      ],
    }).compile();

    service = module.get<WalletService>(WalletService);
  });

  it('getBalance: yeni player icin 0 bakiye + lazy create', async () => {
    const res = await service.getBalance(mockOperator, 'player-1');
    expect(res.balance).toBe(0);
    expect(res.playerId).toBe('player-1');
  });

  it('credit: 100 chip eklenir + transaction log', async () => {
    const res: any = await service.credit(mockOperator, 'player-1', 100, 'idemp-key-1', 'round-1');
    expect(res.idempotent).toBe(false);
    expect(res.balance).toBe(100);
    expect(res.transaction.reason).toBe(TransactionReason.WALLET_CREDIT);
    expect(res.transaction.amount).toBe(100);
    expect(res.transaction.balanceBefore).toBe(0);
    expect(res.transaction.balanceAfter).toBe(100);
  });

  it('idempotency: ayni key ile ikinci credit no-op (bakiye degismez)', async () => {
    await service.credit(mockOperator, 'player-2', 50, 'idemp-key-2');
    const second: any = await service.credit(mockOperator, 'player-2', 50, 'idemp-key-2');
    expect(second.idempotent).toBe(true);
    expect(second.balance).toBe(50); // hala 50
  });

  it('debit: yetersiz bakiye BadRequest', async () => {
    await expect(
      service.debit(mockOperator, 'player-3', 500, 'idemp-key-3'),
    ).rejects.toThrow(BadRequestException);
  });

  it('debit → credit akisi: balance tutarli', async () => {
    await service.credit(mockOperator, 'player-4', 200, 'k-credit-1');
    const debitRes: any = await service.debit(mockOperator, 'player-4', 75, 'k-debit-1');
    expect(debitRes.balance).toBe(125);
    expect(debitRes.transaction.amount).toBe(-75);
    expect(debitRes.transaction.balanceBefore).toBe(200);
    expect(debitRes.transaction.balanceAfter).toBe(125);
  });
});
