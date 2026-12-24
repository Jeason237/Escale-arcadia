import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#34D399]/14 text-xs font-semibold text-[#34D399] whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Installée</span>
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Installer</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/86 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            onClick={() => setShowGuide(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-[#0C1F31] border border-white/15 p-5 shadow-2xl shadow-black/65 text-[#F4F1EA]"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 id="pwa-install-title" className="font-editorial text-xl font-bold text-grad-sunset">
                  Installer Escale Arcadia
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="flex items-center justify-center w-9 h-9 rounded-lg text-[#B8C7D1] hover:text-[#F4F1EA] hover:bg-white/10 transition-colors"
                  aria-label="Fermer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              {isIOS ? (
                <ol className="mt-3 space-y-2 text-sm text-[#CBD6DE] leading-relaxed">
                  <li>
                    1. Touchez le bouton <strong className="text-[#FAF8F4]">Partager</strong> dans Safari.
                  </li>
                  <li>
                    2. Choisissez <strong className="text-[#FAF8F4]">Sur l’écran d’accueil</strong>.
                  </li>
                  <li>
                    3. Validez en haut à droite pour jouer en plein écran hors ligne.
                  </li>
                </ol>
              ) : (
                <ol className="mt-3 space-y-2 text-sm text-[#CBD6DE] leading-relaxed">
                  <li>
                    1. Ouvrez le site dans <strong className="text-[#FAF8F4]">Chrome, Edge ou Safari</strong> (hors aperçu intégré).
                  </li>
                  <li>
                    2. Cliquez sur l’icône <strong className="text-[#FAF8F4]">Installer</strong> dans la barre d’adresse ou le menu <strong className="text-[#FAF8F4]">⋮</strong>.
                  </li>
                  <li>
                    3. Sélectionnez <strong className="text-[#FAF8F4]">Ajouter à l’écran d’accueil</strong> pour lancer Escale Arcadia comme une app.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-semibold hover:bg-[#F7C766] transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
