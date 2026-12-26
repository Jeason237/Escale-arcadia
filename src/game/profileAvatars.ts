export type ProfileAvatarId =
  | 'origin'
  | 'ninja'
  | 'lion'
  | 'wolf'
  | 'valkyrie'
  | 'panther'
  | 'kitsune'
  | 'mecha'
  | 'titan'
  | 'dragon'
  | 'ape'
  | 'mage'
  | 'owl'
  | 'surfer'
  | 'captain'
  | 'shark'
  | 'astronaut'
  | 'kraken'
  | 'phoenix'
  | 'luna'
  | 'nova'
  | 'sirene'
  | 'sakura'
  | 'athena'
  | 'aurora';

export interface ProfileAvatarItem {
  id: ProfileAvatarId;
  label: string;
  src: string;
}

export const DEFAULT_AVATAR_ID: ProfileAvatarId = 'origin';
export const PROFILE_AVATAR_KEY = 'escale_profile_avatar_v1';
export const PROFILE_AVATAR_EVENT = 'escale-avatar-updated';

export const PROFILE_AVATARS: ProfileAvatarItem[] = [
  { id: 'origin', label: 'Phare Originel', src: new URL('../assets/images/avatar_origin.webp', import.meta.url).href },
  { id: 'ninja', label: 'Cyber Ninja', src: new URL('../assets/images/avatar_ninja.webp', import.meta.url).href },
  { id: 'luna', label: 'Luna Astrale', src: new URL('../assets/images/avatar_luna.webp', import.meta.url).href },
  { id: 'lion', label: 'Roi Lion', src: new URL('../assets/images/avatar_lion.webp', import.meta.url).href },
  { id: 'nova', label: 'Nova Cyber', src: new URL('../assets/images/avatar_nova.webp', import.meta.url).href },
  { id: 'wolf', label: 'Loup Samouraï', src: new URL('../assets/images/avatar_wolf.webp', import.meta.url).href },
  { id: 'sirene', label: 'Sirène Solaire', src: new URL('../assets/images/avatar_sirene.webp', import.meta.url).href },
  { id: 'valkyrie', label: 'Pilote Valkyrie', src: new URL('../assets/images/avatar_valkyrie.webp', import.meta.url).href },
  { id: 'sakura', label: 'Kunoichi Sakura', src: new URL('../assets/images/avatar_sakura.webp', import.meta.url).href },
  { id: 'panther', label: 'Panthère Néon', src: new URL('../assets/images/avatar_panther.webp', import.meta.url).href },
  { id: 'athena', label: 'Athéna Stellaire', src: new URL('../assets/images/avatar_athena.webp', import.meta.url).href },
  { id: 'kitsune', label: 'Masque Kitsune', src: new URL('../assets/images/avatar_kitsune.webp', import.meta.url).href },
  { id: 'aurora', label: 'Aurore Boréale', src: new URL('../assets/images/avatar_aurora.webp', import.meta.url).href },
  { id: 'mecha', label: 'Mecha Émeraude', src: new URL('../assets/images/avatar_mecha.webp', import.meta.url).href },
  { id: 'titan', label: 'Titan Cristal', src: new URL('../assets/images/avatar_titan.webp', import.meta.url).href },
  { id: 'dragon', label: 'Dragon Cristal', src: new URL('../assets/images/avatar_dragon.webp', import.meta.url).href },
  { id: 'ape', label: 'Gorille Cyber', src: new URL('../assets/images/avatar_ape.webp', import.meta.url).href },
  { id: 'mage', label: 'Mage Astral', src: new URL('../assets/images/avatar_mage.webp', import.meta.url).href },
  { id: 'owl', label: 'Hibou Stellaire', src: new URL('../assets/images/avatar_owl.webp', import.meta.url).href },
  { id: 'surfer', label: 'Surfeur Solaire', src: new URL('../assets/images/avatar_surfer.webp', import.meta.url).href },
  { id: 'captain', label: 'Capitaine du Phare', src: new URL('../assets/images/avatar_captain.webp', import.meta.url).href },
  { id: 'shark', label: 'Requin Abyssal', src: new URL('../assets/images/avatar_shark.webp', import.meta.url).href },
  { id: 'astronaut', label: 'Voyageur Cosmos', src: new URL('../assets/images/avatar_astronaut.webp', import.meta.url).href },
  { id: 'kraken', label: 'Roi Kraken', src: new URL('../assets/images/avatar_kraken.webp', import.meta.url).href },
  { id: 'phoenix', label: 'Phénix Volcanique', src: new URL('../assets/images/avatar_phoenix.webp', import.meta.url).href },
];

export function getProfileAvatarById(id?: string | null): ProfileAvatarItem {
  return PROFILE_AVATARS.find((item) => item.id === id) ?? PROFILE_AVATARS[0];
}

export function getDefaultAvatarId(): ProfileAvatarId {
  return DEFAULT_AVATAR_ID;
}

export function getRandomAvatarId(): ProfileAvatarId {
  return DEFAULT_AVATAR_ID;
}

export function loadSelectedAvatarId(): ProfileAvatarId {
  try {
    const saved = window.localStorage.getItem(PROFILE_AVATAR_KEY);
    if (saved && PROFILE_AVATARS.some((item) => item.id === saved)) {
      return saved as ProfileAvatarId;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_AVATAR_ID;
}

export function saveSelectedAvatarId(id: ProfileAvatarId): void {
  try {
    window.localStorage.setItem(PROFILE_AVATAR_KEY, id);
    window.dispatchEvent(new CustomEvent(PROFILE_AVATAR_EVENT, { detail: id }));
  } catch {
    // ignore storage errors
  }
}
