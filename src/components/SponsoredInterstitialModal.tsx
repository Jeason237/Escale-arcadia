import { ExternalLink, X } from 'lucide-react';
import { AD_BUTTON_META, recordAdClick, type AdButtonType, type PromotedAd } from '../ads/adStore';

interface SponsoredCardProps {
  imageDataUrl: string;
  description: string;
  buttonType: AdButtonType;
  targetUrl: string;
  adId?: string;
  score: number;
  night: number;
  lossTitle?: string;
  statLine?: string;
  onDismiss: () => void;
  previewOnly?: boolean;
}

export function SponsoredCard({
  imageDataUrl,
  description,
  buttonType,
  targetUrl,
  adId,
  score,
  night,
  lossTitle,
  statLine,
  onDismiss,
  previewOnly = false,
}: SponsoredCardProps) {
  const buttonMeta = AD_BUTTON_META[buttonType];
  const resolvedLossTitle =
    lossTitle ?? (previewOnly ? 'Aperçu de votre publicité' : 'Vous avez perdu');
  const resolvedStatLine =
    statLine ?? (previewOnly ? 'Affichée entre deux parties sur Escale Arcadia' : `Nuit ${night} · Score ${score.toLocaleString('fr-FR')}`);

  const handleClick = () => {
    if (!previewOnly && adId) {
      recordAdClick(adId);
    }
  };

  return (
    <div className="relative w-full max-w-[420px] sm:max-w-[440px] max-h-[calc(100dvh-1.5rem)] overflow-hidden rounded-2xl border border-white/15 bg-[#091628] text-[#F4F1EA] shadow-2xl shadow-black/70 px-3.5 py-3 sm:px-4 sm:py-3.5 flex flex-col gap-2.5">
      {/* Compact top bar: loss/preview title + Sponsorisé label (+ close button in preview) */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 shrink-0">
        <div className="min-w-0">
          <div className={`text-xs font-bold leading-tight truncate ${previewOnly ? 'text-[#7DD3FC]' : 'text-[#FB7185]'}`}>
            {resolvedLossTitle}
          </div>
          <div className="mt-0.5 text-[11px] font-mono-tabular text-[#CBD6DE] leading-tight truncate">
            {resolvedStatLine}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center rounded-full border border-[#38BDF8]/45 bg-[#38BDF8]/18 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#7DD3FC]">
            Sponsorisé
          </span>
          {previewOnly && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer l’aperçu"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DC2626] text-white shadow-md hover:bg-[#EF4444] active:scale-95 transition-all"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Large Hero 1:1 Image + concise description */}
      <div className="flex flex-col items-center min-h-0">
        <div className="aspect-square w-[min(84vw,46dvh,360px)] overflow-hidden rounded-xl border border-white/12 bg-[#050C18] flex items-center justify-center shrink-0">
          {imageDataUrl ? (
            <img
              src={imageDataUrl}
              alt={description || 'Aperçu publicité'}
              loading="eager"
              decoding="sync"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-xs text-[#64748B] px-3 text-center">
              Image carrée (1:1)
            </span>
          )}
        </div>
        <p className="mt-2 w-full text-xs sm:text-[13px] leading-snug text-[#E2E8F0] text-center break-words line-clamp-3">
          {description || 'Votre description (150 caractères max) apparaîtra ici.'}
        </p>
      </div>

      {/* Bottom 1-row action bar: Dismiss + Contact CTA side-by-side so everything fits without scroll */}
      <div className="grid grid-cols-[1fr_1.15fr] gap-2 shrink-0">
        <button
          type="button"
          onClick={previewOnly ? undefined : onDismiss}
          className={`inline-flex items-center justify-center min-h-[42px] px-2.5 py-1.5 rounded-xl border border-white/14 bg-white/8 text-[11px] sm:text-xs font-medium leading-tight text-center text-[#CBD6DE] transition-colors ${
            previewOnly ? 'cursor-default' : 'hover:bg-white/16'
          }`}
        >
          Je ne suis pas intéressé
        </button>

        {previewOnly ? (
          <div className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 py-1.5 rounded-xl bg-[#F2B84B] text-[#081522] text-[11px] sm:text-xs font-bold leading-tight text-center">
            <span className="line-clamp-2">{buttonMeta.ctaText}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </div>
        ) : (
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 py-1.5 rounded-xl bg-[#F2B84B] text-[#081522] text-[11px] sm:text-xs font-bold leading-tight text-center hover:bg-[#F7C766] transition-colors"
          >
            <span className="line-clamp-2">{buttonMeta.ctaText}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}

interface SponsoredInterstitialModalProps {
  ad: PromotedAd;
  score: number;
  night: number;
  lossTitle?: string;
  statLine?: string;
  onDismiss: () => void;
}

export function SponsoredInterstitialModal({
  ad,
  score,
  night,
  lossTitle,
  statLine,
  onDismiss,
}: SponsoredInterstitialModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-[#050B16]/92 backdrop-blur-md overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Partie terminée — Contenu sponsorisé"
    >
      <SponsoredCard
        imageDataUrl={ad.imageDataUrl}
        description={ad.description}
        buttonType={ad.buttonType}
        targetUrl={ad.targetUrl}
        adId={ad.id}
        score={score}
        night={night}
        lossTitle={lossTitle}
        statLine={statLine}
        onDismiss={onDismiss}
      />
    </div>
  );
}
