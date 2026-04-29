import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../game/entity/user.entity';
import { Transaction, TransactionReason } from '../game/entity/transaction.entity';
import type { Operator } from '../game/entity/operator.entity';
import { MetricsService } from '../metrics/metrics.service';
import { OperatorWalletClient, OpWalletPayload } from './operator-wallet.client';

/**
 * Seamless Wallet API core servisi.
 *
 * MVP implementasyonu: operator'un cagirdigi debit/credit/rollback'leri
 * bizim DB'mizdeki User.chips kolonuna uygular (internal wallet).
 *
 * Ileri asamada: operator'un kendi wallet endpoint'ine HTTP proxy (true seamless)
 * — `operator.walletEndpoint` kullanilir, user.chips sadece cache olur.
 *
 * Idempotency: ayni `idempotencyKey` ile ikinci istek nooperation doner.
 * Finansal butunluk: her operasyon `manager.transaction()` + `pessimistic_write` lock.
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Transaction) private readonly txs: Repository<Transaction>,
    private readonly metrics: MetricsService,
    private readonly opWallet: OperatorWalletClient,
  ) {}

  /** Operator playerId'sine gore bizim user'imizi bulur (username = `op:{slug}:{playerId}`) */
  private async findOrCreateUser(operator: Operator, playerId: string): Promise<User> {
    const username = `op:${operator.slug}:${playerId}`.toLowerCase().slice(0, 191);
    let user = await this.users.findOne({ where: { username } });
    if (user) return user;

    // Lazy create — operator tarafi launch flow'unda onceden olusturmadiysa
    user = this.users.create({
      username,
      passwordHash: null,
      email: null,
      role: 'guest',
      chips: 0, // Wallet chips operator kontrolunde; initial 0
      currency: 'TL',
    });
    return this.users.save(user);
  }

  async getBalance(operator: Operator, playerId: string): Promise<{ playerId: string; balance: number; currency: string }> {
    const user = await this.findOrCreateUser(operator, playerId);
    return { playerId, balance: user.chips, currency: user.currency };
  }

  /**
   * Debit (bahis kesintisi) — kullanicinin bakiyesi amount >= kontrolu.
   * Idempotent: ayni idempotencyKey ile ikinci cagri ayni sonucu doner.
   */
  async debit(
    operator: Operator,
    playerId: string,
    amount: number,
    idempotencyKey: string,
    gameRef?: string,
  ) {
    return this.applyOp(operator, playerId, -amount, TransactionReason.WALLET_DEBIT, idempotencyKey, gameRef, 'debit');
  }

  async credit(
    operator: Operator,
    playerId: string,
    amount: number,
    idempotencyKey: string,
    gameRef?: string,
  ) {
    return this.applyOp(operator, playerId, +amount, TransactionReason.WALLET_CREDIT, idempotencyKey, gameRef, 'credit');
  }

  /**
   * Rollback — orijinal transaction'i bul ve tersini uygula.
   * originalIdempotencyKey ile daha onceki islem lokalize edilir.
   */
  async rollback(
    operator: Operator,
    playerId: string,
    originalIdempotencyKey: string,
    idempotencyKey: string,
  ) {
    const orig = await this.txs.findOne({
      where: { idempotencyKey: originalIdempotencyKey, operatorId: operator.id },
    });
    if (!orig) throw new NotFoundException('Orijinal transaction bulunamadi.');

    // Idempotent rollback check
    const existing = await this.txs.findOne({ where: { idempotencyKey } });
    if (existing) {
      return { idempotent: true, transaction: existing };
    }

    // Tersini uygula — orig.amount negatif ise rollback pozitif, vice versa
    const rollbackAmount = -orig.amount;
    return this.applyOp(
      operator,
      playerId,
      rollbackAmount,
      TransactionReason.WALLET_ROLLBACK,
      idempotencyKey,
      orig.relatedGameId || undefined,
      'rollback',
      originalIdempotencyKey,
    );
  }

  /**
   * Ortak operasyon uygulayicisi — atomic + idempotent.
   * delta pozitif = credit, negatif = debit.
   *
   * Mode secimi:
   * - operator.walletEndpoint set ise → HTTP proxy (true seamless). Operator yeni bakiyeyi doner,
   *   biz local DB'ye cache mirror yapariz + audit log tutariz.
   * - Endpoint null ise → internal wallet (bizim user.chips yetkili).
   */
  private async applyOp(
    operator: Operator,
    playerId: string,
    delta: number,
    reason: TransactionReason,
    idempotencyKey: string,
    gameRef?: string,
    op?: 'debit' | 'credit' | 'rollback',
    originalIdempotencyKey?: string,
  ) {
    // TRUE SEAMLESS MODE: operator kendi ledger'ini tutuyor
    if (operator.walletEndpoint) {
      return this.applyOpProxy(operator, playerId, delta, reason, idempotencyKey, gameRef, op!, originalIdempotencyKey);
    }
    return this.users.manager.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const txRepo = manager.getRepository(Transaction);

      // Idempotency check — ayni key daha once kullanildiysa eski sonucu don
      const existing = await txRepo.findOne({ where: { idempotencyKey } });
      if (existing) {
        this.logger.log(`[Wallet] idempotent hit: ${idempotencyKey} → ${existing.id}`);
        const user = await userRepo.findOne({ where: { id: existing.userId } });
        return {
          idempotent: true,
          transaction: existing,
          balance: user ? user.chips : 0,
          currency: user ? user.currency : 'TL',
        };
      }

      // User fetch + pessimistic lock
      const username = `op:${operator.slug}:${playerId}`.toLowerCase().slice(0, 191);
      let user = await userRepo.findOne({
        where: { username },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        // Create — yine de lock uygulayamayiz (row yok), ama yeni row unique insert
        user = userRepo.create({
          username,
          passwordHash: null,
          email: null,
          role: 'guest',
          chips: 0,
          currency: 'TL',
        });
        user = await userRepo.save(user);
      }

      const balanceBefore = user.chips;
      const newBalance = balanceBefore + delta;

      if (newBalance < 0) {
        throw new BadRequestException(`Yetersiz bakiye: ${balanceBefore} < ${Math.abs(delta)}`);
      }

      user.chips = newBalance;
      await userRepo.save(user);

      const tx = txRepo.create({
        user,
        userId: user.id,
        amount: delta,
        reason,
        operatorId: operator.id,
        idempotencyKey,
        relatedGameId: gameRef || null as any,
        balanceBefore,
        balanceAfter: newBalance,
      });
      const savedTx = await txRepo.save(tx);

      this.logger.log(`[Wallet] ${reason} op=${operator.slug} player=${playerId} delta=${delta} bal=${balanceBefore}→${newBalance}`);

      // Prometheus counter — debit/credit/rollback label'li
      const typeLabel = reason.toLowerCase().replace('wallet_', '');
      this.metrics.walletOps.inc({ type: typeLabel });

      return {
        idempotent: false,
        transaction: savedTx,
        balance: newBalance,
        currency: user.currency,
      };
    });
  }

  /**
   * TRUE SEAMLESS — operator kendi ledger'i icin yetkili, biz proxy ederiz.
   * Akis: HTTP proxy -> basarili ise local audit log + cache mirror.
   * Hata: HTTP fail → BadRequest (caller retry/rollback yapar).
   */
  private async applyOpProxy(
    operator: Operator,
    playerId: string,
    delta: number,
    reason: TransactionReason,
    idempotencyKey: string,
    gameRef: string | undefined,
    op: 'debit' | 'credit' | 'rollback',
    originalIdempotencyKey?: string,
  ) {
    // Idempotency check — local audit log
    const existing = await this.txs.findOne({ where: { idempotencyKey } });
    if (existing) {
      this.logger.log(`[Wallet/Proxy] idempotent hit: ${idempotencyKey} → ${existing.id}`);
      const user = await this.users.findOne({ where: { id: existing.userId } });
      return {
        idempotent: true,
        transaction: existing,
        balance: user ? user.chips : existing.balanceAfter ?? 0,
        currency: user ? user.currency : 'TL',
      };
    }

    const payload: OpWalletPayload = {
      op,
      playerId,
      amount: Math.abs(delta),
      idempotencyKey,
      gameRef,
      originalIdempotencyKey,
      currency: 'TL',
    };

    let res;
    try {
      res = await this.opWallet.call(operator, payload);
    } catch (err: any) {
      this.logger.warn(`[Wallet/Proxy] ${operator.slug} ${op} fail: ${err.message}`);
      throw new BadRequestException(`Operator wallet erisilemedi: ${err.message}`);
    }

    // Mirror + audit log — atomic
    return this.users.manager.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const txRepo = manager.getRepository(Transaction);

      const username = `op:${operator.slug}:${playerId}`.toLowerCase().slice(0, 191);
      let user = await userRepo.findOne({
        where: { username },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        user = userRepo.create({
          username,
          passwordHash: null,
          email: null,
          role: 'guest',
          chips: res.balance,
          currency: res.currency,
        });
        user = await userRepo.save(user);
      }

      const balanceBefore = user.chips;
      user.chips = res.balance; // operator authoritative
      user.currency = res.currency;
      await userRepo.save(user);

      const tx = txRepo.create({
        user,
        userId: user.id,
        amount: delta,
        reason,
        operatorId: operator.id,
        idempotencyKey,
        relatedGameId: gameRef || (null as any),
        balanceBefore,
        balanceAfter: res.balance,
      });
      const savedTx = await txRepo.save(tx);

      this.logger.log(`[Wallet/Proxy] ${reason} op=${operator.slug} player=${playerId} delta=${delta} bal=${balanceBefore}→${res.balance}`);
      const typeLabel = reason.toLowerCase().replace('wallet_', '');
      this.metrics.walletOps.inc({ type: typeLabel });

      return {
        idempotent: false,
        transaction: savedTx,
        balance: res.balance,
        currency: res.currency,
      };
    });
  }
}
