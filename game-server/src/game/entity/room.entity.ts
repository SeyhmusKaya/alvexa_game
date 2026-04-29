import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('rooms')
export class Room {
  @PrimaryColumn({ length: 191 })
  id: string;
  
  @Column({ type: 'text' })
  players: string; // JSON string
  
  @Column({ type: 'text', nullable: true })
  deck: string; // JSON string
  
  @Column({ type: 'text', nullable: true })
  discardPiles: string; // JSON string
  
  @Column({ type: 'text', nullable: true })
  indicator: string; // JSON string
  
  @Column({ nullable: true })
  jokerColor: string;
  
  @Column({ nullable: true })
  jokerValue: number;
  
  @Column({ default: 0 })
  turnIndex: number;
  
  @Column({ default: false })
  isGameStarted: boolean;
  
  @Column({ type: 'text' })
  settings: string; // JSON string
  
  @Column({ default: 1 })
  currentRound: number;

  @Column({ default: 'TL', length: 10 })
  currency: string;
  
  @Column({ default: 0 })
  maxSeriesOpenValue: number;
  
  @Column({ default: 0 })
  maxPairOpenCount: number;
  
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
}
