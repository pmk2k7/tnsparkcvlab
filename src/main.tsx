import { createRoot } from 'react-dom/client';
import App from './App';
import './lib/blocks';
import { installGlobalErrorHandlers } from './lib/globalErrors';
import { initTelemetry } from './lib/telemetry';
import './styles/app.css';
import './styles/pair.css';
import './styles/error-boundary.css';

initTelemetry();
installGlobalErrorHandlers();

const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing');

createRoot(root).render(<App />);

// Offline support (PWA). Production only: the dev server serves fresh modules
// on every reload, so caching them would only cause stale-code confusion.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('[CV Lab] Offline support unavailable:', error);
    });
  });
}
