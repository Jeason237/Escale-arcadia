import { Eye, Trash2, X } from 'lucide-react';
import {
  AD_BUTTON_META,
  getAdCtr,
  getAdDisplayName,
  getAdRemainingDays,
  getAdStatus,
  type PromotedAd,
} from '../ads/adStore';
import { CosmosCoin } from './CosmosCoin';

interface AdStatsPanelProps {
  ad: PromotedAd;
  onClose: () => void;
  onPreview: (ad: PromotedAd) => void;
  onRequestDelete: (id: string) => void;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

function adStatusMeta(status: 'active' | 'completed' | 'expired'): { label: string; className: string } {
  switch (status) {
    case 'completed':
      return { label: 'Atteint', className: 'text-[#34D399]' };
    case 'expired':
      return { label: 'Expirée', className: 'text-[#FB7185]' };
    default:
      return { label: 'Active', className: 'text-[#7DD3FC]' };
  }
}

export function AdStatsPanel({
  ad,
  onClose,
  onPreview,
  onRequestDelete,
}: AdStatsPanelProps) {
  const status = getAdStatus(ad);
  const statusMeta = adStatusMeta(status);
  const goal = ad.targetViews ?? ad.estimatedViews ?? 0;
  const pct = goal > 0 ? Math.min(100, Math.round((ad.views / goal) * 100)) : 0;
  const ctr = getAdCtr(ad);
  const remaining = getAdRemainingDays(ad);

  return (
    <div className="relative rounded-2xl border border-white/14 bg-[#091326] text-[#F4F1EA] shadow-2xl shadow-black/65 p-5 space-y-5">
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer les statistiques"
        className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-[#E11D48] text-white shadow-md hover:bg-[#F43F5E] transition-colors"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>

      <div className="pr-10">
        <span className={`text-xs font-semibold ${statusMeta.className}`}>
          {statusMeta.label}
        </span>
      </div>

      <div className="flex items-start gap-3.5">
        <img
          src={ad.imageDataUrl}
          alt=""
          className="h-16 w-16 shrink-0 rounded-xl object-cover border border-white/12"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#FAF8F4] leading-snug truncate">
            {getAdDisplayName(ad)}
          </p>
          <p className="mt-1 text-xs text-[#8EA5B7] truncate">
            {AD_BUTTON_META[ad.buttonType].label} · {ad.rawTarget || ad.targetUrl}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-white/10 py-4">
        <div>
          <p className="text-[11px] text-[#8EA5B7]">Vues</p>
          <p className="mt-0.5 font-mono-tabular text-xl font-bold text-[#FAF8F4]">
            {formatNum(ad.views)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-[#8EA5B7]">Clics</p>
          <p className="mt-0.5 font-mono-tabular text-xl font-bold text-[#7DD3FC]">
            {formatNum(ad.clicks)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-[#8EA5B7]">CTR</p>
          <p className="mt-0.5 font-mono-tabular text-xl font-bold text-[#34D399]">
            {ctr}%
          </p>
        </div>
        <div>
          <p className="text-[11px] text-[#8EA5B7]">Budget</p>
          <p className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular text-xl font-bold text-[#F2B84B]">
            <CosmosCoin size={16} />
            <span>{ad.budgetCosmos === 0 ? 'Gratuit' : ad.budgetCosmos}</span>
          </p>
        </div>
      </div>

      {goal > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9BB0BE]">
              {ad.targetViews ? 'Objectif de vues' : 'Estimation de vues'}
            </span>
            <span className="font-mono-tabular font-semibold text-[#F2B84B]">
              {formatNum(ad.views)} / {formatNum(goal)} ({pct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#F2B84B] transition-transform duration-500 origin-left"
              style={{ width: '100%', transform: `scaleX(${Math.max(0.02, pct / 100)})` }}
            />
          </div>
          {typeof ad.refundedCosmos === 'number' && ad.refundedCosmos > 0 && (
            <p className="text-xs font-semibold text-[#34D399] font-mono-tabular">
              Objectif non atteint · Remboursé : +{formatNum(ad.refundedCosmos)} Cosmos
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <p className="text-[#8EA5B7]">Formule</p>
          <p className="mt-0.5 font-semibold text-[#FAF8F4]">
            {ad.viewsPerDay
              ? `${formatNum(ad.viewsPerDay)} vues / jour`
              : ad.pricingMode === 'views'
                ? 'Objectif vues'
                : `${ad.cosmosPerDay ?? ad.budgetCosmos} Cosmos / jour`}
          </p>
        </div>
        <div>
          <p className="text-[#8EA5B7]">Temps restant</p>
          <p className="mt-0.5 font-mono-tabular font-semibold text-[#FAF8F4]">
            {remaining === null
              ? 'Sans limite'
              : remaining === 0
                ? 'Terminée'
                : `${remaining} ${remaining > 1 ? 'jours' : 'jour'}`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => onPreview(ad)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-white/10 text-sm font-semibold text-[#FAF8F4] hover:bg-white/16 transition-colors"
        >
          <Eye className="w-4 h-4" aria-hidden="true" />
          <span>Aperçu</span>
        </button>
        <button
          type="button"
          onClick={() => onRequestDelete(ad.id)}
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#FB7185]/16 border border-[#FB7185]/35 text-sm font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/26 transition-colors"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          <span>Supprimer</span>
        </button>
      </div>
    </div>
  );
}
