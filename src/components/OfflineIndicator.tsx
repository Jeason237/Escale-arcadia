import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="pointer-events-none fixed left-3 bottom-[84px] sm:bottom-5 z-40 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0D2032]/92 border border-[#F2B84B]/35 text-[11px] font-medium text-[#F4EAD2] shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
      <span>Hors ligne · Jeu disponible</span>
    </div>
  );
}
