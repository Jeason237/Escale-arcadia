import { createPortal } from 'react-dom';
import { Bell, CheckCheck, Gamepad2, Megaphone, MessageCircle, Trash2, Trophy, X } from 'lucide-react';
import type { NotificationCategory, PlatformNotification } from '../game/notificationsStore';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
  notifications: PlatformNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onNavigate: (item: PlatformNotification) => void;
}

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'ad':
      return { Icon: Megaphone, color: 'text-[#38BDF8] bg-[#38BDF8]/12' };
    case 'ranking':
      return { Icon: Trophy, color: 'text-[#F2B84B] bg-[#F2B84B]/12' };
    case 'game':
      return { Icon: Gamepad2, color: 'text-[#FB923C] bg-[#FB923C]/12' };
    default:
      return { Icon: MessageCircle, color: 'text-[#34D399] bg-[#34D399]/12' };
  }
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'À l’instant';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `Il y a ${diffHour} h`;
  const diffDay = Math.floor(diffHour / 24);
  return `Il y a ${diffDay} j`;
}

export function NotificationsModal({
  open,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClearAll,
  onNavigate,
}: NotificationsModalProps) {
  if (!open || typeof document === 'undefined') return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 sm:p-6 bg-[#040914]/88 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[82dvh] overflow-hidden rounded-2xl border border-white/14 bg-[#091326] text-[#F4F1EA] shadow-2xl shadow-black/65 flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 text-[#F2B84B] shrink-0" aria-hidden="true" />
            <h2
              id="notifications-modal-title"
              className="font-editorial text-lg font-bold text-[#FAF8F4] truncate"
            >
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="font-mono-tabular text-[11px] font-bold text-[#F2B84B]">
                ({unreadCount})
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-white/8 text-[11px] font-semibold text-[#7DD3FC] hover:bg-white/14 transition-colors"
                title="Tout marquer comme lu"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tout lire</span>
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                aria-label="Effacer les notifications"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-[#9BB0BE] hover:bg-white/16 hover:text-[#FB7185] transition-colors"
                title="Tout effacer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-[#F4F1EA] hover:bg-white/18 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto no-scrollbar divide-y divide-white/8">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Bell className="w-8 h-8 text-[#7E95A8]/65" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-[#FAF8F4]">
                Aucune notification
              </p>
              <p className="mt-1 text-xs text-[#8EA5B7]">
                Vos alertes et nouveautés apparaîtront ici.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const { Icon, color } = getCategoryIcon(item.category);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onMarkRead(item.id);
                    if (item.actionTab) {
                      onNavigate(item);
                    }
                  }}
                  className={`w-full flex items-start gap-3 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-white/[0.04] ${
                    item.read ? 'opacity-75' : 'bg-[#F2B84B]/[0.04]'
                  }`}
                >
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${color}`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-[#FAF8F4] truncate">
                        {item.title}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-[#7E95A8] shrink-0">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#B6C7D4]">
                      {item.message}
                    </p>
                  </div>

                  {!item.read && (
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-2 w-2 rounded-full bg-[#F2B84B] shrink-0"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
