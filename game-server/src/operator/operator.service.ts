import { Injectable, ConflictException, NotFoundException, UnauthorizedException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { Operator } from '../game/entity/operator.entity';
import { SessionToken } from '../game/entity/session-token.entity';

const API_KEY_HASH_ROUNDS = 10;
const LAUNCH_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 dk

export interface CreateOperatorInput {
  name: string;
  slug: string;
  walletEndpoint?: string;
  commissionRate?: number;
}

export interface LaunchTokenInput {
  operatorId: string;
  operatorPlayerId: string;
  initialBalance?: number;
  currency?: string;
}

@Injectable()
export class OperatorService {
  private readonly logger = new Logger(OperatorService.name);

  constructor(
    @InjectRepository(Operator) private readonly operators: Repository<Operator>,
    @InjectRepository(SessionToken) private readonly tokens: Repository<SessionToken>,
  ) {}

  /**
   * Yeni operator kaydi + tek seferlik plain apiKey doner.
   * Hash DB'ye kaydedilir; plain key bir daha asla gorunmez.
   */
  async create(input: CreateOperatorInput): Promise<{ operator: Operator; apiKey: string }> {
    const existing = await this.operators.findOne({ where: { slug: input.slug } });
    if (existing) throw new ConflictException(`'${input.slug}' slug zaten kullanimda.`);

    const plainKey = randomBytes(24).toString('hex'); // 48 karakter hex
    const apiKeyHash = await bcrypt.hash(plainKey, API_KEY_HASH_ROUNDS);

    const op = this.operators.create({
      name: input.name,
      slug: input.slug.toLowerCase(),
      apiKeyHash,
      walletEndpoint: input.walletEndpoint ?? null,
      commissionRate: input.commissionRate ?? null,
      status: 'active',
    });
    const saved = await this.operators.save(op);
    this.logger.log(`Operator created: ${saved.slug} (${saved.id})`);

    return { operator: saved, apiKey: plainKey };
  }

  /** apiKey ile operator authenticate — Seamless Wallet isteklerinde kullanilir */
  async verifyApiKey(apiKey: string): Promise<Operator> {
    // Tum aktif operatorleri dolas (hash karsilastirmasi zaman alabilir — ilerde redis cache)
    const all = await this.operators.find({ where: { status: 'active' } });
    for (const op of all) {
      const ok = await bcrypt.compare(apiKey, op.apiKeyHash);
      if (ok) return op;
    }
    throw new UnauthorizedException('Gecersiz API key.');
  }

  async findById(id: string): Promise<Operator> {
    const op = await this.operators.findOne({ where: { id } });
    if (!op) throw new NotFoundException('Operator bulunamadi.');
    return op;
  }

  /** Slug ile arama — username pattern `op:{slug}:{playerId}` parse icin kullanilir */
  async findBySlug(slug: string): Promise<Operator | null> {
    return this.operators.findOne({ where: { slug: slug.toLowerCase() } });
  }

  async listAll(): Promise<Operator[]> {
    return this.operators.find({ order: { createdAt: 'DESC' } });
  }

  /**
   * Launch Token uret — tek kullanimlik, 5dk TTL.
   * Operator bu token ile kullanicisini bizim client'a redirect eder.
   */
  async createLaunchToken(input: LaunchTokenInput): Promise<SessionToken> {
    const op = await this.findById(input.operatorId);
    if (op.status !== 'active') throw new UnauthorizedException('Operator aktif degil.');

    const token = randomBytes(48).toString('hex'); // 96 char
    const entity = this.tokens.create({
      token,
      operatorId: op.id,
      operatorPlayerId: input.operatorPlayerId,
      initialBalance: input.initialBalance ?? 0,
      currency: input.currency ?? 'TL',
      consumed: false,
      expiresAt: new Date(Date.now() + LAUNCH_TOKEN_TTL_MS),
    });
    return this.tokens.save(entity);
  }

  /**
   * Launch Token dogrula + consumed=true isaretle.
   * Client launch URL'den geldiginde cagrilir.
   */
  async consumeLaunchToken(token: string): Promise<SessionToken> {
    const t = await this.tokens.findOne({ where: { token }, relations: ['operator'] });
    if (!t) throw new UnauthorizedException('Launch token gecersiz.');
    if (t.consumed) throw new UnauthorizedException('Launch token zaten kullanildi.');
    if (t.expiresAt.getTime() < Date.now()) throw new UnauthorizedException('Launch token suresi dolmus.');

    t.consumed = true;
    return this.tokens.save(t);
  }

  /** Expired/consumed token'lari temizle (periodic) */
  async cleanupExpiredTokens(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 saat once expire olanlari sil
    const res = await this.tokens.createQueryBuilder()
      .delete()
      .where('expiresAt < :cutoff OR consumed = :c', { cutoff, c: true })
      .execute();
    return res.affected || 0;
  }

  /** Aktif (unconsumed, not expired) token sayisi — admin dashboard icin */
  async countActiveTokens(): Promise<number> {
    return this.tokens.count({
      where: {
        consumed: false,
        expiresAt: MoreThan(new Date()),
      },
    });
  }
}
