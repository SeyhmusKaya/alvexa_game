import { Body, Controller, Get, Post, HttpCode, HttpStatus, Req, UseGuards, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { BruteForceGuard } from './brute-force.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly bruteForce: BruteForceGuard,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Yeni hesap olustur + JWT + initial 1000 chip' })
  async register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(BruteForceGuard)
  @ApiOperation({ summary: 'Kimlik dogrulama + access/refresh token — brute-force korumali (5 fail / 10dk → 15dk block)' })
  async login(@Body() dto: LoginDto, @Req() req: any) {
    try {
      const result = await this.auth.login(dto);
      this.bruteForce.recordSuccess(req);
      return result;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        this.bruteForce.recordFail(req);
      }
      throw err;
    }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh token ile yeni access + refresh cifti' })
  async refresh(@Body() dto: RefreshDto) {
    return this.auth.refreshTokens(dto.refreshToken);
  }

  /**
   * Oturum acmis kullanicinin profilini doner — JWT gerekli.
   * Client uygulama acildiginda token dogrulamak + guncel chip bakiyesi almak icin kullanir.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Oturum sahibi kullanici bilgilerini doner' })
  async me(@Req() req: any) {
    return this.auth.getMeById(req.user.sub);
  }
}
