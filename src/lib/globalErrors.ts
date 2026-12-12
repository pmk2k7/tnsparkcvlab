/**
 * Last-resort handlers. React boundaries catch render errors; these catch
 * everything else (async rejections, stray runtime faults) so a failure is
 * logged instead of leaving a silently dead tab.
 */
import { captureException } from './telemetry';
export function installGlobalErrorHandlers() {
  const seen = new Set<string>();

  window.addEventListener('error', (event) => {
    // Resource load failures (img/script) arrive here with no error object.
    if (event.error) report(event.error);
    else if (event.target !== window) {
      const el = event.target as HTMLElement;
      const key = `${el.tagName}:${(el as HTMLImageElement).src ?? ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      console.warn('[CV Lab] A resource failed to load:', el.tagName, (el as HTMLImageElement).src);
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    report(event.reason);
  });
}

function report(reason: unknown) {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  console.error('[CV Lab] Unhandled error:', error);
  captureException(error, { source: 'global-error-handler' });
}
