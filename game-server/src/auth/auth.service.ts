import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../game/entity/user.entity';
import { Transaction, TransactionReason } from '../game/entity/transaction.entity';
import { MetricsService } from '../metrics/metrics.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 10;
const INITIAL_CHIPS = 1000;

export interface JwtPayload {
  sub: number;        // user.id
  username: string;
  role: string;
  type?: 'access' | 'refresh';
  /** Token versiyonu — admin force-logout sonrasi eski refresh'ler reddedilir */
  v?: number;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: number;
    username: string;
    email: string | null;
    role: string;
    chips: number;
    currency: string;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Transaction)
    private readonly txs: Repository<Transaction>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly metrics: MetricsService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const uname = dto.username.trim().toLowerCase();

    // Kullanici adi mevcut mu?
    const existing = await this.users.findOne({ where: { username: uname } });
    if (existing && existing.passwordHash) {
      throw new ConflictException('Bu kullanıcı adı zaten alınmış.');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    let user: User;
    let isFreshAccount = false;
    if (existing) {
      // Mevcut guest user'i upgrade et (chip'leri korunur)
      existing.passwordHash = passwordHash;
      existing.email = dto.email ?? null;
      existing.role = 'player';
      user = await this.users.save(existing);
    } else {
      user = this.users.create({
        username: uname,
        passwordHash,
        email: dto.email ?? null,
        role: 'player',
        chips: INITIAL_CHIPS,
        currency: 'TL',
      });
      user = await this.users.save(user);
      isFreshAccount = true;
    }

    // Yeni kullanici icin INITIAL_BONUS transaction log — audit trail
    if (isFreshAccount) {
      try {
        const txn = this.txs.create({
          user,
          userId: user.id,
          amount: INITIAL_CHIPS,
          reason: TransactionReason.INITIAL_BONUS,
        });
        await this.txs.save(txn);
      } catch (err) {
        // Transaction log fail etse de register basarili — chip zaten atandi
        this.logger.warn('[Auth] INITIAL_BONUS transaction log failed:', err);
      }
    }

    this.metrics.authOps.inc({ type: 'register', status: isFreshAccount ? 'new' : 'upgrade' });
    return this.issueAuth(user);
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const uname = dto.username.trim().toLowerCase();
    const user = await this.users.findOne({ where: { username: uname } });
    if (!user || !user.passwordHash) {
      this.metrics.authOps.inc({ type: 'login', status: 'fail' });
      throw new UnauthorizedException('Kullanıcı adı veya parola hatalı.');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      this.metrics.authOps.inc({ type: 'login', status: 'fail' });
      throw new UnauthorizedException('Kullanıcı adı veya parola hatalı.');
    }

    this.metrics.authOps.inc({ type: 'login', status: 'success' });
    return this.issueAuth(user);
  }

  /** Id ile aktif kullanicinin profilini doner — /auth/me icin */
  async getMeById(id: number) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new UnauthorizedException('Kullanıcı bulunamadı.');
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      chips: user.chips,
      currency: user.currency,
      wins: user.wins,
      losses: user.losses,
      gamesPlayed: user.gamesPlayed,
      createdAt: user.createdAt,
    };
  }

  /** Access token dogrula — bozuk/expired/refresh-tipli ise exception atar */
  async verifyToken(token: string): Promise<JwtPayload> {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: this.config.get<string>('JWT_SECRET'),
      });
      if (!payload || typeof payload.sub !== 'number') {
        throw new BadRequestException('Geçersiz token.');
      }
      // Refresh token access yerine kullanilmasin
      if (payload.type === 'refresh') {
        throw new UnauthorizedException('Access token gerekli, refresh token degil.');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Token doğrulanamadı.');
    }
  }

  /**
   * Refresh token ile access + refresh cifti yeniden olusturur (rotation).
   * Eski refresh token tekrar kullanilamaz (JWT expires + type check).
   */
  async refreshTokens(refreshToken: string): Promise<AuthResponse> {
    const secret = this.config.get<string>('JWT_SECRET');
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, { secret });
    } catch {
      throw new UnauthorizedException('Refresh token geçersiz veya süresi dolmuş.');
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Bu bir refresh token değil.');
    }

    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user) {
      this.metrics.authOps.inc({ type: 'refresh', status: 'fail' });
      throw new UnauthorizedException('Kullanıcı bulunamadı.');
    }

    // Token versiyonu check — admin force-logout sonrasi eski refresh'ler reddedilir
    const tokenV = payload.v ?? 0;
    if (tokenV < (user.tokenVersion ?? 0)) {
      this.metrics.authOps.inc({ type: 'refresh', status: 'fail' });
      throw new UnauthorizedException('Oturum sonlandirilmis — lutfen yeniden giris yapin.');
    }

    this.metrics.authOps.inc({ type: 'refresh', status: 'success' });
    return this.issueAuth(user);
  }

  private async issueAuth(user: User): Promise<AuthResponse> {
    const basePayload: JwtPayload = {
      sub: user.id,
      username: user.username,
      role: user.role,
    };
    const secret = this.config.get<string>('JWT_SECRET');

    const accessToken = await this.jwt.signAsync(
      { ...basePayload, type: 'access' } as any,
      {
        secret,
        expiresIn: this.config.get<string>('JWT_ACCESS_EXPIRES', '15m'),
      } as any,
    );

    // Refresh token'a user.tokenVersion ekle → admin force-logout sonrasi revocation
    const refreshToken = await this.jwt.signAsync(
      { ...basePayload, type: 'refresh', v: user.tokenVersion ?? 0 } as any,
      {
        secret,
        expiresIn: this.config.get<string>('JWT_REFRESH_EXPIRES', '7d'),
      } as any,
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        chips: user.chips,
        currency: user.currency,
      },
    };
  }
}
