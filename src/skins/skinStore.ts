import { getCosmosBalance, spendCosmos } from '../ads/adStore';
import {
  DEFAULT_AVATAR_ID,
  getProfileAvatarById,
  loadSelectedAvatarId,
  saveSelectedAvatarId,
  type ProfileAvatarId,
} from '../game/profileAvatars';

export type SkinRarity = 'defaut' | 'commun' | 'rare' | 'epique' | 'legendaire';

export type CosmeticSkinId =
  | 'classique'
  | 'brise_oceane'
  | 'eclat_ambre'
  | 'corail_stellaire'
  | 'flux_cobalt'
  | 'nebuleuse_violette'
  | 'flamme_solaire'
  | 'couronne_astrale'
  | 'eclipse_imperiale';

export interface CosmeticSkin {
  id: CosmeticSkinId;
  name: string;
  rarity: SkinRarity;
  priceCosmos: number;
  description: string;
  avatarFrameClass: string;
  swatchGradient: string;
}

export interface CosmeticAvatarSkin {
  id: ProfileAvatarId;
  name: string;
  src: string;
  rarity: SkinRarity;
  priceCosmos: number;
  description: string;
}

// 10x scaled skin prices to match the 100 Cosmos/h visibility multiplier
// Preserves exact playtime sink ratio: Commun 3h (300), Rare 10h (1 000), Épique 25h (2 500), Légendaire 60h (6 000)
export const SKIN_RARITY_META: Record<
  SkinRarity,
  {
    label: string;
    priceCosmos: number;
    textClass: string;
    borderClass: string;
  }
> = {
  defaut: {
    label: 'Original',
    priceCosmos: 0,
    textClass: 'text-[#9BB0BE]',
    borderClass: 'border-white/15',
  },
  commun: {
    label: 'Commun',
    priceCosmos: 300,
    textClass: 'text-[#34D399]',
    borderClass: 'border-[#34D399]/40',
  },
  rare: {
    label: 'Rare',
    priceCosmos: 1000,
    textClass: 'text-[#38BDF8]',
    borderClass: 'border-[#38BDF8]/45',
  },
  epique: {
    label: 'Épique',
    priceCosmos: 2500,
    textClass: 'text-[#C084FC]',
    borderClass: 'border-[#C084FC]/50',
  },
  legendaire: {
    label: 'Légendaire',
    priceCosmos: 6000,
    textClass: 'text-[#F2B84B]',
    borderClass: 'border-[#F2B84B]/65',
  },
};

export const COSMETIC_SKINS: CosmeticSkin[] = [
  {
    id: 'classique',
    name: 'Classique',
    rarity: 'defaut',
    priceCosmos: 0,
    description: 'Cadre standard offert à tous les joueurs.',
    avatarFrameClass: 'border-2 border-[#F2B84B]/70 shadow-md shadow-black/35',
    swatchGradient: 'from-[#F2B84B]/40 via-[#0D2032] to-[#081224]',
  },
  {
    id: 'brise_oceane',
    name: 'Brise Océane',
    rarity: 'commun',
    priceCosmos: 300,
    description: 'Contour turquoise marin et lueur douce.',
    avatarFrameClass: 'border-2 border-[#34D399] ring-2 ring-[#34D399]/25 shadow-lg shadow-[#34D399]/20',
    swatchGradient: 'from-[#34D399] via-[#0F766E] to-[#052E16]',
  },
  {
    id: 'eclat_ambre',
    name: 'Éclat Ambre',
    rarity: 'commun',
    priceCosmos: 300,
    description: 'Reflet doré inspiré du faisceau du phare.',
    avatarFrameClass: 'border-2 border-[#FBBF24] ring-2 ring-[#FBBF24]/25 shadow-lg shadow-[#FBBF24]/20',
    swatchGradient: 'from-[#FDE047] via-[#D97706] to-[#451A03]',
  },
  {
    id: 'corail_stellaire',
    name: 'Corail Stellaire',
    rarity: 'rare',
    priceCosmos: 1000,
    description: 'Aura rose corail nacrée autour de l’avatar.',
    avatarFrameClass: 'border-2 border-[#FB7185] ring-2 ring-[#FB7185]/35 shadow-lg shadow-[#FB7185]/25',
    swatchGradient: 'from-[#FDA4AF] via-[#E11D48] to-[#4C0519]',
  },
  {
    id: 'flux_cobalt',
    name: 'Flux Cobalt',
    rarity: 'rare',
    priceCosmos: 1000,
    description: 'Liseré bleu électrique à haute luminosité.',
    avatarFrameClass: 'border-2 border-[#38BDF8] ring-2 ring-[#38BDF8]/35 shadow-lg shadow-[#38BDF8]/30',
    swatchGradient: 'from-[#7DD3FC] via-[#0284C7] to-[#082F49]',
  },
  {
    id: 'nebuleuse_violette',
    name: 'Nébuleuse Violette',
    rarity: 'epique',
    priceCosmos: 2500,
    description: 'Aura cosmique améthyste profonde et brillante.',
    avatarFrameClass:
      'border-2 border-[#C084FC] ring-[3px] ring-[#A855F7]/40 shadow-[0_0_22px_rgba(168,85,247,0.42)]',
    swatchGradient: 'from-[#E9D5FF] via-[#9333EA] to-[#2E1065]',
  },
  {
    id: 'flamme_solaire',
    name: 'Flamme Solaire',
    rarity: 'epique',
    priceCosmos: 2500,
    description: 'Halo incandescent cuivre et braise stellaire.',
    avatarFrameClass:
      'border-2 border-[#FB923C] ring-[3px] ring-[#F97316]/45 shadow-[0_0_22px_rgba(249,115,22,0.42)]',
    swatchGradient: 'from-[#FED7AA] via-[#EA580C] to-[#431407]',
  },
  {
    id: 'couronne_astrale',
    name: 'Couronne Astrale',
    rarity: 'legendaire',
    priceCosmos: 6000,
    description: 'Halo prismatique or royal et azur céleste.',
    avatarFrameClass:
      'border-2 border-[#FFE082] ring-[3px] ring-[#F2B84B]/60 shadow-[0_0_28px_rgba(242,184,75,0.55)]',
    swatchGradient: 'from-[#FEF08A] via-[#F2B84B] to-[#1E3A8A]',
  },
  {
    id: 'eclipse_imperiale',
    name: 'Éclipse Impériale',
    rarity: 'legendaire',
    priceCosmos: 6000,
    description: 'Contour obsidienne bordé d’un anneau solaire pur.',
    avatarFrameClass:
      'border-2 border-[#FDE047] ring-[3px] ring-[#F43F5E]/50 shadow-[0_0_28px_rgba(244,63,94,0.48)]',
    swatchGradient: 'from-[#FDE047] via-[#BE123C] to-[#090D16]',
  },
];

const AVATAR_SKIN_CATALOG_META: Array<{
  id: ProfileAvatarId;
  rarity: SkinRarity;
  description: string;
}> = [
  { id: 'origin', rarity: 'defaut', description: 'Emblème original d’Escale Arcadia offert dès le départ.' },
  // Commun (300)
  { id: 'surfer', rarity: 'commun', description: 'Surfeur des marées dorées.' },
  { id: 'captain', rarity: 'commun', description: 'Gardien chevronné du littoral.' },
  { id: 'owl', rarity: 'commun', description: 'Veilleur nocturne des étoiles.' },
  { id: 'luna', rarity: 'commun', description: 'Navigatrice des nuits claires.' },
  { id: 'sakura', rarity: 'commun', description: 'Éclaireuse aux pétales stellaires.' },
  { id: 'ninja', rarity: 'commun', description: 'Ombre furtive néon.' },
  // Rare (1 000)
  { id: 'wolf', rarity: 'rare', description: 'Lame silencieuse du nord cosmique.' },
  { id: 'shark', rarity: 'rare', description: 'Prédateur des abysses bleues.' },
  { id: 'astronaut', rarity: 'rare', description: 'Explorateur de l’orbite lointaine.' },
  { id: 'nova', rarity: 'rare', description: 'Pilote cybernétique haute vitesse.' },
  { id: 'athena', rarity: 'rare', description: 'Stratège de la voûte céleste.' },
  { id: 'kitsune', rarity: 'rare', description: 'Esprit renard aux neuf éclats.' },
  // Épique (2 500)
  { id: 'panther', rarity: 'epique', description: 'Fauve spectral aux griffes néon.' },
  { id: 'sirene', rarity: 'epique', description: 'Chant solaire des eaux profondes.' },
  { id: 'aurora', rarity: 'epique', description: 'Souffle boréal iridescent.' },
  { id: 'mecha', rarity: 'epique', description: 'Unité blindée à réacteur émeraude.' },
  { id: 'mage', rarity: 'epique', description: 'Arcaniste des constellations.' },
  { id: 'valkyrie', rarity: 'epique', description: 'Ailes d’acier de la haute atmosphère.' },
  // Légendaire (6 000)
  { id: 'lion', rarity: 'legendaire', description: 'Souverain solaire de la flotte.' },
  { id: 'titan', rarity: 'legendaire', description: 'Colosse forgé dans le cristal pur.' },
  { id: 'dragon', rarity: 'legendaire', description: 'Gardien ancestral des nébuleuses.' },
  { id: 'ape', rarity: 'legendaire', description: 'Légende cybernétique d’Arcadia.' },
  { id: 'kraken', rarity: 'legendaire', description: 'Maître absolu des fosses astrales.' },
  { id: 'phoenix', rarity: 'legendaire', description: 'Renaissance de feu stellaire.' },
];

export const COSMETIC_AVATAR_SKINS: CosmeticAvatarSkin[] = AVATAR_SKIN_CATALOG_META.map((entry) => {
  const avatar = getProfileAvatarById(entry.id);
  const priceCosmos = SKIN_RARITY_META[entry.rarity].priceCosmos;
  return {
    id: entry.id,
    name: avatar.label,
    src: avatar.src,
    rarity: entry.rarity,
    priceCosmos,
    description: entry.description,
  };
});

export const COSMETIC_SKINS_KEY = 'escale_cosmetic_skins_v1';
export const COSMETIC_SKINS_EVENT = 'escale-cosmetic-skins-updated';

export interface CosmeticSkinsState {
  unlockedIds: CosmeticSkinId[];
  selectedId: CosmeticSkinId;
  unlockedAvatarIds: ProfileAvatarId[];
  selectedAvatarId: ProfileAvatarId;
}

const VALID_SKIN_IDS = new Set<string>(COSMETIC_SKINS.map((s) => s.id));
const VALID_AVATAR_IDS = new Set<string>(COSMETIC_AVATAR_SKINS.map((a) => a.id));

export function isValidCosmeticSkinId(id: unknown): id is CosmeticSkinId {
  return typeof id === 'string' && VALID_SKIN_IDS.has(id);
}

export function isValidCosmeticAvatarId(id: unknown): id is ProfileAvatarId {
  return typeof id === 'string' && VALID_AVATAR_IDS.has(id);
}

export function getCosmeticSkinById(id?: string | null): CosmeticSkin {
  return COSMETIC_SKINS.find((s) => s.id === id) ?? COSMETIC_SKINS[0];
}

export function getCosmeticAvatarSkinById(id?: string | null): CosmeticAvatarSkin {
  return COSMETIC_AVATAR_SKINS.find((a) => a.id === id) ?? COSMETIC_AVATAR_SKINS[0];
}

function sanitizeSkinList(raw: unknown): CosmeticSkinId[] {
  const out = new Set<CosmeticSkinId>(['classique']);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isValidCosmeticSkinId(item)) out.add(item);
    }
  }
  return Array.from(out);
}

function sanitizeAvatarList(raw: unknown): ProfileAvatarId[] {
  const out = new Set<ProfileAvatarId>([DEFAULT_AVATAR_ID]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isValidCosmeticAvatarId(item)) out.add(item);
    }
  }
  return Array.from(out);
}

export function loadCosmeticSkinsState(): CosmeticSkinsState {
  try {
    const raw = window.localStorage.getItem(COSMETIC_SKINS_KEY);
    if (!raw) {
      return {
        unlockedIds: ['classique'],
        selectedId: 'classique',
        unlockedAvatarIds: [DEFAULT_AVATAR_ID],
        selectedAvatarId: DEFAULT_AVATAR_ID,
      };
    }
    const parsed = JSON.parse(raw) as Partial<CosmeticSkinsState>;
    const unlockedIds = sanitizeSkinList(parsed.unlockedIds);
    const selectedId =
      isValidCosmeticSkinId(parsed.selectedId) && unlockedIds.includes(parsed.selectedId)
        ? parsed.selectedId
        : 'classique';
    const unlockedAvatarIds = sanitizeAvatarList(parsed.unlockedAvatarIds);
    const currentLocalAvatar = loadSelectedAvatarId();
    const candidateAvatar = parsed.selectedAvatarId ?? currentLocalAvatar;
    const selectedAvatarId =
      isValidCosmeticAvatarId(candidateAvatar) && unlockedAvatarIds.includes(candidateAvatar)
        ? candidateAvatar
        : DEFAULT_AVATAR_ID;
    return { unlockedIds, selectedId, unlockedAvatarIds, selectedAvatarId };
  } catch {
    return {
      unlockedIds: ['classique'],
      selectedId: 'classique',
      unlockedAvatarIds: [DEFAULT_AVATAR_ID],
      selectedAvatarId: DEFAULT_AVATAR_ID,
    };
  }
}

export function saveCosmeticSkinsState(
  state: Partial<CosmeticSkinsState> & Pick<CosmeticSkinsState, 'unlockedIds' | 'selectedId'>,
): CosmeticSkinsState {
  const prev = loadCosmeticSkinsState();
  const unlockedIds = sanitizeSkinList(state.unlockedIds);
  const selectedId = unlockedIds.includes(state.selectedId) ? state.selectedId : 'classique';
  const unlockedAvatarIds = sanitizeAvatarList(state.unlockedAvatarIds ?? prev.unlockedAvatarIds);
  const rawAvatar = state.selectedAvatarId ?? prev.selectedAvatarId;
  const selectedAvatarId = unlockedAvatarIds.includes(rawAvatar) ? rawAvatar : DEFAULT_AVATAR_ID;
  const normalized: CosmeticSkinsState = {
    unlockedIds,
    selectedId,
    unlockedAvatarIds,
    selectedAvatarId,
  };
  try {
    window.localStorage.setItem(COSMETIC_SKINS_KEY, JSON.stringify(normalized));
    saveSelectedAvatarId(selectedAvatarId);
    window.dispatchEvent(new CustomEvent(COSMETIC_SKINS_EVENT, { detail: normalized }));
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function purchaseSkinLocal(
  skinId: CosmeticSkinId,
  isAdmin: boolean,
):
  | { ok: true; state: CosmeticSkinsState; cosmosBalance: number }
  | { ok: false; error: string } {
  const skin = COSMETIC_SKINS.find((s) => s.id === skinId);
  if (!skin) return { ok: false, error: 'Skin introuvable.' };

  const current = loadCosmeticSkinsState();
  if (current.unlockedIds.includes(skinId)) {
    return { ok: false, error: 'Ce skin est déjà débloqué sur votre compte.' };
  }

  if (!isAdmin && skin.priceCosmos > 0) {
    const ok = spendCosmos(skin.priceCosmos);
    if (!ok) {
      return {
        ok: false,
        error: `Solde insuffisant : il faut ${skin.priceCosmos.toLocaleString('fr-FR')} Cosmos.`,
      };
    }
  }

  const nextState = saveCosmeticSkinsState({
    ...current,
    unlockedIds: [...current.unlockedIds, skinId],
    selectedId: skinId,
  });

  return {
    ok: true,
    state: nextState,
    cosmosBalance: getCosmosBalance(),
  };
}

export function selectSkinLocal(skinId: CosmeticSkinId): CosmeticSkinsState | null {
  const current = loadCosmeticSkinsState();
  if (skinId !== 'classique' && !current.unlockedIds.includes(skinId)) {
    return null;
  }
  return saveCosmeticSkinsState({
    ...current,
    selectedId: skinId,
  });
}

export function purchaseAvatarSkinLocal(
  avatarId: ProfileAvatarId,
  isAdmin: boolean,
):
  | { ok: true; state: CosmeticSkinsState; cosmosBalance: number }
  | { ok: false; error: string } {
  const avatar = COSMETIC_AVATAR_SKINS.find((a) => a.id === avatarId);
  if (!avatar) return { ok: false, error: 'Profil introuvable.' };

  const current = loadCosmeticSkinsState();
  if (current.unlockedAvatarIds.includes(avatarId)) {
    return { ok: false, error: 'Ce profil est déjà débloqué sur votre compte.' };
  }

  if (!isAdmin && avatar.priceCosmos > 0) {
    const ok = spendCosmos(avatar.priceCosmos);
    if (!ok) {
      return {
        ok: false,
        error: `Solde insuffisant : il faut ${avatar.priceCosmos.toLocaleString('fr-FR')} Cosmos.`,
      };
    }
  }

  const nextState = saveCosmeticSkinsState({
    ...current,
    unlockedAvatarIds: [...current.unlockedAvatarIds, avatarId],
    selectedAvatarId: avatarId,
  });

  return {
    ok: true,
    state: nextState,
    cosmosBalance: getCosmosBalance(),
  };
}

export function selectAvatarSkinLocal(avatarId: ProfileAvatarId): CosmeticSkinsState | null {
  const current = loadCosmeticSkinsState();
  if (avatarId !== DEFAULT_AVATAR_ID && !current.unlockedAvatarIds.includes(avatarId)) {
    return null;
  }
  return saveCosmeticSkinsState({
    ...current,
    selectedAvatarId: avatarId,
  });
}
