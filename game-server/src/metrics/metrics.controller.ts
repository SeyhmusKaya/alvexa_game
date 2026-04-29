import { Controller, Get, Res, Headers, UnauthorizedException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { MetricsService } from './metrics.service';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  /**
   * Prometheus scrape endpoint — text/plain format.
   * Throttle'dan muaf — Prometheus yogun scrape edebilir.
   *
   * Production: internal network'te aç, public expose etme
   * (traefik/nginx allowlist veya ayri internal port).
   *
   * METRICS_API_KEY env set ise Authorization: Bearer <key> zorunlu.
   */
  @Get()
  @SkipThrottle()
  async get(@Res() res: Response, @Headers('authorization') auth?: string) {
    const apiKey = process.env.METRICS_API_KEY;
    if (apiKey) {
      const provided = auth?.replace('Bearer ', '').trim();
      if (provided !== apiKey) {
        throw new UnauthorizedException('Invalid metrics key');
      }
    }
    res.set('Content-Type', this.metrics.contentType);
    const body = await this.metrics.getMetrics();
    res.send(body);
  }
}
