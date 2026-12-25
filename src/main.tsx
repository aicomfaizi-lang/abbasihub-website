import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker in both preview/dev and production so the full UI works offline
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      // App shell is cached and ready for offline launch
    },
    onRegisterError(err) {
      console.warn('ABBASIHUB service worker registration note:', err);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
