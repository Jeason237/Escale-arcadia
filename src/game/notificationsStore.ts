export type NotificationCategory = 'platform' | 'game' | 'ad' | 'ranking';

export interface PlatformNotification {
  id: string;
  title: string;
  message: string;
  createdAt: number;
  category: NotificationCategory;
  read: boolean;
  actionTab?: 'jeu' | 'chat' | 'compte';
  actionAccountSubTab?: 'profil' | 'classement' | 'publicites' | 'reglages';
}

export const NOTIFICATIONS_KEY = 'escale_notifications_v1';
export const NOTIFICATIONS_ENABLED_KEY = 'escale_notifications_enabled_v1';
export const NOTIFICATIONS_EVENT = 'escale-notifications-updated';

const MAX_NOTIFICATIONS = 25;

export function isNotificationsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_ENABLED_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setNotificationsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_EVENT));
  } catch {
    // ignore storage errors
  }
}

function buildInitialNotifications(): PlatformNotification[] {
  const now = Date.now();
  return [
    {
      id: 'notif_chat_live',
      title: 'Chat du groupe disponible',
      message: 'Discutez en direct avec les autres joueurs depuis l’onglet Chat.',
      createdAt: now,
      category: 'platform',
      read: false,
      actionTab: 'chat',
    },
    {
      id: 'notif_catalog_games',
      title: '8 jeux d’arcade disponibles',
      message: 'Le Phare, Marée Vive, Blocs, 2048, Snake, Casse-Briques, Vol Stellaire et Jump Cosmos vous attendent.',
      createdAt: now - 1000 * 60 * 5,
      category: 'game',
      read: false,
      actionTab: 'jeu',
    },
    {
      id: 'notif_weekly_ranking',
      title: 'Classement hebdomadaire',
      message: 'Consultez votre position de la semaine dans Mon compte.',
      createdAt: now - 1000 * 60 * 15,
      category: 'ranking',
      read: false,
      actionTab: 'compte',
      actionAccountSubTab: 'classement',
    },
  ];
}

function saveNotifications(list: PlatformNotification[]): void {
  try {
    window.localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(list.slice(0, MAX_NOTIFICATIONS)));
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function loadNotifications(): PlatformNotification[] {
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) {
      const seeded = buildInitialNotifications();
      saveNotifications(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PlatformNotification =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.message === 'string' &&
        typeof item.createdAt === 'number' &&
        typeof item.read === 'boolean',
    );
  } catch {
    return [];
  }
}

export function pushNotification(
  input: Omit<PlatformNotification, 'id' | 'createdAt' | 'read'>,
): PlatformNotification[] {
  const existing = loadNotifications();
  if (!isNotificationsEnabled()) return existing;
  const next: PlatformNotification[] = [
    {
      ...input,
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
      read: false,
    },
    ...existing,
  ].slice(0, MAX_NOTIFICATIONS);
  saveNotifications(next);
  return next;
}

export function markNotificationRead(id: string): PlatformNotification[] {
  const next = loadNotifications().map((n) => (n.id === id ? { ...n, read: true } : n));
  saveNotifications(next);
  return next;
}

export function markAllNotificationsRead(): PlatformNotification[] {
  const next = loadNotifications().map((n) => ({ ...n, read: true }));
  saveNotifications(next);
  return next;
}

export function clearAllNotifications(): PlatformNotification[] {
  saveNotifications([]);
  return [];
}
