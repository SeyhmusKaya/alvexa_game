import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export interface ReplayMove {
  t: number;           // turn number
  p: number;           // playerIndex
  a: 'draw' | 'discard' | 'open_series' | 'open_pairs' | 'finish' | 'pick' | 'process';
  tileId?: number;     // tile involved
  sets?: number[][];   // set tile IDs (for open_series/open_pairs)
}

@Entity()
export class GameHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  roomId: string;

  @Column('simple-json')
  players: string[]; // List of names or IDs

  @Column({ nullable: true })
  winnerName: string;

  @Column('simple-json', { nullable: true })
  scores: number[];

  @Column({ 
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP'
  })
  startTime: Date;

  @Column({
    type: 'datetime',
    nullable: true
  })
  endTime: Date;

  @Column({ type: 'json', nullable: true })
  moves?: ReplayMove[];
}
