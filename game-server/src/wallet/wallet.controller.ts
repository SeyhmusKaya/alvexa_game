import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiKeyGuard } from '../operator/api-key.guard';
import { WalletService } from './wallet.service';
import { DebitDto, CreditDto, RollbackDto } from './dto/wallet.dto';

/**
 * Seamless Wallet API — operator apiKey guard ile korunur.
 * Tum endpoint'ler `X-Api-Key: <operator-plain-key>` header bekler.
 */
@Controller('wallet')
@UseGuards(ApiKeyGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  /** Bakiye sorgusu — `?playerId=XYZ` query param */
  @Get('balance')
  async balance(@Req() req: any, @Query('playerId') playerId: string) {
    if (!playerId) throw new BadRequestException('playerId query param gerekli.');
    return this.wallet.getBalance(req.operator, playerId);
  }

  @Post('debit')
  @HttpCode(HttpStatus.OK)
  async debit(@Req() req: any, @Body() dto: DebitDto) {
    return this.wallet.debit(req.operator, dto.playerId, dto.amount, dto.idempotencyKey, dto.gameRef);
  }

  @Post('credit')
  @HttpCode(HttpStatus.OK)
  async credit(@Req() req: any, @Body() dto: CreditDto) {
    return this.wallet.credit(req.operator, dto.playerId, dto.amount, dto.idempotencyKey, dto.gameRef);
  }

  @Post('rollback')
  @HttpCode(HttpStatus.OK)
  async rollback(@Req() req: any, @Body() dto: RollbackDto) {
    return this.wallet.rollback(req.operator, dto.playerId, dto.originalIdempotencyKey, dto.idempotencyKey);
  }
}
