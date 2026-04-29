import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { OperatorService } from './operator.service';
import type { Operator } from '../game/entity/operator.entity';

/**
 * B2B Operator guard — `X-Api-Key` header ile authenticate eder.
 * Seamless Wallet endpoint'lerinde kullanilir, JWT guard yerine.
 *
 * Gecerli istekte: `req.operator: Operator` set edilir.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly operatorService: OperatorService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const apiKey: string | undefined =
      req.headers['x-api-key'] ||
      req.headers['X-Api-Key' as any];
    if (!apiKey || typeof apiKey !== 'string' || apiKey.length < 32) {
      throw new UnauthorizedException('X-Api-Key header gerekli.');
    }

    try {
      const op: Operator = await this.operatorService.verifyApiKey(apiKey);
      if (op.status !== 'active') {
        throw new UnauthorizedException('Operator aktif degil.');
      }
      req.operator = op;
      return true;
    } catch {
      throw new UnauthorizedException('Gecersiz API key.');
    }
  }
}
