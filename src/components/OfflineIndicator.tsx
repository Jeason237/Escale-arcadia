import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function useOnlineStatus(): boolean {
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

  return isOnline;
}

interface OfflineIndicatorProps {
  variant?: 'bar' | 'floating';
}

export function OfflineIndicator({ variant = 'floating' }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  if (variant === 'bar') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full border-b border-[#F2B84B]/25 bg-[#1C1608]/95 px-3 py-1 text-center text-[11px] font-semibold text-[#F4EAD2]"
      >
        <span className="inline-flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
          <span>Hors ligne · Jeu disponible</span>
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1C1608]/92 border border-[#F2B84B]/35 text-[11px] font-semibold text-[#F4EAD2] shadow-lg whitespace-nowrap"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
      <span>Hors ligne · Jeu disponible</span>
    </div>
  );
}
