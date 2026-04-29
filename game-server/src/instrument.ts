/**
 * Sentry instrumentation — main.ts'den ONCE import edilmeli (ESM hoisting).
 * DSN yoksa Sentry init edilmez (no-op). Production'da `SENTRY_DSN` env ile etkinlesir.
 */
import * as Sentry from '@sentry/node';
import { nodeProfilingIntegration } from '@sentry/profiling-node';

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE || undefined,
    // Performance monitoring
    tracesSampleRate: parseFloat(process.env.SENTRY_TRACES_RATE || '0.1'),
    profilesSampleRate: parseFloat(process.env.SENTRY_PROFILES_RATE || '0.0'),
    integrations: [nodeProfilingIntegration()],

    // Kisisel verileri maskele
    beforeSend(event) {
      // Socket handshake'de JWT varsa temizle
      if (event.request?.headers?.authorization) {
        event.request.headers.authorization = '[REDACTED]';
      }
      if (event.request?.data && typeof event.request.data === 'object') {
        const data = event.request.data as Record<string, any>;
        for (const key of ['password', 'passwordHash', 'apiKey', 'accessToken', 'refreshToken']) {
          if (key in data) data[key] = '[REDACTED]';
        }
      }
      return event;
    },
  });
  // eslint-disable-next-line no-console
  console.log(`[Sentry] Enabled (env=${process.env.NODE_ENV}, tracesRate=${process.env.SENTRY_TRACES_RATE || '0.1'})`);
} else {
  // eslint-disable-next-line no-console
  console.log('[Sentry] SENTRY_DSN not set — error monitoring disabled.');
}

export { Sentry };
