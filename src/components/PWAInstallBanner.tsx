import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallGuideModal } from './PWAInstallButton';

const DISMISS_STORAGE_KEY = 'escale_pwa_banner_dismissed_at_v1';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function saveDismissedNow(): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

interface PWAInstallBannerProps {
  visible?: boolean;
}

export function PWAInstallBanner({ visible = true }: PWAInstallBannerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isDismissedRecently() : false,
  );
  const [showGuide, setShowGuide] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible || !ready || isInstalled || dismissed) return null;
  if (!isInstallable && !isIOS) return null;

  const handleDismiss = () => {
    saveDismissedNow();
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setDismissed(true);
        return;
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      <aside
        aria-label="Installer l’application"
        className="fixed inset-x-3 sm:inset-x-auto sm:right-5 sm:w-[340px] bottom-[calc(4.6rem+max(0.75rem,env(safe-area-inset-bottom)))] z-40 rounded-2xl border border-[#F2B84B]/35 bg-[#091526]/95 backdrop-blur-md p-3.5 shadow-2xl shadow-black/60 text-[#F4F1EA]"
      >
        <div className="flex items-start gap-3">
          <img
            src="/pwa-192x192.png"
            alt=""
            className="h-11 w-11 shrink-0 rounded-xl border border-white/12 object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-tight text-[#FAF8F4]">
              Installer Escale Arcadia
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-[#9BB0BE]">
              Accès rapide et plein écran, même hors ligne.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Plus tard"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9BB0BE] hover:bg-white/10 hover:text-[#FAF8F4] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleDismiss}
            className="flex-1 min-h-[38px] px-3 rounded-xl border border-white/12 bg-white/[0.06] text-xs font-semibold text-[#CBD6DE] hover:bg-white/12 hover:text-[#FAF8F4] transition-colors"
          >
            Plus tard
          </button>
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Installer</span>
          </button>
        </div>
      </aside>

      <PWAInstallGuideModal
        open={showGuide}
        isIOS={isIOS}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
}
