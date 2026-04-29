import { Entity, Column, PrimaryGeneratedColumn, Index } from 'typeorm';

@Entity('user_game_history')
export class UserGameHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  userId: number;

  @Column({ length: 191 })
  username: string;

  @Column()
  @Index()
  roomId: string;

  @Column({ length: 64, nullable: true })
  leagueId: string;

  @Column({ default: 0 })
  betAmount: number;

  @Column({ default: 0 })
  chipChange: number;

  @Column({ default: 0 })
  chipsBefore: number;

  @Column({ default: 0 })
  chipsAfter: number;

  @Column({ default: 0 })
  finalScore: number;

  @Column({ default: false })
  isWinner: boolean;

  @Column({ default: 0 })
  position: number;

  @Column({ default: 0 })
  roundsPlayed: number;

  @Column({ length: 16, default: 'TL' })
  currency: string;

  @Column({
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP'
  })
  @Index()
  playedAt: Date;
}
