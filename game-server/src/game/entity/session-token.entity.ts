import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Operator } from './operator.entity';

/**
 * Launch URL icin gecici oturum token'i.
 * Operator "play with player X" icin token uretir, biz player'i o session ile eslestiririz.
 */
@Entity('session_tokens')
export class SessionToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ length: 128 })
  token: string; // Cryptographically random

  @Index()
  @Column()
  operatorId: string;

  @ManyToOne(() => Operator)
  @JoinColumn({ name: 'operatorId' })
  operator: Operator;

  /** Operator'un player kimligi (bizim DB'mizde karsiliği yok, operator referans) */
  @Column({ length: 100 })
  operatorPlayerId: string;

  /** Player'in operator'daki bakiye (ilk launch'ta snapshot, gercek wallet API sorgusu icin referans) */
  @Column({ type: 'int', default: 0 })
  initialBalance: number;

  /** Currency — USD, EUR, TL */
  @Column({ length: 10, default: 'TL' })
  currency: string;

  /** Kullanildiysa bir daha kabul etme */
  @Column({ default: false })
  consumed: boolean;

  @Index()
  @Column({ type: 'datetime' })
  expiresAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}
