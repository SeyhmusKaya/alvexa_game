// Sentry MUST be imported first — auto-instrumentation hooks in other modules
import { Sentry } from './instrument';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './redis-io.adapter';
import { winstonLogger } from './logger';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  logger.log('Starting Alvexa game server…');

  const app = await NestFactory.create(AppModule, {
    // Winston-based logger — prod: JSON (log aggregator-friendly), dev: nestLike pretty
    logger: winstonLogger,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  // Socket.IO adapter — Redis varsa multi-instance, yoksa in-memory
  const ioAdapter = new RedisIoAdapter(app);
  await ioAdapter.connectToRedis();
  app.useWebSocketAdapter(ioAdapter);

  // CORS: localhost gelistirme portlari + prod icin CORS_ORIGIN env
  app.enableCors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      // Production: CORS_ORIGIN whitelist (comma separated)
      const prodOrigins = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (prodOrigins.includes(origin)) return cb(null, true);
      // Development: localhost 5173 / 3001-3005 / 8080 (Docker nginx)
      const devOk = /^http:\/\/localhost:(5173|3001|3002|3003|3004|3005|8080)$/.test(origin);
      cb(devOk ? null : new Error('CORS blocked'), devOk);
    },
    credentials: true,
  });

  // Swagger / OpenAPI docs — sadece non-prod veya ENABLE_SWAGGER=true
  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Alvexa Game Server API')
      .setDescription('B2B 101 Okey platform — Auth, Admin, Bonus, Operator, Wallet, Metrics')
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'JWT access token' },
        'JWT',
      )
      .addApiKey(
        { type: 'apiKey', in: 'header', name: 'X-Api-Key', description: 'Operator API key (Seamless Wallet)' },
        'ApiKey',
      )
      .addTag('auth', 'Register / login / refresh / me')
      .addTag('admin', 'Admin panel (JWT + admin role)')
      .addTag('bonus', 'Daily bonus')
      .addTag('operators', 'B2B operator management')
      .addTag('wallet', 'Seamless Wallet API')
      .addTag('launch', 'Launch token consume (public)')
      .addTag('metrics', 'Prometheus metrics')
      .addTag('health', 'Health + liveness probes')
      .build();
    const doc = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, doc, {
      swaggerOptions: { persistAuthorization: true },
    });
    logger.log('📘 Swagger docs: http://localhost:3000/docs');
  }

  // Graceful shutdown — SIGTERM/SIGINT: yeni baglanti kabul etmez, mevcut olanlara drain sansi verir
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  logger.log(`🎮 Server running on: http://localhost:${port}`);
  logger.log(`📋 Health: http://localhost:${port}/health`);
  logger.log(`🔐 Auth:   POST /auth/register | /login | /refresh`);
  logger.log(`🛡  Admin:  /admin/users | /admin/rooms | /admin/stats (requires admin role)`);

  // Process-level handlers — Node-level crash'leri log'la
  const shutdown = async (signal: string) => {
    logger.warn(`Received ${signal} — initiating graceful shutdown…`);
    try {
      await app.close();
      logger.log('App closed cleanly. Goodbye.');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown:', err);
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Promise Rejection:', reason);
    Sentry.captureException(reason);
  });
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception:', err);
    Sentry.captureException(err);
    // Production'da: ogrenilen hata sonrasi exit; dev'de ayakta tut
    if (process.env.NODE_ENV === 'production') {
      setTimeout(() => process.exit(1), 100);
    }
  });
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});
