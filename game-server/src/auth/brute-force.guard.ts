import { CanActivate, ExecutionContext, Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common';

/**
 * Basit brute-force koruma — IP bazinda fail sayisi takip eder.
 *
 * Kurallar:
 *  - 10 dk icinde 5 fail → 15 dk block
 *  - Basarili login → counter sifirlanir
 *
 * Dagitik sistemde Redis'e gecis tavsiye (suanki in-memory, single-instance).
 * Multi-instance'a gecildiginde BruteForceGuard'in state'i Redis hash'e tasinmali.
 */

interface FailState {
  count: number;
  firstFailAt: number;
  blockedUntil: number;
}

@Injectable()
export class BruteForceGuard implements CanActivate {
  private readonly logger = new Logger(BruteForceGuard.name);
  private readonly state = new Map<string, FailState>();

  private readonly WINDOW_MS = 10 * 60 * 1000;   // 10 dk
  private readonly MAX_FAILS = 5;
  private readonly BLOCK_MS = 15 * 60 * 1000;    // 15 dk

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const ip = this.getClientIp(req);
    const now = Date.now();
    const s = this.state.get(ip);

    if (s && s.blockedUntil > now) {
      const remainingSec = Math.ceil((s.blockedUntil - now) / 1000);
      this.logger.warn(`[BruteForce] ${ip} blocked, ${remainingSec}s remaining`);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Cok fazla hatali giris denemesi. ${Math.ceil(remainingSec / 60)} dakika sonra tekrar deneyin.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Request bu guard'dan geciyor; controller catch bloklarinda recordFail/recordSuccess cagirilir
    return true;
  }

  recordFail(req: any) {
    const ip = this.getClientIp(req);
    const now = Date.now();
    let s = this.state.get(ip);

    if (!s || now - s.firstFailAt > this.WINDOW_MS) {
      s = { count: 1, firstFailAt: now, blockedUntil: 0 };
    } else {
      s.count++;
    }

    if (s.count >= this.MAX_FAILS) {
      s.blockedUntil = now + this.BLOCK_MS;
      this.logger.warn(`[BruteForce] ${ip} BLOCKED for ${this.BLOCK_MS / 60000}m (${s.count} fails)`);
    }
    this.state.set(ip, s);
  }

  recordSuccess(req: any) {
    const ip = this.getClientIp(req);
    this.state.delete(ip);
  }

  /** Memory leak koruma — eski kayitlari temizle */
  pruneOldEntries() {
    const now = Date.now();
    const cutoff = now - (this.WINDOW_MS + this.BLOCK_MS);
    for (const [ip, s] of this.state.entries()) {
      if (s.blockedUntil < now && s.firstFailAt < cutoff) {
        this.state.delete(ip);
      }
    }
  }

  private getClientIp(req: any): string {
    // Proxy arkasindaki gercek IP (X-Forwarded-For / X-Real-IP)
    const forwarded = req.headers?.['x-forwarded-for'];
    if (forwarded) {
      return String(forwarded).split(',')[0].trim();
    }
    return req.headers?.['x-real-ip'] || req.ip || req.socket?.remoteAddress || 'unknown';
  }
}
