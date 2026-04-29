import * as Sentry from '@sentry/browser';

/**
 * Sentry client-side instrumentation — opsiyonel (DSN yoksa no-op).
 *
 * Kullanim:
 * ```env
 * VITE_SENTRY_DSN=https://xxx@o.ingest.sentry.io/yyy
 * VITE_SENTRY_ENV=production
 * ```
 * main.ts'te en ustte `import './instrument'` yapilir.
 */

const DSN = (import.meta as any).env?.VITE_SENTRY_DSN as string | undefined;
const ENV = (import.meta as any).env?.VITE_SENTRY_ENV || (import.meta as any).env?.MODE || 'development';
const RELEASE = (import.meta as any).env?.VITE_APP_VERSION || 'dev';

if (DSN) {
  Sentry.init({
    dsn: DSN,
    environment: ENV,
    release: `okey-client@${RELEASE}`,
    // Prod'da %10 sample, dev'de %100
    tracesSampleRate: ENV === 'production' ? 0.1 : 1.0,
    // PII scrubbing — user input (chat, credentials) Sentry'ye gitmesin
    beforeSend(event) {
      if (event.request?.data && typeof event.request.data === 'object') {
        const data = event.request.data as Record<string, unknown>;
        for (const k of Object.keys(data)) {
          if (/password|token|secret|auth/i.test(k)) {
            data[k] = '[FILTERED]';
          }
        }
      }
      return event;
    },
    // WebSocket ve Phaser noisy warning'leri filtrele
    ignoreErrors: [
      'ResizeObserver loop',
      'Non-Error promise rejection captured',
      'AbortError',
      'NetworkError when attempting to fetch resource',
    ],
  });
  console.info(`[Sentry] initialized (env=${ENV}, release=okey-client@${RELEASE})`);
} else {
  console.info('[Sentry] DSN yok, no-op mode');
}

/** Manuel hata rapor — kritik path'lerde kullan */
export function captureException(err: unknown, context?: Record<string, unknown>) {
  if (DSN) {
    Sentry.captureException(err, { extra: context });
  }
  if (err instanceof Error) {
    console.error('[captured]', err.message, context || '');
  }
}

/** Kullanici context'i set — login sonrasi cagrilir */
export function setSentryUser(user: { id: number | string; username?: string } | null) {
  if (!DSN) return;
  if (user) {
    Sentry.setUser({ id: String(user.id), username: user.username });
  } else {
    Sentry.setUser(null);
  }
}
