import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Megaphone, Trophy } from 'lucide-react';
import imgHero from '../assets/images/escale_afro_hero_gaming.webp';
import { CosmosCoin } from './CosmosCoin';

interface AccueilViewProps {
  cosmosBalance: number;
  isAdmin?: boolean;
  adsCount: number;
  onGoToGames: () => void;
  onGoToRanking: () => void;
  onGoToAccount: () => void;
  onOpenCreateAd: () => void;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

export function AccueilView({
  cosmosBalance,
  isAdmin = false,
  adsCount,
  onGoToGames,
  onGoToRanking,
  onGoToAccount,
  onOpenCreateAd,
}: AccueilViewProps) {
  const [heroFailed, setHeroFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;

    const nodes = Array.from(container.querySelectorAll<HTMLElement>('.escale-reveal'));
    if (nodes.length === 0) return;

    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -12px 0px' },
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={rootRef} className="space-y-6 sm:space-y-8">
      {/* 1. HERO CARD (with image) */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0A1626] shadow-lg shadow-black/25">
        <div className="relative min-h-[380px] sm:min-h-[440px] w-full flex items-end sm:items-center">
          {!heroFailed ? (
            <img
              src={imgHero}
              alt="Jeunes joueurs africains souriants manettes en main"
              decoding="async"
              fetchPriority="high"
              onError={() => setHeroFailed(true)}
              className="animate-ken-burns absolute inset-0 h-full w-full object-cover object-[70%_24%]"
            />
          ) : (
            <div aria-hidden="true" className="absolute inset-0 bg-[#0C1D31]" />
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060D1A]/94 via-[#060D1A]/52 to-[#060D1A]/18 sm:bg-gradient-to-r sm:from-[#060D1A]/92 sm:via-[#060D1A]/60 sm:to-[#060D1A]/10"
          />

          <div className="relative z-10 w-full px-6 py-8 sm:px-10 sm:py-12 max-w-xl">
            <h1 className="animate-fade-up font-editorial text-[clamp(2rem,4.5vw,3.3rem)] font-bold leading-[1.1] text-[#FAF8F4]">
              Des jeux{' '}
              <span className="font-script font-bold text-[1.16em] leading-none text-grad-sunset pr-1 inline-block">
                libres
              </span>
              , une arcade moderne.
            </h1>

            <p
              className="animate-fade-up mt-3.5 text-sm sm:text-[15px] leading-relaxed text-[#DDE6EE] max-w-[42ch]"
              style={{ animationDelay: '70ms' }}
            >
              Des univers 2D fluides et captivants à lancer en un instant directement depuis votre écran.
            </p>

            <div className="animate-fade-up mt-6" style={{ animationDelay: '130ms' }}>
              <button
                type="button"
                onClick={onGoToGames}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-bold hover:bg-[#F7C766] active:scale-[0.99] transition-all whitespace-nowrap"
              >
                <span>Explorer les jeux</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. MONDES 2D CARD (no image) */}
      <section className="escale-reveal rounded-2xl border border-white/10 bg-[#0A1626]/90 p-6 sm:p-8 shadow-lg shadow-black/25 space-y-4">
        <h2 className="font-editorial text-2xl sm:text-[1.9rem] font-bold leading-tight text-[#FAF8F4]">
          Plusieurs mondes{' '}
          <span className="font-script font-bold text-[1.14em] text-grad-ocean pr-1">
            2D
          </span>
        </h2>
        <p className="text-sm leading-relaxed text-[#B6C7D4] max-w-[60ch]">
          Survie, surf, réflexes et nouveaux jeux votés par la communauté : chaque titre possède
          son propre univers et son propre classement.
        </p>
        <div className="pt-1">
          <button
            type="button"
            onClick={onGoToGames}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-white/10 border border-white/14 text-[#FAF8F4] text-sm font-semibold hover:bg-white/16 active:scale-[0.99] transition-all whitespace-nowrap"
          >
            <span>Découvrir les jeux</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* 3. DÉFIS & CLASSEMENTS CARD (no image) */}
      <section className="escale-reveal rounded-2xl border border-white/10 bg-[#0A1626]/90 p-6 sm:p-8 shadow-lg shadow-black/25 space-y-4">
        <h2 className="font-editorial text-2xl sm:text-[1.9rem] font-bold leading-tight text-[#FAF8F4]">
          Défis &amp;{' '}
          <span className="font-script font-bold text-[1.14em] text-grad-sunset pr-1">
            classements
          </span>
        </h2>
        <p className="text-sm leading-relaxed text-[#B6C7D4] max-w-[60ch]">
          Gagnez de l’XP au fil de vos parties pour grimper dans le classement général et visez de nouveaux records sur chaque jeu.
        </p>
        <div className="pt-1">
          <button
            type="button"
            onClick={onGoToRanking}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#F2B84B] text-[#0A1826] text-sm font-bold hover:bg-[#F7C766] active:scale-[0.99] transition-all whitespace-nowrap"
          >
            <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Voir le classement</span>
          </button>
        </div>
      </section>

      {/* 4. PUBLICITÉ & COSMOS CARD (no image) */}
      <section className="escale-reveal rounded-2xl border border-white/10 bg-[#0A1626]/90 p-6 sm:p-8 shadow-lg shadow-black/25 space-y-4">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FDE68A]">
          <CosmosCoin size={16} />
          <span>Publicité &amp; Cosmos</span>
        </div>
        <h2 className="font-editorial text-2xl sm:text-[1.9rem] font-bold leading-tight text-[#FAF8F4]">
          Sponsorisez vos propres publicités grâce aux{' '}
          <span className="font-script font-bold text-[1.14em] text-grad-aurora pr-1">
            Cosmos gagnés.
          </span>
        </h2>
        <p className="text-sm leading-relaxed text-[#B6C7D4] max-w-[60ch]">
          Vos parties vous rapportent des Cosmos. Utilisez-les pour mettre en avant votre WhatsApp,
          site web, boutique ou réseau social auprès de la communauté, avec le suivi de vos vues et
          clics.
        </p>

        <div className="pt-1 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onOpenCreateAd}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#38BDF8] text-[#041524] text-sm font-bold hover:bg-[#7DD3FC] active:scale-[0.99] transition-all whitespace-nowrap"
          >
            <Megaphone className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Créer une publicité</span>
          </button>

          <button
            type="button"
            onClick={onGoToAccount}
            className="text-xs font-mono-tabular text-[#9BB0BE] hover:text-[#FAF8F4] transition-colors whitespace-nowrap"
          >
            {isAdmin ? '∞' : formatNum(cosmosBalance)} Cosmos · {adsCount} {adsCount > 1 ? 'annonces' : 'annonce'}
          </button>
        </div>
      </section>

      {/* 5. MINIMAL FOOTER */}
      <footer className="border-t border-white/8 pt-6 pb-2 flex items-center justify-between gap-4 text-xs text-[#7E95A8]">
        <span className="font-script text-lg font-bold text-grad-sunset leading-none">
          Escale Arcadia
        </span>
        <span>Plateforme multi-jeux 2D</span>
      </footer>
    </div>
  );
}
