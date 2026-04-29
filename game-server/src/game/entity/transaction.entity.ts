import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { User } from './user.entity';

export enum TransactionReason {
  GAME_WIN = 'GAME_WIN',
  GAME_LOSS = 'GAME_LOSS',
  DAILY_BONUS = 'DAILY_BONUS',
  INITIAL_BONUS = 'INITIAL_BONUS',
  GAME_FEE = 'GAME_FEE',
  // Seamless Wallet (operator-driven)
  WALLET_DEBIT = 'WALLET_DEBIT',
  WALLET_CREDIT = 'WALLET_CREDIT',
  WALLET_ROLLBACK = 'WALLET_ROLLBACK',
}

@Entity()
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column()
  userId: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  amount: number; // Positive or Negative

  @Column({
      type: 'enum',
      enum: TransactionReason
  })
  reason: TransactionReason;

  @Column({ nullable: true })
  relatedGameId: string;

  /** Seamless Wallet: operator referansi (nullable — internal islemlerde null) */
  @Column({ type: 'varchar', length: 36, nullable: true })
  @Index()
  operatorId: string | null;

  /**
   * Idempotency key — Seamless Wallet API icin tekrarlanan istekler.
   * Ayni anahtarla gelen debit/credit ikinci kez uygulanmaz.
   * Internal islemlerde null.
   */
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Index({ unique: true, where: '"idempotencyKey" IS NOT NULL' as any })
  idempotencyKey: string | null;

  /** Islem onceki bakiye — audit trail */
  @Column({ type: 'int', nullable: true })
  balanceBefore: number | null;

  /** Islem sonrasi bakiye */
  @Column({ type: 'int', nullable: true })
  balanceAfter: number | null;

  @Column({
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP'
  })
  @Index()
  createdAt: Date;
}
