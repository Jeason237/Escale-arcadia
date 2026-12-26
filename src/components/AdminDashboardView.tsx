import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Eye,
  Flag,
  Gamepad2,
  Infinity as InfinityIcon,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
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
import { getProfileAvatarById } from '../game/profileAvatars';
import { getPlayerLevelInfo, loadXpState } from '../game/xpStore';
import {
  adminAdjustPlayerCosmos,
  adminAdjustPlayerXp,
  adminDeleteAd,
  adminDeleteChatMessage,
  adminDeletePlayerMessages,
  adminDeleteReport,
  adminSaveSupportWhatsApp,
  adminSetAdStatus,
  adminSetPlayerChatBan,
  adminUpdatePlayerName,
  adminUpdateReportStatus,
  fetchActiveCloudAds,
  fetchAdminDashboardData,
  type AdminAdRow,
  type AdminDashboardData,
  type AdminPlayerRow,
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
import { getCosmeticSkinById } from '../skins/skinStore';
import { useAuth } from '../contexts/AuthContext';
import { CosmosCoin } from './CosmosCoin';
import { PlayerProfileModal, type NetworkPlayerSeed } from './PlayerProfileModal';

type AdminSectionTab = 'apercu' | 'pubs' | 'signalements' | 'joueurs' | 'chat';
type PlayerSortMode = 'recent' | 'cosmos' | 'xp' | 'banned';

interface AdminDashboardViewProps {
  ads: PromotedAd[];
  onAdsUpdated: (ads: PromotedAd[]) => void;
  onOpenCreateAd: () => void;
  totalGamesPlayedLocal: number;
}

const GAME_LABELS: Record<string, string> = {
  phare: 'Le Phare',
  surf: 'Marée Vive',
  blocks: 'Blocs Cosmos',
  cosmos2048: '2048 Cosmos',
  snake: 'Snake Nebula',
  brick: 'Casse-Briques',
  flappy: 'Vol Stellaire',
  jump: 'Jump Cosmos',
};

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
  const { configured, user, refreshProfile } = useAuth();
  const [section, setSection] = useState<AdminSectionTab>('apercu');
  const [cloudData, setCloudData] = useState<AdminDashboardData | null>(null);
  const [localReports, setLocalReports] = useState<LocalReport[]>(() => loadLocalReports());
  const [waDraft, setWaDraft] = useState<string>(() => loadLocalSupportWhatsApp());
  const [waStatusMsg, setWaStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [waSaving, setWaSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Player controls & search
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerSort, setPlayerSort] = useState<PlayerSortMode>('recent');
  const [inspectPlayer, setInspectPlayer] = useState<NetworkPlayerSeed | null>(null);
  const [managedPlayerId, setManagedPlayerId] = useState<string | null>(null);
  const [cosmosInput, setCosmosInput] = useState('');
  const [totalXpInput, setTotalXpInput] = useState('');
  const [weeklyXpInput, setWeeklyXpInput] = useState('');
  const [renameInput, setRenameInput] = useState('');
  const [controlBusy, setControlBusy] = useState(false);
  const [controlFeedback, setControlFeedback] = useState<{ ok: boolean; text: string } | null>(null);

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

  const managedPlayer: AdminPlayerRow | null = useMemo(() => {
    if (!managedPlayerId || !cloudData?.recent_players) return null;
    return cloudData.recent_players.find((p) => p.id === managedPlayerId) ?? null;
  }, [managedPlayerId, cloudData]);

  const openManagePlayer = (player: AdminPlayerRow) => {
    setManagedPlayerId(player.id);
    setCosmosInput(String(player.cosmos_balance));
    setTotalXpInput(String(player.total_xp));
    setWeeklyXpInput(String(player.weekly_xp));
    setRenameInput(player.display_name);
    setControlFeedback(null);
  };

  useEffect(() => {
    if (!managedPlayerId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setManagedPlayerId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [managedPlayerId]);

  const xp = loadXpState();
  const localViews = ads.reduce((acc, a) => acc + a.views, 0);
  const localClicks = ads.reduce((acc, a) => acc + a.clicks, 0);
  const localActiveAds = ads.filter((a) => getAdStatus(a) === 'active').length;
  const localBudget = ads.reduce((acc, a) => acc + (a.budgetCosmos || 0), 0);

  const totalUsers = cloudData?.total_users ?? 1;
  const activeWeekUsers = cloudData?.active_week_users ?? (xp.gamesPlayedThisWeek > 0 ? 1 : 0);
  const totalRuns = cloudData?.total_runs ?? Math.max(totalGamesPlayedLocal, xp.gamesPlayedTotal);
  const todayRuns = cloudData?.today_runs ?? 0;
  const totalAds = cloudData?.total_ads ?? ads.length;
  const activeAds = cloudData?.active_ads ?? localActiveAds;
  const totalAdBudget = cloudData?.total_ad_budget_cosmos ?? localBudget;
  const totalViews = cloudData?.total_ad_views ?? localViews;
  const totalClicks = cloudData?.total_ad_clicks ?? localClicks;
  const avgCtr = totalViews > 0 ? Math.round((totalClicks / totalViews) * 1000) / 10 : 0;
  const totalChatMessages = cloudData?.total_chat_messages ?? 0;
  const totalSkinsUnlocked = cloudData?.total_skins_unlocked ?? 0;
  const totalReferrals = cloudData?.total_referrals ?? 0;
  const bannedChatUsers = cloudData?.banned_chat_users ?? 0;
  const totalCosmos = cloudData?.total_cosmos ?? 0;
  const totalXpDistributed = cloudData?.total_xp ?? xp.totalXp;
  const avgCosmosPerPlayer =
    totalUsers > 0 ? Math.round(totalCosmos / Math.max(1, totalUsers)) : 0;

  // Weekly prize pool: 4,200 × 8 games + 6,000 general = 39,600 Cosmos
  const weeklyPrizePool = 39600;

  const gameBreakdown = cloudData?.game_breakdown ?? [];
  const maxGameRuns = Math.max(1, ...gameBreakdown.map((g) => g.runs));

  const filteredPlayers = useMemo(() => {
    const list = cloudData?.recent_players ?? [];
    const q = playerQuery.trim().toLowerCase();
    const matched = q
      ? list.filter(
          (p) =>
            p.display_name.toLowerCase().includes(q) ||
            p.user_code.toLowerCase().includes(q),
        )
      : list;

    const sorted = [...matched];
    if (playerSort === 'cosmos') {
      sorted.sort((a, b) => b.cosmos_balance - a.cosmos_balance);
    } else if (playerSort === 'xp') {
      sorted.sort((a, b) => b.total_xp - a.total_xp);
    } else if (playerSort === 'banned') {
      sorted.sort((a, b) => Number(Boolean(b.is_chat_banned)) - Number(Boolean(a.is_chat_banned)));
    }
    return sorted;
  }, [cloudData?.recent_players, playerQuery, playerSort]);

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

  const handlePlayerCosmosDelta = async (delta: number) => {
    if (!managedPlayer || controlBusy) return;
    setControlBusy(true);
    setControlFeedback(null);
    const res = await adminAdjustPlayerCosmos({ userId: managedPlayer.id, delta });
    setControlBusy(false);
    if (!res.ok) {
      setControlFeedback({ ok: false, text: res.error ?? 'Échec de la mise à jour.' });
      return;
    }
    setCosmosInput(String(res.balance ?? 0));
    setControlFeedback({
      ok: true,
      text: `Solde mis à jour : ${formatNum(res.balance ?? 0)} Cosmos.`,
    });
    await loadDashboard();
    if (managedPlayer.id === user?.id) void refreshProfile();
  };

  const handleSetExactCosmos = async () => {
    if (!managedPlayer || controlBusy) return;
    const parsed = parseInt(cosmosInput, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setControlFeedback({ ok: false, text: 'Montant Cosmos invalide.' });
      return;
    }
    setControlBusy(true);
    setControlFeedback(null);
    const res = await adminAdjustPlayerCosmos({ userId: managedPlayer.id, setExact: parsed });
    setControlBusy(false);
    if (!res.ok) {
      setControlFeedback({ ok: false, text: res.error ?? 'Échec de la mise à jour.' });
      return;
    }
    setCosmosInput(String(res.balance ?? parsed));
    setControlFeedback({
      ok: true,
      text: `Solde défini à ${formatNum(res.balance ?? parsed)} Cosmos.`,
    });
    await loadDashboard();
    if (managedPlayer.id === user?.id) void refreshProfile();
  };

  const handleSavePlayerXp = async (overrideWeekly?: number) => {
    if (!managedPlayer || controlBusy) return;
    const totalXp = parseInt(totalXpInput, 10);
    const weeklyXp =
      typeof overrideWeekly === 'number' ? overrideWeekly : parseInt(weeklyXpInput, 10);
    if (!Number.isFinite(totalXp) || totalXp < 0 || !Number.isFinite(weeklyXp) || weeklyXp < 0) {
      setControlFeedback({ ok: false, text: 'Valeurs XP invalides.' });
      return;
    }
    setControlBusy(true);
    setControlFeedback(null);
    const res = await adminAdjustPlayerXp({
      userId: managedPlayer.id,
      totalXp,
      weeklyXp,
    });
    setControlBusy(false);
    if (!res.ok) {
      setControlFeedback({ ok: false, text: res.error ?? 'Échec de la mise à jour XP.' });
      return;
    }
    if (typeof res.total_xp === 'number') setTotalXpInput(String(res.total_xp));
    if (typeof res.weekly_xp === 'number') setWeeklyXpInput(String(res.weekly_xp));
    setControlFeedback({ ok: true, text: 'XP du joueur mis à jour.' });
    await loadDashboard();
    if (managedPlayer.id === user?.id) void refreshProfile();
  };

  const handleRenamePlayer = async () => {
    if (!managedPlayer || controlBusy) return;
    const clean = renameInput.trim();
    if (clean.length < 2) {
      setControlFeedback({ ok: false, text: 'Le pseudo doit contenir au moins 2 caractères.' });
      return;
    }
    setControlBusy(true);
    setControlFeedback(null);
    const res = await adminUpdatePlayerName(managedPlayer.id, clean);
    setControlBusy(false);
    if (!res.ok) {
      setControlFeedback({ ok: false, text: res.error ?? 'Impossible de renommer ce joueur.' });
      return;
    }
    setRenameInput(res.displayName ?? clean);
    setControlFeedback({ ok: true, text: `Pseudo changé en « ${res.displayName ?? clean} ».` });
    await loadDashboard();
    if (managedPlayer.id === user?.id) void refreshProfile();
  };

  const handleToggleChatBan = async (player: AdminPlayerRow) => {
    if (controlBusy || player.is_admin) return;
    setControlBusy(true);
    setControlFeedback(null);
    const nextBanned = !Boolean(player.is_chat_banned);
    const res = await adminSetPlayerChatBan(player.id, nextBanned);
    setControlBusy(false);
    if (!res.ok) {
      setControlFeedback({ ok: false, text: res.error ?? 'Impossible de modifier le bannissement.' });
      return;
    }
    setControlFeedback({
      ok: true,
      text: res.banned
        ? `${player.display_name} est suspendu du chat.`
        : `${player.display_name} peut de nouveau écrire dans le chat.`,
    });
    await loadDashboard();
  };

  const handleDeletePlayerChatMessages = async (player: AdminPlayerRow) => {
    if (controlBusy) return;
    setControlBusy(true);
    setControlFeedback(null);
    const res = await adminDeletePlayerMessages(player.id);
    setControlBusy(false);
    if (!res.ok) {
      setControlFeedback({ ok: false, text: res.error ?? 'Échec de suppression des messages.' });
      return;
    }
    setControlFeedback({
      ok: true,
      text: `${res.deleted ?? 0} message(s) supprimé(s) du chat.`,
    });
    await loadDashboard();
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
              Accès propriétaire · Cosmos infinis · Contrôle complet des joueurs, publicités et modération.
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

        {/* Status indicators */}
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
            <span>Contrôle joueurs &amp; chat actif</span>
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

      {/* SECTION 1: APERÇU & MÉTRIQUES */}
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
              <p className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                {formatNum(activeWeekUsers)} actifs sem. · {formatNum(bannedChatUsers)} banni{bannedChatUsers > 1 ? 's' : ''}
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
              <p className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                +{formatNum(todayRuns)} aujourd’hui (UTC)
              </p>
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
              <p className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                {formatNum(totalAdBudget)} Cosmos engagés
              </p>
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
                <BarChart3 className="w-3.5 h-3.5 text-[#F2B84B]" aria-hidden="true" />
                <span>Cosmos circulation</span>
              </div>
              <p className="inline-flex items-center gap-1.5 font-mono-tabular text-2xl font-bold text-[#F2B84B]">
                <CosmosCoin size={18} />
                <span>{formatNum(totalCosmos)}</span>
              </p>
              <p className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                Moy. {formatNum(avgCosmosPerPlayer)} / joueur · Cagnotte {formatNum(weeklyPrizePool)}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8EA5B7]">
                <Sparkles className="w-3.5 h-3.5 text-[#C084FC]" aria-hidden="true" />
                <span>Skins &amp; Réseau</span>
              </div>
              <p className="font-mono-tabular text-2xl font-bold text-[#FAF8F4]">
                {formatNum(totalSkinsUnlocked)}
                <span className="text-sm font-medium text-[#8EA5B7]"> skins</span>
              </p>
              <p className="text-[11px] font-mono-tabular text-[#8EA5B7]">
                {formatNum(totalReferrals)} parrainages · {formatNum(totalChatMessages)} msgs ·{' '}
                {formatNum(totalXpDistributed)} XP
              </p>
            </div>
          </div>

          {/* 8-Game Popularity Breakdown */}
          <div className="rounded-2xl border border-white/10 bg-[#081224]/80 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#FAF8F4]">Répartition par jeu</h3>
              </div>
              <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
                {formatNum(totalRuns)} parties
              </span>
            </div>

            {gameBreakdown.length === 0 ? (
              <p className="text-xs text-[#8EA5B7]">
                Aucune donnée cloud par jeu disponible pour le moment.
              </p>
            ) : (
              <div className="space-y-2.5">
                {gameBreakdown.map((item) => {
                  const pct = Math.max(4, Math.round((item.runs / maxGameRuns) * 100));
                  return (
                    <div key={item.game} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#E2E8F0]">
                          {GAME_LABELS[item.game] ?? item.game}
                        </span>
                        <span className="font-mono-tabular text-[#7DD3FC] font-semibold">
                          {formatNum(item.runs)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#F2B84B] origin-left"
                          style={{ width: '100%', transform: `scaleX(${pct / 100})` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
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
                          <button
                            type="button"
                            onClick={() =>
                              setInspectPlayer({
                                userCode: rep.reporter_code,
                                displayName: rep.reporter_name,
                                contextLabel: 'Auteur du signalement',
                              })
                            }
                            className="text-[#8EA5B7] hover:text-[#FAF8F4] hover:underline font-mono-tabular text-[11px]"
                          >
                            {rep.reporter_name} ({rep.reporter_code}) · {formatShortDate(rep.created_at)}
                          </button>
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
                          <button
                            type="button"
                            onClick={() =>
                              setInspectPlayer({
                                userId: ad.owner_id,
                                displayName: ad.owner_name,
                                contextLabel: `Annonceur · ${ad.title}`,
                              })
                            }
                            className="text-[#8EA5B7] hover:text-[#FAF8F4] hover:underline truncate"
                          >
                            {ad.owner_name}
                          </button>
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

      {/* SECTION 3: CONTRÔLE DES JOUEURS */}
      {section === 'joueurs' && (
        <section className="rounded-2xl border border-white/10 bg-[#081224]/80 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#FAF8F4]">
                Contrôle des joueurs ({filteredPlayers.length})
              </h3>
              <span className="font-mono-tabular text-[11px] text-[#8EA5B7]">
                Total : {formatNum(totalUsers)}
              </span>
            </div>

            {cloudData && cloudData.recent_players.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-[#7E95A8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    type="search"
                    value={playerQuery}
                    onChange={(e) => setPlayerQuery(e.target.value)}
                    placeholder="Rechercher pseudo ou code EA-…"
                    aria-label="Rechercher un joueur"
                    className="w-full min-h-[36px] rounded-xl border border-white/12 bg-[#050C18] pl-8 pr-3 text-xs text-[#FAF8F4] placeholder:text-[#64748B] focus:border-[#F2B84B]/60 focus:outline-none"
                  />
                </div>
                <select
                  value={playerSort}
                  onChange={(e) => setPlayerSort(e.target.value as PlayerSortMode)}
                  aria-label="Trier les joueurs"
                  className="min-h-[36px] rounded-xl border border-white/12 bg-[#050C18] px-2.5 text-xs text-[#CBD6DE] focus:border-[#F2B84B]/60 focus:outline-none"
                >
                  <option value="recent">Récents</option>
                  <option value="cosmos">Cosmos ↓</option>
                  <option value="xp">Niveau / XP ↓</option>
                  <option value="banned">Bannis chat</option>
                </select>
              </div>
            )}
          </div>

          {!cloudData || cloudData.recent_players.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
              La liste complète des joueurs apparaîtra ici dès que Supabase sera connecté.
            </p>
          ) : filteredPlayers.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[#8EA5B7]">
              Aucun joueur ne correspond à cette recherche.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-[460px] overflow-y-auto no-scrollbar">
              {filteredPlayers.map((p) => {
                const lvl = getPlayerLevelInfo(p.total_xp).level;
                const av = getProfileAvatarById(p.avatar_id);
                const skin = getCosmeticSkinById(p.selected_skin);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setInspectPlayer({
                          userId: p.id,
                          userCode: p.user_code,
                          displayName: p.display_name,
                          avatarId: p.avatar_id,
                          selectedSkinId: p.selected_skin,
                          totalXp: p.total_xp,
                          weeklyXp: p.weekly_xp,
                          createdAt: p.created_at,
                        })
                      }
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left group/row"
                    >
                      <img
                        src={av.src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className={`h-9 w-9 shrink-0 rounded-xl object-cover ${skin.avatarFrameClass}`}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#FAF8F4] truncate group-hover/row:text-[#7DD3FC]">
                          {p.display_name}{' '}
                          {p.is_admin && (
                            <span className="ml-1 text-[10px] font-bold text-[#F2B84B]">ADMIN</span>
                          )}
                          {p.is_chat_banned && (
                            <span className="ml-1 text-[10px] font-bold text-[#FB7185]">BANNI CHAT</span>
                          )}
                        </p>
                        <p className="mt-0.5 font-mono-tabular text-[11px] text-[#8EA5B7] truncate">
                          {p.user_code} · Niv. {lvl} · {formatShortDate(p.created_at)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right font-mono-tabular">
                        <p className="inline-flex items-center gap-1 font-bold text-[#F2B84B]">
                          <CosmosCoin size={12} />
                          <span>{p.is_admin ? '∞' : formatNum(p.cosmos_balance)}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7DD3FC]">
                          {formatNum(p.weekly_xp)} XP sem.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openManagePlayer(p)}
                        aria-label={`Gérer ${p.display_name}`}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-white/12 bg-white/[0.06] text-[11px] font-semibold text-[#FAF8F4] hover:border-[#F2B84B]/50 hover:bg-[#F2B84B]/14 hover:text-[#FFE082] transition-colors"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">Gérer</span>
                      </button>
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
                    <button
                      type="button"
                      onClick={() =>
                        setInspectPlayer({
                          userId: msg.user_id,
                          userCode: msg.author_code,
                          displayName: msg.author_name,
                          avatarId: msg.author_avatar ?? 'origin',
                        })
                      }
                      className="font-semibold text-[#FAF8F4] hover:text-[#7DD3FC] hover:underline text-left"
                    >
                      {msg.author_name}{' '}
                      <span className="font-mono-tabular text-[10px] font-normal text-[#8EA5B7]">
                        {msg.author_code} · {formatShortDate(msg.created_at)}
                      </span>
                    </button>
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

      {/* ADMIN PLAYER CONTROL MODAL */}
      {managedPlayer &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-manage-player-title"
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#030914]/82 backdrop-blur-sm"
            onClick={() => setManagedPlayerId(null)}
          >
            <div
              className="relative w-full max-w-[440px] max-h-[90dvh] overflow-y-auto no-scrollbar rounded-2xl border border-white/15 bg-[#0A182D] p-5 sm:p-6 shadow-2xl shadow-black/75 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setManagedPlayerId(null)}
                aria-label="Fermer le panneau joueur"
                className="absolute top-3.5 right-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#DC2626] text-white hover:bg-[#EF4444] transition-colors"
              >
                <X className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-3 pr-8">
                <img
                  src={getProfileAvatarById(managedPlayer.avatar_id).src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className={`h-12 w-12 rounded-xl object-cover shrink-0 ${getCosmeticSkinById(managedPlayer.selected_skin).avatarFrameClass}`}
                />
                <div className="min-w-0">
                  <h3
                    id="admin-manage-player-title"
                    className="font-editorial text-lg font-bold text-[#FAF8F4] truncate"
                  >
                    {managedPlayer.display_name}
                  </h3>
                  <p className="font-mono-tabular text-[11px] text-[#8EA5B7]">
                    {managedPlayer.user_code} · Niv. {getPlayerLevelInfo(managedPlayer.total_xp).level}
                    {managedPlayer.referred_by_code ? ` · Parrain ${managedPlayer.referred_by_code}` : ''}
                  </p>
                </div>
              </div>

              {controlFeedback && (
                <p
                  role={controlFeedback.ok ? 'status' : 'alert'}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-medium ${
                    controlFeedback.ok
                      ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#6EE7B7]'
                      : 'border-[#FB7185]/35 bg-[#FB7185]/10 text-[#FDA4AF]'
                  }`}
                >
                  {controlFeedback.text}
                </p>
              )}

              {/* Cosmos controls */}
              <div className="rounded-xl border border-white/10 bg-[#050C18]/75 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#FAF8F4]">Solde Cosmos</span>
                  <span className="inline-flex items-center gap-1 font-mono-tabular font-bold text-[#F2B84B]">
                    <CosmosCoin size={13} />
                    <span>{formatNum(managedPlayer.cosmos_balance)}</span>
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5 font-mono-tabular text-xs">
                  {[-500, -100, 100, 1000].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      disabled={controlBusy}
                      onClick={() => void handlePlayerCosmosDelta(delta)}
                      className={`min-h-[34px] rounded-lg border font-bold transition-colors disabled:opacity-50 ${
                        delta < 0
                          ? 'border-[#FB7185]/30 bg-[#FB7185]/10 text-[#FDA4AF] hover:bg-[#FB7185]/20'
                          : 'border-[#34D399]/30 bg-[#34D399]/10 text-[#6EE7B7] hover:bg-[#34D399]/20'
                      }`}
                    >
                      {delta > 0 ? `+${formatNum(delta)}` : formatNum(delta)}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={cosmosInput}
                    onChange={(e) => setCosmosInput(e.target.value)}
                    aria-label="Solde exact en Cosmos"
                    className="flex-1 min-h-[38px] rounded-xl border border-white/14 bg-[#081224] px-3 text-xs font-mono-tabular text-[#FAF8F4] focus:border-[#F2B84B] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => void handleSetExactCosmos()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] disabled:opacity-50 whitespace-nowrap"
                  >
                    Définir
                  </button>
                </div>
              </div>

              {/* XP controls */}
              <div className="rounded-xl border border-white/10 bg-[#050C18]/75 p-4 space-y-3">
                <span className="block text-xs font-semibold text-[#FAF8F4]">Expérience (XP)</span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#8EA5B7]">XP total</span>
                    <input
                      type="number"
                      min={0}
                      value={totalXpInput}
                      onChange={(e) => setTotalXpInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-white/14 bg-[#081224] px-3 text-xs font-mono-tabular text-[#FAF8F4] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#8EA5B7]">XP semaine</span>
                    <input
                      type="number"
                      min={0}
                      value={weeklyXpInput}
                      onChange={(e) => setWeeklyXpInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-white/14 bg-[#081224] px-3 text-xs font-mono-tabular text-[#FAF8F4] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => void handleSavePlayerXp()}
                    className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#38BDF8] text-[#041322] text-xs font-bold hover:bg-[#7DD3FC] disabled:opacity-50"
                  >
                    Appliquer XP
                  </button>
                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => void handleSavePlayerXp(0)}
                    className="min-h-[36px] px-3 rounded-xl border border-white/14 bg-white/[0.06] text-xs font-semibold text-[#CBD6DE] hover:bg-white/14 disabled:opacity-50"
                  >
                    RAZ XP sem.
                  </button>
                </div>
              </div>

              {/* Identity & Chat moderation */}
              <div className="rounded-xl border border-white/10 bg-[#050C18]/75 p-4 space-y-3">
                <span className="block text-xs font-semibold text-[#FAF8F4]">Identité &amp; Chat</span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={18}
                    value={renameInput}
                    onChange={(e) => setRenameInput(e.target.value)}
                    aria-label="Nouveau pseudo du joueur"
                    className="flex-1 min-h-[38px] rounded-xl border border-white/14 bg-[#081224] px-3 text-xs text-[#FAF8F4] focus:border-[#F2B84B] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => void handleRenamePlayer()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.1] text-xs font-semibold text-[#FAF8F4] hover:bg-white/18 disabled:opacity-50"
                  >
                    Renommer
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={controlBusy || managedPlayer.is_admin}
                    onClick={() => void handleToggleChatBan(managedPlayer)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-bold transition-colors disabled:opacity-45 ${
                      managedPlayer.is_chat_banned
                        ? 'bg-[#34D399]/18 border border-[#34D399]/40 text-[#6EE7B7] hover:bg-[#34D399]/28'
                        : 'bg-[#FB7185]/16 border border-[#FB7185]/40 text-[#FDA4AF] hover:bg-[#FB7185]/26'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {managedPlayer.is_chat_banned ? 'Débannir du chat' : 'Bannir du chat'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => void handleDeletePlayerChatMessages(managedPlayer)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-white/14 bg-white/[0.06] text-xs font-semibold text-[#CBD6DE] hover:border-[#FB7185]/50 hover:text-[#FDA4AF] disabled:opacity-45"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Purger ses msgs</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      <PlayerProfileModal
        player={inspectPlayer}
        onClose={() => setInspectPlayer(null)}
      />
    </div>
  );
}
