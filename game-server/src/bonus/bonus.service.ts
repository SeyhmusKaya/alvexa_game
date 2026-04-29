import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../game/entity/user.entity';
import { Transaction, TransactionReason } from '../game/entity/transaction.entity';

const DAILY_BONUS_AMOUNT = 100;
const DAILY_BONUS_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 saat

export interface DailyBonusStatus {
  available: boolean;
  amount: number;
  nextAvailableAt: string | null; // ISO
  lastClaimedAt: string | null;
  cooldownRemainingMs: number;
}

export interface DailyBonusClaim extends DailyBonusStatus {
  newBalance: number;
}

@Injectable()
export class BonusService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Transaction) private readonly txs: Repository<Transaction>,
  ) {}

  /** Gunluk bonus durumu — kullanici claim edebilir mi + next available */
  async getDailyStatus(userId: number): Promise<DailyBonusStatus> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');

    const now = Date.now();
    const last = user.lastDailyBonusAt ? user.lastDailyBonusAt.getTime() : 0;
    const elapsed = now - last;
    const available = elapsed >= DAILY_BONUS_COOLDOWN_MS;
    const remainingMs = Math.max(0, DAILY_BONUS_COOLDOWN_MS - elapsed);
    const nextAvailableAt = available
      ? null
      : new Date(last + DAILY_BONUS_COOLDOWN_MS).toISOString();

    return {
      available,
      amount: DAILY_BONUS_AMOUNT,
      lastClaimedAt: user.lastDailyBonusAt ? user.lastDailyBonusAt.toISOString() : null,
      nextAvailableAt,
      cooldownRemainingMs: remainingMs,
    };
  }

  /**
   * Gunluk bonus talep et — atomic (pessimistic lock).
   * 24 saat gecmediyse 400 Bad Request.
   */
  async claimDaily(userId: number): Promise<DailyBonusClaim> {
    return this.users.manager.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const txRepo = manager.getRepository(Transaction);

      const user = await userRepo.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');

      const now = Date.now();
      const last = user.lastDailyBonusAt ? user.lastDailyBonusAt.getTime() : 0;
      const elapsed = now - last;
      if (elapsed < DAILY_BONUS_COOLDOWN_MS) {
        const remainingMs = DAILY_BONUS_COOLDOWN_MS - elapsed;
        const hours = Math.ceil(remainingMs / 3_600_000);
        throw new BadRequestException(`Günlük bonus henüz hazır değil. ${hours} saat sonra tekrar deneyin.`);
      }

      user.chips = (user.chips || 0) + DAILY_BONUS_AMOUNT;
      user.lastDailyBonusAt = new Date();
      await userRepo.save(user);

      const txn = txRepo.create({
        user,
        userId: user.id,
        amount: DAILY_BONUS_AMOUNT,
        reason: TransactionReason.DAILY_BONUS,
      });
      await txRepo.save(txn);

      return {
        available: false,
        amount: DAILY_BONUS_AMOUNT,
        newBalance: user.chips,
        lastClaimedAt: user.lastDailyBonusAt.toISOString(),
        nextAvailableAt: new Date(now + DAILY_BONUS_COOLDOWN_MS).toISOString(),
        cooldownRemainingMs: DAILY_BONUS_COOLDOWN_MS,
      };
    });
  }
}
