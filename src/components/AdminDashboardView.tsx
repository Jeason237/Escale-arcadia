import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Eye,
  Flag,
  Infinity as InfinityIcon,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import {
  AD_BUTTON_META,
  deletePromotedAd,
  getAdCtr,
  getAdDisplayName,
  getAdStatus,
  setSharedCloudAdsPool,
  type PromotedAd,
} from '../ads/adStore';
import { getPlayerLevelInfo, loadXpState } from '../game/xpStore';
import {
  adminDeleteAd,
  adminDeleteChatMessage,
  adminDeleteReport,
  adminSaveSupportWhatsApp,
  adminSetAdStatus,
  adminUpdateReportStatus,
  fetchActiveCloudAds,
  fetchAdminDashboardData,
  type AdminAdRow,
  type AdminDashboardData,
  type AdminReportRow,
} from '../lib/supabaseService';
import {
  deleteLocalReport,
  isValidWhatsAppPhone,
  loadLocalReports,
  loadLocalSupportWhatsApp,
  REPORT_CATEGORY_LABELS,
  sanitizePhoneDigits,
  saveLocalSupportWhatsApp,
  updateLocalReportStatus,
  type LocalReport,
} from '../lib/supportStore';
import { useAuth } from '../contexts/AuthContext';
import { CosmosCoin } from './CosmosCoin';

type AdminSectionTab = 'apercu' | 'pubs' | 'signalements' | 'joueurs' | 'chat';

interface AdminDashboardViewProps {
  ads: PromotedAd[];
  onAdsUpdated: (ads: PromotedAd[]) => void;
  onOpenCreateAd: () => void;
  totalGamesPlayedLocal: number;
}

function formatNum(value: number): string {
  return value.toLocaleString('fr-FR');
}

function formatShortDate(isoOrMs: string | number): string {
  try {
    return new Date(isoOrMs).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return '—';
  }
}

export function AdminDashboardView({
  ads,
  onAdsUpdated,
  onOpenCreateAd,
  totalGamesPlayedLocal,
}: AdminDashboardViewProps) {
  const { configured, user } = useAuth();
  const [section, setSection] = useState<AdminSectionTab>('apercu');
  const [cloudData, setCloudData] = useState<AdminDashboardData | null>(null);
  const [localReports, setLocalReports] = useState<LocalReport[]>(() => loadLocalReports());
  const [waDraft, setWaDraft] = useState<string>(() => loadLocalSupportWhatsApp());
  const [waStatusMsg, setWaStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [waSaving, setWaSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLocalReports(loadLocalReports());
    if (!configured || !user) return;
    setLoading(true);
    setErrorMsg(null);
    const { data, error } = await fetchAdminDashboardData();
    if (error) {
      setErrorMsg(error);
    } else if (data) {
      setCloudData(data);
      if (typeof data.support_whatsapp === 'string') {
        setWaDraft(data.support_whatsapp);
        saveLocalSupportWhatsApp(data.support_whatsapp);
      }
    }
    setLoading(false);
  }, [configured, user]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const xp = loadXpState();
  const localViews = ads.reduce((acc, a) => acc + a.views, 0);
  const localClicks = ads.reduce((acc, a) => acc + a.clicks, 0);
  const localActiveAds = ads.filter((a) => getAdStatus(a) === 'active').length;

  const totalUsers = cloudData?.total_users ?? 1;
  const activeWeekUsers = cloudData?.active_week_users ?? (xp.gamesPlayedThisWeek > 0 ? 1 : 0);
  const totalRuns = cloudData?.total_runs ?? Math.max(totalGamesPlayedLocal, xp.gamesPlayedTotal);
  const totalAds = cloudData?.total_ads ?? ads.length;
  const activeAds = cloudData?.active_ads ?? localActiveAds;
  const totalViews = cloudData?.total_ad_views ?? localViews;
  const totalClicks = cloudData?.total_ad_clicks ?? localClicks;
  const avgCtr = totalViews > 0 ? Math.round((totalClicks / totalViews) * 1000) / 10 : 0;
  const totalChatMessages = cloudData?.total_chat_messages ?? 0;

  // Weekly prize pool: 2,100 × 2 games + 3,000 general = 7,200 Cosmos
  const weeklyPrizePool = 7200;

  const handleToggleCloudAd = async (ad: AdminAdRow) => {
    setBusyId(ad.id);
    const nextStatus = ad.status === 'active' ? 'expired' : 'active';
    const ok = await adminSetAdStatus(ad.id, nextStatus);
    if (ok) {
      await loadDashboard();
      void fetchActiveCloudAds().then(setSharedCloudAdsPool);
    }
    setBusyId(null);
  };

  const handleDeleteCloudAd = async (adId: string) => {
    setBusyId(adId);
    const ok = await adminDeleteAd(adId);
    if (ok) {
      await loadDashboard();
      void fetchActiveCloudAds().then(setSharedCloudAdsPool);
    }
    setBusyId(null);
  };

  const handleDeleteLocalAd = (adId: string) => {
    const next = deletePromotedAd(adId);
    onAdsUpdated(next);
  };

  const handleDeleteChatMessage = async (msgId: string) => {
    setBusyId(msgId);
    const ok = await adminDeleteChatMessage(msgId);
    if (ok) {
      await loadDashboard();
    }
    setBusyId(null);
  };

  const handleSaveWhatsApp = async () => {
    setWaStatusMsg(null);
    const digits = sanitizePhoneDigits(waDraft);
    if (digits && !isValidWhatsAppPhone(digits)) {
      setWaStatusMsg({ ok: false, text: 'Numéro invalide (ex : 33612345678).' });
      return;
    }
    setWaSaving(true);
    if (configured && user) {
      const res = await adminSaveSupportWhatsApp(digits);
      setWaSaving(false);
      if (!res.ok) {
        setWaStatusMsg({ ok: false, text: res.error ?? 'Échec de la sauvegarde.' });
        return;
      }
      const saved = res.value ?? digits;
      setWaDraft(saved);
      saveLocalSupportWhatsApp(saved);
      setWaStatusMsg({
        ok: true,
        text: saved ? 'Numéro WhatsApp mis à jour.' : 'Bouton WhatsApp désactivé.',
      });
      return;
    }
    saveLocalSupportWhatsApp(digits);
    setWaDraft(digits);
    setWaSaving(false);
    setWaStatusMsg({
      ok: true,
      text: digits ? 'Numéro WhatsApp enregistré.' : 'Bouton WhatsApp désactivé.',
    });
  };

  const handleToggleReportStatus = async (report: AdminReportRow | LocalReport) => {
    const nextStatus: 'open' | 'resolved' = report.status === 'open' ? 'resolved' : 'open';
    if (cloudData?.recent_reports) {
      setBusyId(report.id);
      const ok = await adminUpdateReportStatus(report.id, nextStatus);
      if (ok) await loadDashboard();
      setBusyId(null);
    } else {
      setLocalReports(updateLocalReportStatus(report.id, nextStatus));
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (cloudData?.recent_reports) {
      setBusyId(reportId);
      const ok = await adminDeleteReport(reportId);
      if (ok) await loadDashboard();
      setBusyId(null);
    } else {
      setLocalReports(deleteLocalReport(reportId));
    }
  };

  const effectiveReports = cloudData?.recent_reports ?? localReports;
  const openReportsCount =
    cloudData?.open_reports_count ??
    effectiveReports.filter((r) => r.status === 'open').length;

  const subTabs: Array<{ id: AdminSectionTab; label: string; badge?: number; icon: typeof Activity }> = [
    { id: 'apercu', label: 'Aperçu', icon: Activity },
    { id: 'pubs', label: 'Pubs', icon: Megaphone },
    { id: 'signalements', label: 'Alertes', badge: openReportsCount, icon: Flag },
    { id: 'joueurs', label: 'Joueurs', icon: Users },
    { id: 'chat', label: 'Chat', icon: MessageCircle },
  ];

  return (
    <div className="space-y-5">
      {/* Admin Hero Header */}
      <section className="rounded-2xl border border-[#F2B84B]/35 bg-gradient-to-br from-[#F2B84B]/14 via-[#081224]/92 to-[#38BDF8]/10 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFE082]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Espace Admin</span>
            </div>
            <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#FAF8F4]">
              Tableau de bord{' '}
              <span className="font-script font-bold text-[1.14em] text-grad-sunset pr-0.5">
                Escale Arcadia
              </span>
            </h2>
            <p className="text-xs text-[#CBD6DE] leading-relaxed">
              Accès propriétaire · Cosmos infinis · Publicités illimitées et aucune pub affichée en jeu.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#F2B84B]/40 bg-[#050C18]/85 px-3 py-2 text-sm font-bold text-[#F2B84B]">
              <CosmosCoin size={16} />
              <InfinityIcon className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
            </div>

            {configured && user && (
              <button
                type="button"
                onClick={() => void loadDashboard()}
                disabled={loading}
                aria-label="Actualiser le tableau de bord"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/14 bg-white/[0.06] text-[#FAF8F4] hover:bg-white/14 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Status Pills — flat inline indicators */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/10 pt-3.5 text-xs text-[#DDE6EE]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
            <span>Zéro pub affichée</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
            <span>Campagnes gratuites illimitées</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
            <span>Niveau 8 non requis</span>
          </span>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-4 py-3 text-xs text-[#FDA4AF]">
          Impossible de charger les données globales ({errorMsg}). Les statistiques locales restent affichées.
        </div>
      )}

      {/* Sub-navigation */}
      <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/10 bg-[#081224]/85 p-1">
        {subTabs.map(({ id, label, badge, icon: Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`relative inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-h-[40px] rounded-lg px-1 sm:px-2 text-[10px] sm:text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#F2B84B] text-[#0A1826]'
                  : 'text-[#9BB0BE] hover:text-[#FAF8F4] hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">{label}</span>
              {typeof badge === 'number' && badge > 0 && (
                <span
                  className={`absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full font-mono-tabular text-[9px] font-bold flex items-center justify-center ${
                    active ? 'bg-[#0A1826]/20 text-[#0A1826]' : 'bg-[#FB923C] text-[#0A1826]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* SECTION 1: APERÇU */}
      {section === 'apercu' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <Users className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
                <span>Joueurs inscrits</span>
              </div>
              <p className="font-mono-tabular text-2xl font-bold text-[#FAF8F4]">
                {formatNum(totalUsers)}
              </p>
              <p className="text-[11px] text-[#8EA5B7]">
                {formatNum(activeWeekUsers)} actif{activeWeekUsers > 1 ? 's' : ''} cette semaine
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <Activity className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                <span>Parties jouées</span>
              </div>
              <p className="font-mono-tabular text-2xl font-bold text-[#FAF8F4]">
                {formatNum(totalRuns)}
              </p>
              <p className="text-[11px] text-[#8EA5B7]">Le Phare, Marée Vive &amp; Blocs Cosmos</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <Megaphone className="w-3.5 h-3.5 text-[#F2B84B]" aria-hidden="true" />
                <span>Publicités</span>
              </div>
              <p className="font-mono-tabular text-2xl font-bold text-[#FAF8F4]">
                {formatNum(activeAds)}
                <span className="text-sm font-medium text-[#8EA5B7]"> / {formatNum(totalAds)}</span>
              </p>
              <p className="text-[11px] text-[#8EA5B7]">actives sur le total</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <Eye className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
                <span>Vues &amp; Clics</span>
              </div>
              <p className="font-mono-tabular text-2xl font-bold text-[#7DD3FC]">
                {formatNum(totalViews)}
              </p>
              <p className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                {formatNum(totalClicks)} clics · {avgCtr}% CTR
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <Trophy className="w-3.5 h-3.5 text-[#F2B84B]" aria-hidden="true" />
                <span>Cagnotte hebdo</span>
              </div>
              <p className="inline-flex items-center gap-1.5 font-mono-tabular text-2xl font-bold text-[#F2B84B]">
                <CosmosCoin size={18} />
                <span>{formatNum(weeklyPrizePool)}</span>
              </p>
              <p className="text-[11px] text-[#8EA5B7]">3 000 gén. · 2 100 / jeu</p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <BarChart3 className="w-3.5 h-3.5 text-[#C084FC]" aria-hidden="true" />
                <span>Cosmos joueurs</span>
              </div>
              <p className="inline-flex items-center gap-1.5 font-mono-tabular text-2xl font-bold text-[#FAF8F4]">
                <CosmosCoin size={18} />
                <span>{formatNum(cloudData?.total_cosmos ?? 0)}</span>
              </p>
              <p className="text-[11px] text-[#8EA5B7]">
                {formatNum(totalChatMessages)} messages chat
              </p>
            </div>
          </div>

          {/* Editable Support WhatsApp Number */}
          <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[#FAF8F4]">Numéro WhatsApp du support</h3>
                <p className="text-[11px] text-[#8EA5B7]">
                  Affiché sur le bouton Contact dans Réglages (format international, ex : +33612345678).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="tel"
                value={waDraft}
                onChange={(e) => {
                  setWaDraft(e.target.value);
                  setWaStatusMsg(null);
                }}
                placeholder="+33 6 12 34 56 78"
                className="flex-1 min-w-[180px] min-h-[40px] rounded-xl border border-white/14 bg-[#050C18] px-3 text-sm font-mono-tabular text-[#FAF8F4] placeholder:text-[#64748B] focus:border-[#34D399] focus:outline-none"
              />
              <button
                type="button"
                disabled={waSaving}
                onClick={() => void handleSaveWhatsApp()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#25D366] text-[#052E16] text-xs font-bold hover:brightness-105 disabled:opacity-50 transition-all whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{waSaving ? 'Enregistrement…' : 'Enregistrer'}</span>
              </button>
            </div>
            {waStatusMsg && (
              <p className={`text-xs font-medium ${waStatusMsg.ok ? 'text-[#34D399]' : 'text-[#FB7185]'}`}>
                {waStatusMsg.text}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#081224]/75 px-5 py-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#FAF8F4]">Lancer une annonce prioritaire</p>
              <p className="text-xs text-[#8EA5B7]">
                Publication immédiate gratuite, sans limite de campagnes actives ni de niveau.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCreateAd}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors whitespace-nowrap"
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Nouvelle pub libre</span>
            </button>
          </div>
        </div>
      )}

      {/* SECTION: SIGNALEMENTS */}
      {section === 'signalements' && (
        <section className="rounded-2xl border border-white/10 bg-[#081224]/80 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <h3 className="text-sm font-semibold text-[#FAF8F4]">
              Signalements ({effectiveReports.length})
            </h3>
            <span className="font-mono-tabular text-[11px] text-[#FB923C]">
              {openReportsCount} ouvert{openReportsCount > 1 ? 's' : ''}
            </span>
          </div>
          {effectiveReports.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
              Aucun signalement reçu pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-[440px] overflow-y-auto no-scrollbar">
              {effectiveReports.map((rep) => {
                const isOpen = rep.status === 'open';
                return (
                  <div key={rep.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`font-bold ${isOpen ? 'text-[#FB923C]' : 'text-[#34D399]'}`}>
                            {isOpen ? 'Ouvert' : 'Traité'}
                          </span>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="font-semibold text-[#7DD3FC]">
                            {REPORT_CATEGORY_LABELS[rep.category] ?? rep.category}
                          </span>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="text-[#8EA5B7] font-mono-tabular text-[11px]">
                            {rep.reporter_name} ({rep.reporter_code}) · {formatShortDate(rep.created_at)}
                          </span>
                        </div>
                        <p className="text-[#E2E8F0] leading-relaxed break-words">{rep.message}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleToggleReportStatus(rep)}
                          aria-label={isOpen ? 'Marquer comme traité' : 'Rouvrir'}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${
                            isOpen
                              ? 'bg-[#34D399]/16 text-[#34D399] hover:bg-[#34D399]/26'
                              : 'bg-white/[0.06] text-[#CBD6DE] hover:bg-white/14'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleDeleteReport(rep.id)}
                          aria-label="Supprimer ce signalement"
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-[#9BB0BE] hover:bg-[#FB7185]/20 hover:text-[#FB7185] disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: GESTION PUBLICITÉS */}
      {section === 'pubs' && (
        <section className="rounded-2xl border border-white/10 bg-[#081224]/80 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10">
            <h3 className="text-sm font-semibold text-[#FAF8F4]">
              Toutes les campagnes ({cloudData ? cloudData.ads.length : ads.length})
            </h3>
            <button
              type="button"
              onClick={onOpenCreateAd}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
            >
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Créer</span>
            </button>
          </div>

          {cloudData ? (
            cloudData.ads.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
                Aucune campagne enregistrée sur Supabase pour le moment.
              </p>
            ) : (
              <div className="divide-y divide-white/8 max-h-[420px] overflow-y-auto no-scrollbar">
                {cloudData.ads.map((ad) => {
                  const ctr = ad.views > 0 ? Math.round((ad.clicks / ad.views) * 1000) / 10 : 0;
                  const active = ad.status === 'active';
                  return (
                    <div key={ad.id} className="flex items-center gap-3 px-4 py-3.5">
                      <img
                        src={ad.image_url}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-xl object-cover border border-white/10"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className={active ? 'text-[#34D399] font-semibold' : 'text-[#FB7185] font-semibold'}>
                            {active ? 'Active' : ad.status === 'completed' ? 'Atteinte' : 'Arrêtée'}
                          </span>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="text-[#8EA5B7] truncate">{ad.owner_name}</span>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-[#FAF8F4] truncate">
                          {ad.title}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-[#9BB0BE] truncate">
                          {formatNum(ad.views)} vues · {formatNum(ad.clicks)} clics ({ctr}%) ·{' '}
                          {AD_BUTTON_META[ad.button_type]?.label ?? ad.button_type}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === ad.id}
                          onClick={() => void handleToggleCloudAd(ad)}
                          aria-label={active ? 'Mettre en pause' : 'Réactiver'}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-[#CBD6DE] hover:bg-white/14 hover:text-[#FAF8F4] disabled:opacity-50"
                        >
                          {active ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ad.id}
                          onClick={() => void handleDeleteCloudAd(ad.id)}
                          aria-label="Supprimer cette publicité"
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-[#9BB0BE] hover:bg-[#FB7185]/20 hover:text-[#FB7185] disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : ads.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
              Aucune publicité locale pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-[420px] overflow-y-auto no-scrollbar">
              {ads.map((ad) => {
                const status = getAdStatus(ad);
                const ctr = getAdCtr(ad);
                return (
                  <div key={ad.id} className="flex items-center gap-3 px-4 py-3.5">
                    <img
                      src={ad.imageDataUrl}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded-xl object-cover border border-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-[#FAF8F4] truncate">
                        {getAdDisplayName(ad)}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#9BB0BE] truncate">
                        <span className={status === 'active' ? 'text-[#34D399]' : 'text-[#FB7185]'}>
                          {status === 'active' ? 'Active' : status === 'completed' ? 'Atteinte' : 'Expirée'}
                        </span>
                        {' · '}
                        {formatNum(ad.views)} vues · {formatNum(ad.clicks)} clics ({ctr}%)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteLocalAd(ad.id)}
                      aria-label="Supprimer cette publicité"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[#9BB0BE] hover:bg-[#FB7185]/20 hover:text-[#FB7185]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: JOUEURS */}
      {section === 'joueurs' && (
        <section className="rounded-2xl border border-white/10 bg-[#081224]/80 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <h3 className="text-sm font-semibold text-[#FAF8F4]">
              Joueurs récents ({cloudData?.recent_players.length ?? 0})
            </h3>
            <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
              Total : {formatNum(totalUsers)}
            </span>
          </div>
          {!cloudData || cloudData.recent_players.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
              La liste complète des joueurs apparaîtra ici dès que Supabase sera connecté.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-[420px] overflow-y-auto no-scrollbar">
              {cloudData.recent_players.map((p) => {
                const lvl = getPlayerLevelInfo(p.total_xp).level;
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#FAF8F4] truncate">
                        {p.display_name}{' '}
                        {p.is_admin && (
                          <span className="ml-1 text-[10px] font-bold text-[#F2B84B]">ADMIN</span>
                        )}
                      </p>
                      <p className="mt-0.5 font-mono-tabular text-[11px] text-[#8EA5B7]">
                        {p.user_code} · Niv. {lvl} · Inscrit le {formatShortDate(p.created_at)}
                      </p>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <p className="inline-flex items-center gap-1 font-bold text-[#F2B84B]">
                        <CosmosCoin size={12} />
                        <span>{p.is_admin ? '∞' : formatNum(p.cosmos_balance)}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#7DD3FC]">
                        {formatNum(p.weekly_xp)} XP sem.
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 4: MODÉRATION CHAT */}
      {section === 'chat' && (
        <section className="rounded-2xl border border-white/10 bg-[#081224]/80 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <h3 className="text-sm font-semibold text-[#FAF8F4]">
              Modération du chat
            </h3>
            <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
              {formatNum(totalChatMessages)} messages
            </span>
          </div>
          {!cloudData || cloudData.recent_messages.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
              Les derniers messages du chat apparaîtront ici pour modération dès la connexion à Supabase.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-[420px] overflow-y-auto no-scrollbar">
              {cloudData.recent_messages.map((msg) => (
                <div key={msg.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#FAF8F4]">
                      {msg.author_name}{' '}
                      <span className="font-mono-tabular text-[10px] font-normal text-[#8EA5B7]">
                        {msg.author_code} · {formatShortDate(msg.created_at)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[#CBD6DE] break-words">{msg.text}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === msg.id}
                    onClick={() => void handleDeleteChatMessage(msg.id)}
                    aria-label="Supprimer ce message"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[#9BB0BE] hover:bg-[#FB7185]/20 hover:text-[#FB7185] disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
