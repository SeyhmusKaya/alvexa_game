import { Controller, Get, Query, BadRequestException } from '@nestjs/common';
import { OperatorService } from './operator.service';

/**
 * Launch flow — client-facing, auth gerektirmez.
 * Operator, kullanicisini `/launch?token=...` URL'sine redirect eder.
 * Biz token'i consume eder, operator + player bilgisini client'a doneriz.
 * Client bu bilgiyle socket.io baglantisini kurar (userId = op:slug:playerId).
 */
@Controller('launch')
export class LaunchController {
  constructor(private readonly operator: OperatorService) {}

  /**
   * Token consume + operator/player bilgisi.
   * Response client'in session olusturmasi + socket.io handshake icin kullanilir.
   */
  @Get('consume')
  async consume(@Query('token') token: string) {
    if (!token || typeof token !== 'string' || token.length < 16) {
      throw new BadRequestException('token query param gerekli.');
    }
    const session = await this.operator.consumeLaunchToken(token);
    return {
      sessionId: session.id,
      operator: {
        id: session.operator.id,
        slug: session.operator.slug,
        name: session.operator.name,
      },
      player: {
        operatorPlayerId: session.operatorPlayerId,
        // Bizim sistemdeki username = op:slug:playerId formatinda olusur
        username: `op:${session.operator.slug}:${session.operatorPlayerId}`.toLowerCase(),
        initialBalance: session.initialBalance,
        currency: session.currency,
      },
      expiresAt: session.expiresAt,
    };
  }
}
