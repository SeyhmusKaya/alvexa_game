import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('me')
  getMe() {
    return this.appService.getMe();
  }

  /**
   * Liveness + readiness probe — DB + Redis ping dahil.
   * status='ok' / 'degraded' (redis down ama DB up) → 200
   * status='down' (DB fail) → 503 (load balancer'dan cekilmeli)
   */
  @Get('health')
  @SkipThrottle()
  async getHealth(@Res() res: Response) {
    const report = await this.appService.getHealth();
    const code = report.status === 'down' ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.OK;
    res.status(code).json(report);
  }

  /** Basit liveness probe — sadece process ayakta mi (k8s liveness icin hizli) */
  @Get('healthz')
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  healthz() {
    return { status: 'alive', uptimeSec: Math.floor(process.uptime()) };
  }
}
