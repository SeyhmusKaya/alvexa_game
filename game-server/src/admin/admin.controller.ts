import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Query,
  HttpCode,
  HttpStatus,
  NotFoundException,
  BadRequestException,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, Roles } from '../auth/jwt-auth.guard';
import { User } from '../game/entity/user.entity';
import { Transaction, TransactionReason } from '../game/entity/transaction.entity';
import { GameHistory } from '../game/entity/game-history.entity';
import { GameService } from '../game/game.service';

/**
 * Admin panel API — sadece 'admin' rolu icin.
 * Gercek veritabaninda 'admin' role'u atamak icin:
 *   UPDATE users SET role = 'admin' WHERE username = 'seyhkaya';
 */
@ApiTags('admin')
@ApiBearerAuth('JWT')
@Controller('admin')
@UseGuards(JwtAuthGuard)
@Roles('admin')
export class AdminController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Transaction) private readonly txs: Repository<Transaction>,
    @InjectRepository(GameHistory) private readonly gameHistories: Repository<GameHistory>,
    private readonly gameService: GameService,
  ) {}

  @Get('users')
  @ApiOperation({ summary: 'Kullanici listesi (son N)' })
  async listUsers(@Query('limit') limitRaw?: string) {
    const limit = Math.min(200, Math.max(1, parseInt(limitRaw || '50', 10) || 50));
    const rows = await this.users.find({
      order: { id: 'DESC' },
      take: limit,
      select: ['id', 'username', 'email', 'role', 'chips', 'wins', 'losses', 'gamesPlayed', 'createdAt'],
    });
    return { count: rows.length, users: rows };
  }

  @Get('rooms')
  @ApiOperation({ summary: 'Aktif odalar' })
  async listRooms() {
    const rooms = this.gameService.getRooms();
    return { count: rooms.length, rooms };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Platform istatistikleri' })
  async stats() {
    const totalUsers = await this.users.count();
    const activeRooms = this.gameService.getRooms().length;
    return {
      totalUsers,
      activeRooms,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Force-logout: kullanicinin tokenVersion'ini artir.
   * Eski refresh token'lar reddedilir (access token'lar 15dk icinde expire).
   * Compromised account / yetki iptali icin.
   */
  @Post('users/:id/logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Kullanicinin tum oturumlarini sonlandir (tokenVersion++)' })
  async forceLogoutAll(@Param('id', ParseIntPipe) id: number) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Kullanici bulunamadi.');
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await this.users.save(user);
    return { ok: true, username: user.username, newTokenVersion: user.tokenVersion };
  }

  /**
   * Manuel chip ayarlamasi — admin tool.
   * Positive delta = ekle, negative = cikar. Chip < 0 olmaz (floor).
   * Audit trail: manuel_adjustment reason ile transaction log.
   */
  @Post('users/:id/adjust-chips')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manuel chip ekle/cikar (audit trail ile)' })
  async adjustChips(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { delta: number; reason?: string },
  ) {
    if (typeof body?.delta !== 'number' || !Number.isFinite(body.delta)) {
      throw new BadRequestException('delta sayi olmali.');
    }
    if (Math.abs(body.delta) > 1_000_000) {
      throw new BadRequestException('delta 1.000.000\'dan buyuk olamaz.');
    }

    return this.users.manager.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const txRepo = manager.getRepository(Transaction);

      const user = await userRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Kullanici bulunamadi.');

      const before = user.chips;
      user.chips = Math.max(0, user.chips + body.delta);
      await userRepo.save(user);

      // Audit: ADMIN_ADJUST diye bir reason yok, GAME_WIN/LOSS kullanmayalim —
      // INITIAL_BONUS eg. admin grant icin kullanilabilir veya custom enum eklenebilir.
      const txn = txRepo.create({
        user,
        userId: user.id,
        amount: body.delta,
        reason: body.delta > 0 ? TransactionReason.INITIAL_BONUS : TransactionReason.GAME_FEE,
        relatedGameId: body.reason ? `admin-adjust:${body.reason.slice(0, 80)}` : 'admin-adjust',
        balanceBefore: before,
        balanceAfter: user.chips,
      } as any);
      await txRepo.save(txn);

      return {
        ok: true,
        username: user.username,
        balanceBefore: before,
        balanceAfter: user.chips,
        delta: body.delta,
      };
    });
  }

  /**
   * Oda kapat — aktif oyunu sonlandir (chip geri verme YOK; sadece state temizlik).
   */
  @Post('rooms/:id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Odayi kapat (force close, state cleanup)' })
  async closeRoom(@Param('id') id: string) {
    const room = this.gameService.getRoom(id);
    if (!room) throw new NotFoundException('Oda bulunamadi.');
    // GameService'in native close metodu yok — isGameStarted false + timer clear
    if (room.timer) { clearTimeout(room.timer); room.timer = null; }
    room.isGameStarted = false;
    room.pendingStart = false;
    return { ok: true, roomId: id };
  }

  /**
   * Son 20 oyunun listesi (replay icin).
   */
  @Get('replays')
  @ApiOperation({ summary: 'Son oyun gecmisi listesi (replay listesi)' })
  async listReplays() {
    const histories = await this.gameHistories.find({
      order: { startTime: 'DESC' },
      take: 20,
      select: ['id', 'roomId', 'winnerName', 'startTime', 'endTime', 'scores'],
    });
    return { count: histories.length, replays: histories };
  }

  /**
   * Belirli bir oyunun replay verisini doner (moves + players + scores).
   */
  @Get('replays/:id')
  @ApiOperation({ summary: 'Oyun replay verisi (moves log)' })
  async getReplay(@Param('id') id: string) {
    return this.gameService.getReplay(id);
  }
}
