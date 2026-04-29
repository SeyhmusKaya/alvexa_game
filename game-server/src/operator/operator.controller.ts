import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { JwtAuthGuard, Roles } from '../auth/jwt-auth.guard';
import { OperatorService } from './operator.service';
import { CreateOperatorDto } from './dto/create-operator.dto';
import { CreateLaunchTokenDto } from './dto/launch-token.dto';

/**
 * Admin-only operator management API.
 * - Operator CRUD + API key uretimi
 * - Launch token uretimi (operator'un kullanicisini bizim client'a baslatmak icin)
 *
 * Seamless Wallet API (/wallet/*) ayri bir controller'da, operator apiKey ile korunur.
 */
@Controller('operators')
@UseGuards(JwtAuthGuard)
@Roles('admin')
export class OperatorController {
  constructor(private readonly operator: OperatorService) {}

  @Get()
  async list() {
    const operators = await this.operator.listAll();
    return { count: operators.length, operators };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return this.operator.findById(id);
  }

  /**
   * Yeni operator olustur — response'da `apiKey` plain olarak doner.
   * Bu deger bir daha asla gosterilmez; operator kendi tarafinda saklamali.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateOperatorDto) {
    const { operator, apiKey } = await this.operator.create(dto);
    return {
      operator,
      apiKey, // PLAIN — sadece bu response'da gosterilir
      warning: "API key'i guvenli bir yerde saklayin. Tekrar gosterilmeyecek.",
    };
  }

  /**
   * Launch token uret — operator belirli bir player icin URL gonderir.
   * Client bu token'i consume endpoint'ine query param olarak getirir.
   */
  @Post('launch-tokens')
  @HttpCode(HttpStatus.CREATED)
  async createLaunchToken(@Body() dto: CreateLaunchTokenDto) {
    const tokenEntity = await this.operator.createLaunchToken({
      operatorId: dto.operatorId,
      operatorPlayerId: dto.operatorPlayerId,
      initialBalance: dto.initialBalance,
      currency: dto.currency,
    });
    return {
      token: tokenEntity.token,
      expiresAt: tokenEntity.expiresAt,
      // Operator bu URL'e player'i redirect eder
      launchUrl: `/launch?token=${tokenEntity.token}`,
    };
  }
}
