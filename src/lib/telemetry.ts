/**
 * Error tracking (Sentry).
 *
 * The SDK is loaded lazily and only when a DSN is configured, so:
 *  - the default build ships no telemetry and makes no network calls, and
 *  - the Sentry chunk stays out of the initial bundle.
 *
 * Configure with VITE_SENTRY_DSN in the build environment (see .env.example).
 */
let capture: ((error: unknown, context?: Record<string, unknown>) => void) | null = null;

export function initTelemetry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (typeof dsn !== 'string' || !dsn.trim()) return;

  void import('@sentry/react')
    .then((Sentry) => {
      Sentry.init({
        dsn,
        environment: import.meta.env.MODE,
        // Errors only by default; sampling stays off until tracing is wanted.
        tracesSampleRate: 0,
      });
      capture = (error, context) => {
        Sentry.captureException(error, context ? { extra: context } : undefined);
      };
    })
    .catch(() => {
      // Telemetry must never break the app.
    });
}

/** Report an error to the active sink (Sentry when configured). Safe to call any time. */
export function captureException(error: unknown, context?: Record<string, unknown>): void {
  try {
    capture?.(error, context);
  } catch {
    // Never let reporting throw into the code path that is already failing.
  }
}
