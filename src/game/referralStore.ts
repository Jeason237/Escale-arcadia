export interface ReferralEntry {
  id: string;
  code: string;
  name: string;
  joinedAt: number;
  totalCosmosEarned: number;
  totalXpEarned: number;
  commissionCosmos: number;
  commissionXp: number;
}

export interface ReferralState {
  referredByCode: string | null;
  referredAt: number | null;
  bonusCosmosEarned: number;
  bonusXpEarned: number;
  referrals: ReferralEntry[];
}

export const REFERRAL_STORAGE_KEY = 'escale_referral_v1';
export const REFERRAL_EVENT = 'escale_referral_updated';

function safeInt(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
}

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidReferralCode(code: string): boolean {
  return /^EA-\d{4,6}$/.test(normalizeReferralCode(code));
}

export function getReferralLink(userCode: string): string {
  const cleanCode = normalizeReferralCode(userCode);
  if (typeof window === 'undefined') {
    return `/?ref=${encodeURIComponent(cleanCode)}`;
  }
  return `${window.location.origin}/?ref=${encodeURIComponent(cleanCode)}`;
}

function createDefaultState(): ReferralState {
  return {
    referredByCode: null,
    referredAt: null,
    bonusCosmosEarned: 0,
    bonusXpEarned: 0,
    referrals: [],
  };
}

export function loadReferralState(): ReferralState {
  try {
    const raw = window.localStorage.getItem(REFERRAL_STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<ReferralState>;
    const referrals: ReferralEntry[] = Array.isArray(parsed.referrals)
      ? parsed.referrals
          .filter(
            (item): item is ReferralEntry =>
              Boolean(item && typeof item.id === 'string' && typeof item.code === 'string'),
          )
          .map((item) => ({
            id: item.id,
            code: normalizeReferralCode(item.code),
            name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 24) : 'Joueur',
            joinedAt: safeInt(item.joinedAt) || Date.now(),
            totalCosmosEarned: safeInt(item.totalCosmosEarned),
            totalXpEarned: safeInt(item.totalXpEarned),
            commissionCosmos: safeInt(item.commissionCosmos),
            commissionXp: safeInt(item.commissionXp),
          }))
      : [];

    const referredByCode =
      typeof parsed.referredByCode === 'string' && isValidReferralCode(parsed.referredByCode)
        ? normalizeReferralCode(parsed.referredByCode)
        : null;

    return {
      referredByCode,
      referredAt: referredByCode ? safeInt(parsed.referredAt) || Date.now() : null,
      bonusCosmosEarned: safeInt(parsed.bonusCosmosEarned),
      bonusXpEarned: safeInt(parsed.bonusXpEarned),
      referrals,
    };
  } catch {
    return createDefaultState();
  }
}

export function persistReferralState(state: ReferralState): void {
  try {
    window.localStorage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event(REFERRAL_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export type ApplyReferralResult =
  | { ok: true; code: string; state: ReferralState }
  | { ok: false; error: string };

export function applyReferralCode(rawCode: string, ownCode: string): ApplyReferralResult {
  const code = normalizeReferralCode(rawCode);
  const mine = normalizeReferralCode(ownCode);

  if (!code) {
    return { ok: false, error: 'Entrez un code de parrainage.' };
  }
  if (!isValidReferralCode(code)) {
    return { ok: false, error: 'Format invalide. Exemple : EA-2408.' };
  }
  if (code === mine) {
    return { ok: false, error: 'Vous ne pouvez pas utiliser votre propre code.' };
  }

  const current = loadReferralState();
  if (current.referredByCode) {
    return { ok: false, error: `Déjà parrainé par ${current.referredByCode}.` };
  }

  const next: ReferralState = {
    ...current,
    referredByCode: code,
    referredAt: Date.now(),
  };
  persistReferralState(next);
  return { ok: true, code, state: next };
}

export function detectAndApplyUrlReferral(ownCode: string): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    if (!refParam) return null;

    const result = applyReferralCode(refParam, ownCode);
    // Clean URL parameter so reloads do not re-trigger detection
    params.delete('ref');
    const cleanQuery = params.toString();
    const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);

    return result.ok ? result.code : null;
  } catch {
    return null;
  }
}
