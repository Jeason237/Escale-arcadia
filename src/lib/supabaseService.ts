import {
  dataUrlToBlob,
  isCloudAdId,
  type AdButtonType,
  type AdRefundSummary,
  type PromotedAd,
} from '../ads/adStore';
import { isValidReferralCode, normalizeReferralCode } from '../game/referralStore';
import { getIsoWeekKey } from '../game/xpStore';
import type { DifficultyMode } from '../game/types';
import { supabase } from './supabase';

export const PENDING_REFERRAL_KEY = 'escale_pending_ref_v1';

export interface CloudProfile {
  id: string;
  user_code: string;
  display_name: string;
  avatar_id: string;
  cosmos_balance: number;
  total_xp: number;
  weekly_xp: number;
  week_key: string;
  referred_by_code: string | null;
  is_admin?: boolean;
  is_chat_banned?: boolean;
  unlocked_skins?: string[];
  selected_skin?: string;
  unlocked_avatars?: string[];
  created_at: string;
}

export interface PublicPlayerProfile {
  id: string;
  user_code: string;
  display_name: string;
  avatar_id: string;
  selected_skin?: string;
  total_xp: number;
  weekly_xp: number;
  created_at?: string;
}

export interface AdminPlayerRow {
  id: string;
  user_code: string;
  display_name: string;
  avatar_id: string;
  selected_skin?: string;
  cosmos_balance: number;
  total_xp: number;
  weekly_xp: number;
  is_admin: boolean;
  is_chat_banned?: boolean;
  referred_by_code?: string | null;
  created_at: string;
}

export interface AdminAdRow {
  id: string;
  owner_id: string;
  owner_name: string;
  title: string;
  description: string;
  image_url: string;
  button_type: 'whatsapp' | 'website' | 'app' | 'social';
  target_url: string;
  budget_cosmos: number;
  duration_days: number;
  views_per_day: number;
  target_views: number;
  views: number;
  clicks: number;
  status: 'active' | 'completed' | 'expired';
  created_at: string;
  expires_at: string;
}

export interface AdminChatRow {
  id: string;
  user_id?: string;
  author_name: string;
  author_code: string;
  author_avatar?: string;
  text: string;
  created_at: string;
}

export interface AdminReportRow {
  id: string;
  reporter_name: string;
  reporter_code: string;
  category: 'bug' | 'joueur' | 'publicite' | 'autre';
  message: string;
  status: 'open' | 'resolved';
  created_at: string;
}

export interface AdminGameBreakdownRow {
  game: string;
  runs: number;
}

export interface AdminDashboardData {
  total_users: number;
  active_week_users: number;
  total_runs: number;
  today_runs?: number;
  total_cosmos: number;
  total_xp?: number;
  total_referrals?: number;
  banned_chat_users?: number;
  total_skins_unlocked?: number;
  total_ads: number;
  active_ads: number;
  total_ad_budget_cosmos?: number;
  total_ad_views: number;
  total_ad_clicks: number;
  total_chat_messages: number;
  open_reports_count?: number;
  support_whatsapp?: string;
  game_breakdown?: AdminGameBreakdownRow[];
  recent_players: AdminPlayerRow[];
  ads: AdminAdRow[];
  recent_messages: AdminChatRow[];
  recent_reports?: AdminReportRow[];
}

export interface CloudReferralRow {
  id: string;
  referred_id: string;
  commission_cosmos: number;
  commission_xp: number;
  total_cosmos_earned: number;
  total_xp_earned: number;
  created_at: string;
  referred?: {
    id?: string;
    display_name: string;
    user_code: string;
    avatar_id?: string;
    selected_skin?: string;
    total_xp?: number;
    weekly_xp?: number;
    created_at?: string;
  } | null;
}

export interface CloudLeaderboardRow {
  id: string;
  user_code: string;
  display_name: string;
  avatar_id: string;
  selected_skin?: string;
  weekly_xp: number;
  total_xp: number;
  created_at?: string;
}

export interface CloudGameScoreRow {
  id: string;
  user_id: string;
  game: 'phare' | 'surf' | 'blocks' | 'cosmos2048' | 'snake' | 'brick' | 'flappy' | 'jump';
  score: number;
  distance: number;
  night: number;
  difficulty: DifficultyMode;
  coins: number;
  created_at: string;
  player?: {
    display_name: string;
    avatar_id: string;
    user_code?: string;
    selected_skin?: string;
    total_xp?: number;
    weekly_xp?: number;
    created_at?: string;
  } | null;
}

export function savePendingReferralCode(rawCode: string): boolean {
  const clean = normalizeReferralCode(rawCode);
  if (!isValidReferralCode(clean)) return false;
  try {
    window.localStorage.setItem(PENDING_REFERRAL_KEY, clean);
    return true;
  } catch {
    return false;
  }
}

export function getPendingReferralCode(): string | null {
  try {
    const raw = window.localStorage.getItem(PENDING_REFERRAL_KEY);
    if (!raw) return null;
    return isValidReferralCode(raw) ? normalizeReferralCode(raw) : null;
  } catch {
    return null;
  }
}

export function clearPendingReferralCode(): void {
  try {
    window.localStorage.removeItem(PENDING_REFERRAL_KEY);
  } catch {
    // ignore
  }
}

function mapAuthErrorMessage(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Adresse e-mail ou mot de passe incorrect.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Cette adresse e-mail possède déjà un compte. Passez sur Connexion.';
  }
  if (lower.includes('email not confirmed')) {
    return 'La confirmation d’e-mail est encore activée sur Supabase. Désactivez « Confirm email » dans Authentication → Providers → Email.';
  }
  if (lower.includes('password should be at least')) {
    return 'Le mot de passe doit contenir au moins 6 caractères.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
  }
  if (lower.includes('invalid format') || lower.includes('invalid email')) {
    return 'Adresse e-mail invalide.';
  }
  return rawMessage;
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  username: string;
  avatarId: string;
  pendingRefCode?: string;
}): Promise<{ error: string | null; needsEmailConfirm?: boolean }> {
  if (!supabase) {
    return { error: 'Supabase n’est pas encore configuré.' };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim().replace(/\s+/g, ' ').slice(0, 18);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: 'Veuillez saisir une adresse e-mail valide.' };
  }
  if (cleanUsername.length < 2) {
    return { error: 'Le nom d’utilisateur doit contenir au moins 2 caractères.' };
  }
  if (params.password.length < 6) {
    return { error: 'Le mot de passe doit contenir au moins 6 caractères.' };
  }

  if (params.pendingRefCode) {
    savePendingReferralCode(params.pendingRefCode);
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: {
      data: {
        username: cleanUsername,
        display_name: cleanUsername,
        avatar_id: params.avatarId,
      },
    },
  });

  if (error) {
    return { error: mapAuthErrorMessage(error.message) };
  }

  if (data.user && !data.session) {
    return {
      error:
        'Compte créé, mais Supabase attend une confirmation par e-mail. Désactivez « Confirm email » dans Authentication → Providers → Email.',
      needsEmailConfirm: true,
    };
  }

  return { error: null };
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
}): Promise<{ error: string | null }> {
  if (!supabase) {
    return { error: 'Supabase n’est pas encore configuré.' };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: 'Veuillez saisir une adresse e-mail valide.' };
  }
  if (!params.password) {
    return { error: 'Veuillez saisir votre mot de passe.' };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password: params.password,
  });

  return { error: error ? mapAuthErrorMessage(error.message) : null };
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function fetchMyProfile(userId: string): Promise<CloudProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, user_code, display_name, avatar_id, cosmos_balance, total_xp, weekly_xp, week_key, referred_by_code, is_admin, is_chat_banned, unlocked_skins, selected_skin, unlocked_avatars, created_at',
    )
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    // Graceful fallback if the database schema has not yet added is_admin, is_chat_banned or cosmetic skins columns
    const fallback = await supabase
      .from('profiles')
      .select(
        'id, user_code, display_name, avatar_id, cosmos_balance, total_xp, weekly_xp, week_key, referred_by_code, created_at',
      )
      .eq('id', userId)
      .maybeSingle();
    if (fallback.error || !fallback.data) return null;
    return fallback.data as CloudProfile;
  }
  return data as CloudProfile;
}

export async function fetchPublicPlayerProfile(params: {
  userId?: string;
  userCode?: string;
}): Promise<PublicPlayerProfile | null> {
  if (!supabase) return null;
  const { userId, userCode } = params;
  if (!userId && !userCode) return null;

  const queryWithSkin = supabase
    .from('public_profiles')
    .select('id, user_code, display_name, avatar_id, selected_skin, total_xp, weekly_xp, created_at');
  const filteredWithSkin = userId
    ? queryWithSkin.eq('id', userId)
    : queryWithSkin.eq('user_code', userCode!);
  const { data, error } = await filteredWithSkin.maybeSingle();

  if (!error && data) {
    return data as PublicPlayerProfile;
  }

  // Fallback if selected_skin has not yet been added to public_profiles view
  const fallbackQuery = supabase
    .from('public_profiles')
    .select('id, user_code, display_name, avatar_id, total_xp, weekly_xp, created_at');
  const fallbackFiltered = userId
    ? fallbackQuery.eq('id', userId)
    : fallbackQuery.eq('user_code', userCode!);
  const fallback = await fallbackFiltered.maybeSingle();
  if (fallback.error || !fallback.data) return null;
  return fallback.data as PublicPlayerProfile;
}

export async function attachPendingReferralIfNeeded(): Promise<string | null> {
  if (!supabase) return null;
  const pending = getPendingReferralCode();
  if (!pending) return null;

  const { data, error } = await supabase.rpc('attach_referral_code', {
    p_code: pending,
  });
  clearPendingReferralCode();
  if (error) return null;
  const res = data as { ok?: boolean; code?: string } | null;
  return res?.ok && res.code ? res.code : null;
}

export async function updateCloudProfileIdentity(
  userId: string,
  patch: { display_name?: string; avatar_id?: string },
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
  return !error;
}

export async function purchaseCloudCosmeticSkin(skinId: string): Promise<{
  ok: boolean;
  error?: string;
  cosmosBalance?: number;
  unlockedSkins?: string[];
  selectedSkin?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Supabase non configuré.' };
  }
  const { data, error } = await supabase.rpc('purchase_cosmetic_skin', {
    p_skin_id: skinId,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const res = data as {
    ok?: boolean;
    error?: string;
    cosmos_balance?: number;
    unlocked_skins?: string[];
    selected_skin?: string;
  } | null;
  if (!res?.ok) {
    return { ok: false, error: res?.error ?? 'Achat impossible.' };
  }
  return {
    ok: true,
    cosmosBalance: res.cosmos_balance,
    unlockedSkins: Array.isArray(res.unlocked_skins) ? res.unlocked_skins : ['classique', skinId],
    selectedSkin: res.selected_skin ?? skinId,
  };
}

export async function selectCloudCosmeticSkin(skinId: string): Promise<{
  ok: boolean;
  error?: string;
  selectedSkin?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Supabase non configuré.' };
  }
  const { data, error } = await supabase.rpc('select_cosmetic_skin', {
    p_skin_id: skinId,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const res = data as { ok?: boolean; error?: string; selected_skin?: string } | null;
  if (!res?.ok) {
    return { ok: false, error: res?.error ?? 'Sélection impossible.' };
  }
  return { ok: true, selectedSkin: res.selected_skin ?? skinId };
}

export async function purchaseCloudCosmeticAvatar(avatarId: string): Promise<{
  ok: boolean;
  error?: string;
  cosmosBalance?: number;
  unlockedAvatars?: string[];
  avatarId?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Supabase non configuré.' };
  }
  const { data, error } = await supabase.rpc('purchase_cosmetic_avatar', {
    p_avatar_id: avatarId,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const res = data as {
    ok?: boolean;
    error?: string;
    cosmos_balance?: number;
    unlocked_avatars?: string[];
    avatar_id?: string;
  } | null;
  if (!res?.ok) {
    return { ok: false, error: res?.error ?? 'Achat impossible.' };
  }
  return {
    ok: true,
    cosmosBalance: res.cosmos_balance,
    unlockedAvatars: Array.isArray(res.unlocked_avatars)
      ? res.unlocked_avatars
      : ['origin', avatarId],
    avatarId: res.avatar_id ?? avatarId,
  };
}

export async function selectCloudCosmeticAvatar(avatarId: string): Promise<{
  ok: boolean;
  error?: string;
  avatarId?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Supabase non configuré.' };
  }
  const { data, error } = await supabase.rpc('select_cosmetic_avatar', {
    p_avatar_id: avatarId,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const res = data as { ok?: boolean; error?: string; avatar_id?: string } | null;
  if (!res?.ok) {
    return { ok: false, error: res?.error ?? 'Sélection impossible.' };
  }
  return { ok: true, avatarId: res.avatar_id ?? avatarId };
}

export async function recordCloudGameRun(params: {
  game: 'phare' | 'surf' | 'blocks' | 'cosmos2048' | 'snake' | 'brick' | 'flappy' | 'jump';
  score: number;
  distance?: number;
  night?: number;
  difficulty?: DifficultyMode;
  coins?: number;
  cosmosEarned: number;
  xpEarned: number;
}): Promise<{ cosmos_balance: number; total_xp: number; weekly_xp: number } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('record_game_run', {
    p_game: params.game,
    p_score: Math.max(0, Math.floor(params.score)),
    p_distance: Math.max(0, Math.floor(params.distance ?? 0)),
    p_night: Math.max(1, Math.floor(params.night ?? 1)),
    p_difficulty: params.difficulty ?? 'normal',
    p_coins: Math.max(0, Math.floor(params.coins ?? 0)),
    p_cosmos_earned: Math.max(0, Math.floor(params.cosmosEarned)),
    p_xp_earned: Math.max(0, Math.floor(params.xpEarned)),
  });
  if (error) return null;
  const res = data as { ok?: boolean; cosmos_balance?: number; total_xp?: number; weekly_xp?: number } | null;
  if (!res?.ok) return null;
  return {
    cosmos_balance: res.cosmos_balance ?? 0,
    total_xp: res.total_xp ?? 0,
    weekly_xp: res.weekly_xp ?? 0,
  };
}

export async function fetchGeneralWeeklyLeaderboard(limit = 50): Promise<CloudLeaderboardRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('public_profiles')
    .select('id, user_code, display_name, avatar_id, selected_skin, weekly_xp, total_xp, created_at')
    .gt('weekly_xp', 0)
    .order('weekly_xp', { ascending: false })
    .limit(limit);

  if (!error && data) {
    return data as CloudLeaderboardRow[];
  }

  const fallback = await supabase
    .from('public_profiles')
    .select('id, user_code, display_name, avatar_id, weekly_xp, total_xp, created_at')
    .gt('weekly_xp', 0)
    .order('weekly_xp', { ascending: false })
    .limit(limit);

  if (fallback.error || !fallback.data) return [];
  return fallback.data as CloudLeaderboardRow[];
}

export async function fetchGameWeeklyLeaderboard(
  game: 'phare' | 'surf' | 'blocks' | 'cosmos2048' | 'snake' | 'brick' | 'flappy' | 'jump',
  limit = 50,
): Promise<CloudGameScoreRow[]> {
  if (!supabase) return [];
  const weekKey = getIsoWeekKey();
  const orderCol = game === 'surf' ? 'distance' : 'score';

  const { data, error } = await supabase
    .from('game_scores')
    .select('id, user_id, game, score, distance, night, difficulty, coins, created_at')
    .eq('game', game)
    .eq('week_key', weekKey)
    .order(orderCol, { ascending: false })
    .limit(limit * 3);

  if (error || !data) return [];

  // Keep best entry per player for the week
  const seen = new Set<string>();
  const best: CloudGameScoreRow[] = [];
  for (const row of data as CloudGameScoreRow[]) {
    if (seen.has(row.user_id)) continue;
    seen.add(row.user_id);
    best.push(row);
    if (best.length >= limit) break;
  }

  const ids = best.map((r) => r.user_id);
  if (ids.length === 0) return best;

  type PublicRowSample = {
    id: string;
    user_code?: string;
    display_name: string;
    avatar_id: string;
    selected_skin?: string;
    total_xp?: number;
    weekly_xp?: number;
    created_at?: string;
  };

  const profilesResp = await supabase
    .from('public_profiles')
    .select('id, user_code, display_name, avatar_id, selected_skin, total_xp, weekly_xp, created_at')
    .in('id', ids);

  let rawProfiles: PublicRowSample[] | null =
    (profilesResp.data as PublicRowSample[] | null) ?? null;

  if (profilesResp.error) {
    const fallbackResp = await supabase
      .from('public_profiles')
      .select('id, user_code, display_name, avatar_id, total_xp, weekly_xp, created_at')
      .in('id', ids);
    rawProfiles = (fallbackResp.data as PublicRowSample[] | null) ?? null;
  }

  const profileMap = new Map<string, CloudGameScoreRow['player']>();
  if (Array.isArray(rawProfiles)) {
    for (const p of rawProfiles) {
      profileMap.set(p.id, {
        display_name: p.display_name,
        avatar_id: p.avatar_id,
        user_code: p.user_code,
        selected_skin: p.selected_skin,
        total_xp: p.total_xp,
        weekly_xp: p.weekly_xp,
        created_at: p.created_at,
      });
    }
  }

  return best.map((row) => ({
    ...row,
    player: profileMap.get(row.user_id) ?? null,
  }));
}

export async function fetchMyReferrals(userId: string): Promise<CloudReferralRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('referrals')
    .select('id, referred_id, commission_cosmos, commission_xp, total_cosmos_earned, total_xp_earned, created_at')
    .eq('referrer_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error || !data) return [];
  const rows = data as CloudReferralRow[];
  const ids = rows.map((r) => r.referred_id);
  if (ids.length === 0) return rows;

  type ReferralProfileSample = {
    id: string;
    display_name: string;
    user_code: string;
    avatar_id?: string;
    selected_skin?: string;
    total_xp?: number;
    weekly_xp?: number;
    created_at?: string;
  };

  const profilesResp = await supabase
    .from('public_profiles')
    .select('id, display_name, user_code, avatar_id, selected_skin, total_xp, weekly_xp, created_at')
    .in('id', ids);

  let rawProfiles: ReferralProfileSample[] | null =
    (profilesResp.data as ReferralProfileSample[] | null) ?? null;

  if (profilesResp.error) {
    const fallbackResp = await supabase
      .from('public_profiles')
      .select('id, display_name, user_code')
      .in('id', ids);
    rawProfiles = (fallbackResp.data as ReferralProfileSample[] | null) ?? null;
  }

  const profileMap = new Map<string, CloudReferralRow['referred']>();
  if (Array.isArray(rawProfiles)) {
    for (const p of rawProfiles) {
      profileMap.set(p.id, {
        id: p.id,
        display_name: p.display_name,
        user_code: p.user_code,
        avatar_id: p.avatar_id,
        selected_skin: p.selected_skin,
        total_xp: p.total_xp,
        weekly_xp: p.weekly_xp,
        created_at: p.created_at,
      });
    }
  }

  return rows.map((row) => ({
    ...row,
    referred: profileMap.get(row.referred_id) ?? null,
  }));
}

export async function fetchAdminDashboardData(): Promise<{
  data: AdminDashboardData | null;
  error: string | null;
}> {
  if (!supabase) {
    return { data: null, error: 'Supabase non configuré' };
  }
  const { data, error } = await supabase.rpc('admin_get_dashboard_stats');
  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: 'Données indisponibles' };
  }
  return { data: data as AdminDashboardData, error: null };
}

export async function adminAdjustPlayerCosmos(params: {
  userId: string;
  delta?: number;
  setExact?: number | null;
}): Promise<{ ok: boolean; balance?: number; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { data, error } = await supabase.rpc('admin_adjust_player_cosmos', {
    p_user_id: params.userId,
    p_delta: params.delta ?? 0,
    p_set_exact: typeof params.setExact === 'number' ? params.setExact : null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, balance: typeof data === 'number' ? data : 0 };
}

export async function adminAdjustPlayerXp(params: {
  userId: string;
  totalXp?: number | null;
  weeklyXp?: number | null;
}): Promise<{ ok: boolean; total_xp?: number; weekly_xp?: number; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { data, error } = await supabase.rpc('admin_adjust_player_xp', {
    p_user_id: params.userId,
    p_total_xp: typeof params.totalXp === 'number' ? params.totalXp : null,
    p_weekly_xp: typeof params.weeklyXp === 'number' ? params.weeklyXp : null,
  });
  if (error) return { ok: false, error: error.message };
  const res = data as { total_xp?: number; weekly_xp?: number } | null;
  return { ok: true, total_xp: res?.total_xp, weekly_xp: res?.weekly_xp };
}

export async function adminSetPlayerChatBan(
  userId: string,
  banned: boolean,
): Promise<{ ok: boolean; banned?: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { data, error } = await supabase.rpc('admin_set_player_chat_ban', {
    p_user_id: userId,
    p_banned: banned,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, banned: Boolean(data) };
}

export async function adminUpdatePlayerName(
  userId: string,
  displayName: string,
): Promise<{ ok: boolean; displayName?: string; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { data, error } = await supabase.rpc('admin_update_player_name', {
    p_user_id: userId,
    p_display_name: displayName,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, displayName: typeof data === 'string' ? data : displayName };
}

export async function adminDeletePlayerMessages(
  userId: string,
): Promise<{ ok: boolean; deleted?: number; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { data, error } = await supabase.rpc('admin_delete_player_messages', {
    p_user_id: userId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, deleted: typeof data === 'number' ? data : 0 };
}

export async function adminDeleteAd(adId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('admin_delete_ad', { p_ad_id: adId });
  return !error;
}

export async function adminSetAdStatus(
  adId: string,
  status: 'active' | 'completed' | 'expired',
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('admin_set_ad_status', {
    p_ad_id: adId,
    p_status: status,
  });
  return !error;
}

export async function adminDeleteChatMessage(msgId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('admin_delete_chat_message', { p_msg_id: msgId });
  return !error;
}

export interface CloudAdRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  image_url: string;
  button_type: AdButtonType;
  target_url: string;
  budget_cosmos: number;
  duration_days: number;
  views_per_day: number;
  target_views: number;
  views: number;
  clicks: number;
  status: 'active' | 'completed' | 'expired';
  refunded_cosmos?: number;
  refund_processed?: boolean;
  refunded_at?: string | null;
  created_at: string;
  expires_at: string;
}

function mapCloudAdToPromotedAd(row: CloudAdRow): PromotedAd {
  return {
    id: row.id,
    title: row.title,
    imageDataUrl: row.image_url,
    description: row.description,
    buttonType: row.button_type,
    targetUrl: row.target_url,
    rawTarget: row.target_url,
    budgetCosmos: row.budget_cosmos,
    pricingMode: 'views_per_day',
    durationDays: row.duration_days,
    viewsPerDay: row.views_per_day,
    cosmosPerDay:
      row.budget_cosmos > 0 && row.duration_days > 0
        ? Math.max(1, Math.ceil(row.budget_cosmos / row.duration_days))
        : 0,
    targetViews: row.target_views,
    estimatedViews: row.target_views,
    views: row.views,
    clicks: row.clicks,
    createdAt: new Date(row.created_at).getTime() || Date.now(),
    expiresAt: new Date(row.expires_at).getTime() || undefined,
    isCloud: true,
    ownerId: row.owner_id,
    refundedCosmos: row.refunded_cosmos ?? 0,
    refundProcessed: row.refund_processed ?? false,
    refundedAt: row.refunded_at ? new Date(row.refunded_at).getTime() || undefined : undefined,
  };
}

function extractAdImageStoragePath(publicUrl: string): string | null {
  try {
    const marker = '/storage/v1/object/public/ad-images/';
    const idx = publicUrl.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = publicUrl.slice(idx + marker.length).split('?')[0];
    return rawPath ? decodeURIComponent(rawPath) : null;
  } catch {
    return null;
  }
}

export async function fetchActiveCloudAds(limit = 40): Promise<PromotedAd[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('ads')
    .select(
      'id, owner_id, title, description, image_url, button_type, target_url, budget_cosmos, duration_days, views_per_day, target_views, views, clicks, status, created_at, expires_at',
    )
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];
  return (data as CloudAdRow[]).map(mapCloudAdToPromotedAd);
}

export async function fetchMyCloudAds(userId: string): Promise<PromotedAd[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('ads')
    .select(
      'id, owner_id, title, description, image_url, button_type, target_url, budget_cosmos, duration_days, views_per_day, target_views, views, clicks, status, refunded_cosmos, refund_processed, refunded_at, created_at, expires_at',
    )
    .eq('owner_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data) {
    // Graceful fallback if DB hasn't added refund columns yet
    const fallback = await supabase
      .from('ads')
      .select(
        'id, owner_id, title, description, image_url, button_type, target_url, budget_cosmos, duration_days, views_per_day, target_views, views, clicks, status, created_at, expires_at',
      )
      .eq('owner_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (fallback.error || !fallback.data) return [];
    return (fallback.data as CloudAdRow[]).map(mapCloudAdToPromotedAd);
  }
  return (data as CloudAdRow[]).map(mapCloudAdToPromotedAd);
}

export async function processMyExpiredAdRefunds(): Promise<{
  refunds: AdRefundSummary[];
  cosmosBalance: number | null;
}> {
  if (!supabase) return { refunds: [], cosmosBalance: null };
  const { data, error } = await supabase.rpc('process_expired_ad_refunds');
  if (error || !data) return { refunds: [], cosmosBalance: null };
  const res = data as {
    ok?: boolean;
    refunds?: Array<{
      ad_id: string;
      title: string;
      views: number;
      target_views: number;
      refunded_cosmos: number;
    }>;
    cosmos_balance?: number;
  };
  if (!res.ok) return { refunds: [], cosmosBalance: null };
  const refunds: AdRefundSummary[] = Array.isArray(res.refunds)
    ? res.refunds.map((r) => ({
        adId: r.ad_id,
        title: r.title,
        views: r.views,
        targetViews: r.target_views,
        refundedCosmos: r.refunded_cosmos,
      }))
    : [];
  return {
    refunds,
    cosmosBalance: typeof res.cosmos_balance === 'number' ? res.cosmos_balance : null,
  };
}

export async function createCloudAdCampaign(params: {
  userId: string;
  title: string;
  description: string;
  imageDataUrl: string;
  buttonType: AdButtonType;
  targetUrl: string;
  durationDays: number;
  viewsPerDay: number;
}): Promise<{ ok: true; ad: PromotedAd; cosmosBalance: number } | { ok: false; error: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase non configuré.' };
  }

  const blob = dataUrlToBlob(params.imageDataUrl);
  const contentType = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  const ext = contentType === 'image/jpeg' ? 'jpg' : 'webp';
  const storagePath = `${params.userId}/ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('ad-images')
    .upload(storagePath, blob, {
      contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    return { ok: false, error: `Échec de l’envoi de l’image : ${uploadError.message}` };
  }

  const { data: pubData } = supabase.storage.from('ad-images').getPublicUrl(storagePath);
  const imageUrl = pubData.publicUrl;

  const { data, error } = await supabase.rpc('create_ad_campaign', {
    p_title: params.title,
    p_description: params.description,
    p_image_url: imageUrl,
    p_button_type: params.buttonType,
    p_target_url: params.targetUrl,
    p_duration_days: params.durationDays,
    p_views_per_day: params.viewsPerDay,
  });

  if (error) {
    void supabase.storage.from('ad-images').remove([storagePath]);
    return { ok: false, error: error.message };
  }

  const res = data as { ok?: boolean; error?: string; ad?: CloudAdRow; cosmos_balance?: number } | null;
  if (!res?.ok || !res.ad) {
    void supabase.storage.from('ad-images').remove([storagePath]);
    return { ok: false, error: res?.error ?? 'Impossible de publier la campagne.' };
  }

  return {
    ok: true,
    ad: mapCloudAdToPromotedAd(res.ad),
    cosmosBalance: res.cosmos_balance ?? 0,
  };
}

export async function deleteCloudAd(ad: Pick<PromotedAd, 'id' | 'imageDataUrl'>): Promise<boolean> {
  if (!supabase || !isCloudAdId(ad.id)) return false;
  const { error } = await supabase.from('ads').delete().eq('id', ad.id);
  if (error) return false;

  const storagePath = extractAdImageStoragePath(ad.imageDataUrl);
  if (storagePath) {
    void supabase.storage.from('ad-images').remove([storagePath]);
  }
  return true;
}

export function recordCloudAdEvent(adId: string, event: 'view' | 'click'): void {
  if (!supabase || !isCloudAdId(adId)) return;
  void supabase.rpc('record_ad_event', {
    p_ad_id: adId,
    p_event: event,
  });
}

export async function fetchSupportWhatsApp(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'support_whatsapp')
    .maybeSingle();
  if (error || !data) return null;
  return typeof data.value === 'string' ? data.value : '';
}

export async function adminSaveSupportWhatsApp(phone: string): Promise<{
  ok: boolean;
  value?: string;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { data, error } = await supabase.rpc('admin_set_support_whatsapp', {
    p_phone: phone,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, value: typeof data === 'string' ? data : '' };
}

export async function submitCloudReport(params: {
  reporterId?: string | null;
  reporterName: string;
  reporterCode: string;
  category: 'bug' | 'joueur' | 'publicite' | 'autre';
  message: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase non configuré.' };
  const { error } = await supabase.from('reports').insert({
    reporter_id: params.reporterId ?? null,
    reporter_name: params.reporterName.trim().slice(0, 18) || 'Joueur',
    reporter_code: params.reporterCode.trim().slice(0, 12) || 'EA-0000',
    category: params.category,
    message: params.message.trim().slice(0, 500),
    status: 'open',
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function adminUpdateReportStatus(
  reportId: string,
  status: 'open' | 'resolved',
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('admin_update_report_status', {
    p_report_id: reportId,
    p_status: status,
  });
  return !error;
}

export async function adminDeleteReport(reportId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('admin_delete_report', {
    p_report_id: reportId,
  });
  return !error;
}
