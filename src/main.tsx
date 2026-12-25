import './index.css';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {AuthProvider} from './contexts/AuthContext.tsx';
import './hooks/usePWAInstall';
import './lib/imagePreload';

if (import.meta.env.PROD) {
  registerSW({
    immediate: false,
    onNeedRefresh() {
      // Never force-reload mid-game; updates apply naturally on the next visit.
    },
  });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      void registration.unregister();
    }
  }).catch(() => {
    // Ignore errors in restricted iframe environments
  });
}

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <App />
  </AuthProvider>,
);
