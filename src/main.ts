import './styles.css';
import { store } from './core/storage';
import { home, onboarding } from './ui/screens';

if (store.data.onboarded) home(); else onboarding();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
