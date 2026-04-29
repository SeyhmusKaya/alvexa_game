import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService, JwtPayload } from './auth.service';

/**
 * `@Roles('admin', 'player')` decorator — endpoint'te gerekli rolleri set eder.
 * JwtAuthGuard bu metadata'yi okur.
 */
export const Roles = (...roles: string[]) => SetMetadata('auth:roles', roles);

/**
 * HTTP endpoint JWT guard. `Authorization: Bearer <access>` header bekler.
 * `@Roles(...)` set edilmisse rol kontrolu de yapar.
 * Uygun ise request.user = JwtPayload.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedException('Authorization header gerekli (Bearer access token).');
    }

    const token = authHeader.slice(7).trim();
    const payload: JwtPayload = await this.auth.verifyToken(token);
    req.user = payload;

    // Roles kontrolu (opsiyonel)
    const requiredRoles = this.reflector.getAllAndOverride<string[]>('auth:roles', [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (requiredRoles && requiredRoles.length > 0) {
      if (!requiredRoles.includes(payload.role)) {
        throw new UnauthorizedException(`Bu endpoint için ${requiredRoles.join(' veya ')} rolü gerekli.`);
      }
    }

    return true;
  }
}
