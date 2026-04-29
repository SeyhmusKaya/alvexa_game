import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 191 })
  username: string;

  /** bcrypt hash — null ise guest (anonim) hesap */
  @Column({ type: 'varchar', length: 191, nullable: true })
  passwordHash: string | null;

  /** Opsiyonel email — register ile gelir */
  @Column({ type: 'varchar', length: 191, nullable: true })
  email: string | null;

  /** 'guest' = localStorage userId ile gelen anonim, 'player' = register olmus hesap, 'admin' = operator */
  @Column({ type: 'varchar', length: 20, default: 'guest' })
  role: string;

  @Column({ default: 1000 })
  chips: number;

  @Column({ default: 'TL', length: 10 })
  currency: string;

  @Column({ default: 0 })
  wins: number;

  @Column({ default: 0 })
  losses: number;

  @Column({ default: 0 })
  gamesPlayed: number;

  @Column({ default: 0, type: 'bigint' })
  totalChipsWon: number;

  @Column({ default: 0, type: 'bigint' })
  totalChipsLost: number;

  @Column({ default: 0 })
  biggestWin: number;

  @Column({ default: 0 })
  currentStreak: number;

  @Column({ default: 0 })
  bestStreak: number;

  @Column({
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP'
  })
  createdAt: Date;

  @Column({
    type: 'datetime',
    nullable: true
  })
  updatedAt: Date;

  /** Daily bonus son alim zamani — null ise hic alinmamis */
  @Column({
    type: 'datetime',
    nullable: true,
  })
  lastDailyBonusAt: Date | null;

  /**
   * Token versiyonu — admin "force logout all" cagirirsa +1 yapilir.
   * Refresh token verify'inda karsilastirilir: payload.v < user.tokenVersion → reddet.
   * Access token'lar 15dk yasar — blast radius kisa, DB hit gerekmiyor.
   */
  @Column({ type: 'int', default: 0 })
  tokenVersion: number;
}
