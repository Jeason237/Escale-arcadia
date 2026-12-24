import { ClipboardList, Target } from 'lucide-react';

interface UpcomingTile {
  id: string;
  shortDesc: string;
  gradient: string;
  accentText: string;
}

const SURVEY_TILES: UpcomingTile[] = [
  {
    id: 'survey_soon_1',
    shortDesc: 'Répondez à des avis courts pour gagner des Cosmos.',
    gradient: 'from-[#0D2F42] via-[#091F30] to-[#06111F]',
    accentText: 'text-[#7DD3FC]',
  },
  {
    id: 'survey_soon_2',
    shortDesc: 'Sondages partenaires ajoutés régulièrement.',
    gradient: 'from-[#2A2113] via-[#17140E] to-[#090C16]',
    accentText: 'text-[#FFE082]',
  },
];

const MISSION_TILES: UpcomingTile[] = [
  {
    id: 'mission_soon_1',
    shortDesc: 'Petites tâches et actions rapides contre des Cosmos.',
    gradient: 'from-[#2B1829] via-[#19101E] to-[#090B15]',
    accentText: 'text-[#F9A8D4]',
  },
  {
    id: 'mission_soon_2',
    shortDesc: 'Nouvelles missions partenaires ajoutées régulièrement.',
    gradient: 'from-[#112A2B] via-[#0B1B22] to-[#070E18]',
    accentText: 'text-[#6EE7B7]',
  },
];

export function GamePollSection() {
  return (
    <>
      {/* Section 2: Sondages */}
      <section className="border-t border-white/10 pt-8 space-y-4">
        <div>
          <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#FAF8F4]">
            Sondages{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-ocean pr-1">
              rémunérés
            </span>
          </h2>
          <p className="mt-0.5 text-xs text-[#8EA5B7]">
            Répondez à des sondages pour gagner des Cosmos.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
          {SURVEY_TILES.map((item) => (
            <article
              key={item.id}
              className={`aspect-square overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br ${item.gradient} flex flex-col justify-between p-3.5`}
            >
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl bg-white/8 ${item.accentText}`}>
                <ClipboardList className="w-4 h-4" aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h3 className="font-editorial text-sm sm:text-base font-bold leading-snug text-[#FAF8F4]">
                  Bientôt disponible
                </h3>
                <p className="text-[11px] leading-snug text-[#B6C7D4] line-clamp-3">
                  {item.shortDesc}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Section 3: Missions */}
      <section className="border-t border-white/10 pt-8 space-y-4">
        <div>
          <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#FAF8F4]">
            Missions{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-aurora pr-1">
              à accomplir
            </span>
          </h2>
          <p className="mt-0.5 text-xs text-[#8EA5B7]">
            Réalisez des tâches et actions simples pour gagner des Cosmos.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
          {MISSION_TILES.map((item) => (
            <article
              key={item.id}
              className={`aspect-square overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br ${item.gradient} flex flex-col justify-between p-3.5`}
            >
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl bg-white/8 ${item.accentText}`}>
                <Target className="w-4 h-4" aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h3 className="font-editorial text-sm sm:text-base font-bold leading-snug text-[#FAF8F4]">
                  Bientôt disponible
                </h3>
                <p className="text-[11px] leading-snug text-[#B6C7D4] line-clamp-3">
                  {item.shortDesc}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
