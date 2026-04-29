import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * B2B Operator — dış platformlar (casino/skill-game sitesi) bu kayıtla kimlik alır.
 * Seamless Wallet API ve Launch URL flow icin temel varlik.
 */
@Entity('operators')
export class Operator {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Operator'un gosterim adi — UI/log icin */
  @Column({ length: 100 })
  name: string;

  /** Kisa isim/slug — URL + API referansi */
  @Index({ unique: true })
  @Column({ length: 50 })
  slug: string;

  /**
   * API key hash (bcrypt). Operator istek atarken plain key gonderir;
   * biz hash ile karsilastiririz. Plain key sadece ilk olusumda donulur.
   */
  @Column({ length: 191 })
  apiKeyHash: string;

  /**
   * Seamless Wallet callback endpoint — operator'un wallet'ina HTTP istek atmak icin.
   * Ornek: https://casino-x.com/api/alvexa/wallet
   */
  @Column({ type: 'varchar', length: 500, nullable: true })
  walletEndpoint: string | null;

  /** 'active' | 'suspended' | 'archived' */
  @Column({ length: 20, default: 'active' })
  status: string;

  /** Varsayilan komisyon orani (0-1); null ise platform default (0.05) */
  @Column({ type: 'decimal', precision: 5, scale: 4, nullable: true })
  commissionRate: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
