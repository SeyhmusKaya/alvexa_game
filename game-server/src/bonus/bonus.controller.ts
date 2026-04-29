import { Controller, Get, Post, UseGuards, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BonusService } from './bonus.service';

@Controller('bonus')
@UseGuards(JwtAuthGuard)
export class BonusController {
  constructor(private readonly bonus: BonusService) {}

  @Get('daily')
  async getStatus(@Req() req: any) {
    return this.bonus.getDailyStatus(req.user.sub);
  }

  @Post('daily/claim')
  @HttpCode(HttpStatus.OK)
  async claim(@Req() req: any) {
    return this.bonus.claimDaily(req.user.sub);
  }
}
