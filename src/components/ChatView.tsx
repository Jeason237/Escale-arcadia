import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, Ban, ExternalLink, MessageCircle, Send } from 'lucide-react';
import {
  AD_BUTTON_META,
  getActiveAdsPool,
  recordAdClick,
  recordAdView,
  setSharedCloudAdsPool,
  type PromotedAd,
} from '../ads/adStore';
import { useAuth } from '../contexts/AuthContext';
import { getProfileAvatarById, type ProfileAvatarId } from '../game/profileAvatars';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchActiveCloudAds } from '../lib/supabaseService';
import { PlayerProfileModal, type NetworkPlayerSeed } from './PlayerProfileModal';

export interface GroupChatMessage {
  id: string;
  userId?: string;
  clientMsgId?: string;
  authorName: string;
  authorCode: string;
  authorAvatar?: string;
  text: string;
  createdAt: number;
}

interface ChatViewProps {
  playerName: string;
  userCode: string;
  avatarId: ProfileAvatarId;
  isActive?: boolean;
  onOpenAuth?: () => void;
}

type ServerChatEvent =
  | { type: 'chat:init'; messages: GroupChatMessage[]; onlineCount: number }
  | { type: 'chat:message'; message: GroupChatMessage }
  | { type: 'chat:presence'; onlineCount: number }
  | { type: 'chat:pong'; onlineCount?: number }
  | { type: 'chat:error'; message: string };

const MAX_MESSAGE_LENGTH = 300;
const MAX_LOCAL_HISTORY = 100;
const CHAT_CACHE_KEY = 'escale_chat_cache_v1';

function formatTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

function makeClientMsgId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadCachedMessages(): GroupChatMessage[] {
  try {
    const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is GroupChatMessage =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.authorName === 'string' &&
          typeof item.authorCode === 'string' &&
          typeof item.text === 'string' &&
          typeof item.createdAt === 'number',
      )
      .slice(-MAX_LOCAL_HISTORY);
  } catch {
    return [];
  }
}

function saveCachedMessages(messages: GroupChatMessage[]): void {
  try {
    window.localStorage.setItem(CHAT_CACHE_KEY, JSON.stringify(messages.slice(-MAX_LOCAL_HISTORY)));
  } catch {
    // ignore storage errors
  }
}

function mergeUniqueMessages(
  existing: GroupChatMessage[],
  incoming: GroupChatMessage[],
): GroupChatMessage[] {
  const seenIds = new Set<string>();
  const merged: GroupChatMessage[] = [];

  for (const item of [...existing, ...incoming]) {
    if (!item || typeof item.id !== 'string' || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    merged.push(item);
  }

  merged.sort((a, b) => a.createdAt - b.createdAt);
  return merged.slice(-MAX_LOCAL_HISTORY);
}

export function ChatView({ playerName, userCode, avatarId, isActive = true, onOpenAuth }: ChatViewProps) {
  const { user, profile, isAdmin } = useAuth();
  const requiresAuth = isSupabaseConfigured && !user;
  const initialCachedRef = useRef<GroupChatMessage[]>(requiresAuth ? [] : loadCachedMessages());
  const [messages, setMessages] = useState<GroupChatMessage[]>(initialCachedRef.current);
  const [hasSynced, setHasSynced] = useState<boolean>(initialCachedRef.current.length > 0);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [connected, setConnected] = useState<boolean>(false);
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showJumpButton, setShowJumpButton] = useState<boolean>(false);
  const [activeAds, setActiveAds] = useState<PromotedAd[]>(() => getActiveAdsPool());
  const [selectedPlayer, setSelectedPlayer] = useState<NetworkPlayerSeed | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const reconnectAttemptRef = useRef<number>(0);
  const errorTimerRef = useRef<number | null>(null);
  const recordedAdSlotsRef = useRef<Set<string>>(new Set());

  const isChatBanned = Boolean(profile?.is_chat_banned && !isAdmin);

  useEffect(() => {
    if (!isActive) return;
    setActiveAds(getActiveAdsPool());
    if (isSupabaseConfigured) {
      let cancelled = false;
      void fetchActiveCloudAds().then((pool) => {
        if (cancelled) return;
        setSharedCloudAdsPool(pool);
        setActiveAds(getActiveAdsPool());
      });
      return () => {
        cancelled = true;
      };
    }
  }, [isActive]);

  // Record one view per 10-message sponsored slot rendered for non-admin viewers
  useEffect(() => {
    if (!isActive || isAdmin || activeAds.length === 0) return;
    const totalSlots = Math.floor(messages.length / 10);
    for (let slot = 0; slot < totalSlots; slot++) {
      const ad = activeAds[slot % activeAds.length];
      if (!ad) continue;
      const key = `${slot}:${ad.id}`;
      if (!recordedAdSlotsRef.current.has(key)) {
        recordedAdSlotsRef.current.add(key);
        recordAdView(ad.id);
      }
    }
  }, [messages.length, activeAds, isActive, isAdmin]);

  const showError = useCallback((msg: string) => {
    setErrorBanner(msg);
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      setErrorBanner(null);
      errorTimerRef.current = null;
    }, 3500);
  }, []);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
    isNearBottomRef.current = true;
    setShowJumpButton(false);
  }, []);

  // Scroll to newest messages immediately whenever the user switches onto the Chat tab
  useEffect(() => {
    if (!isActive) return;
    if (isNearBottomRef.current) {
      window.requestAnimationFrame(() => scrollToBottom(false));
    }
  }, [isActive, scrollToBottom]);

  // Keep localStorage cache fresh so messages appear instantaneously on re-entry
  useEffect(() => {
    if (!requiresAuth && messages.length > 0) {
      saveCachedMessages(messages);
    }
  }, [messages, requiresAuth]);

  // Supabase Realtime chat mode (Vercel-compatible, replaces persistent WebSocket)
  useEffect(() => {
    const sb = supabase;
    if (!isSupabaseConfigured || !sb || !user) return;
    let cancelled = false;

    const mapRow = (row: {
      id: string;
      user_id?: string | null;
      author_name: string;
      author_code: string;
      author_avatar?: string | null;
      text: string;
      created_at: string;
    }): GroupChatMessage => ({
      id: row.id,
      userId: row.user_id ?? undefined,
      authorName: row.author_name,
      authorCode: row.author_code,
      authorAvatar: row.author_avatar ?? 'origin',
      text: row.text,
      createdAt: new Date(row.created_at).getTime() || Date.now(),
    });

    sb
      .from('chat_messages')
      .select('id, user_id, author_name, author_code, author_avatar, text, created_at')
      .order('created_at', { ascending: false })
      .limit(MAX_LOCAL_HISTORY)
      .then(({ data }) => {
        if (cancelled) return;
        if (Array.isArray(data)) {
          setMessages(mergeUniqueMessages([], data.map(mapRow)));
        }
        setHasSynced(true);
      });

    const channel = sb
      .channel('escale-group-chat', {
        config: { presence: { key: userCode } },
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          const row = payload.new as {
            id: string;
            user_id?: string | null;
            author_name: string;
            author_code: string;
            author_avatar?: string | null;
            text: string;
            created_at: string;
          };
          const msg = mapRow(row);
          const shouldScroll = isNearBottomRef.current || msg.authorCode === userCode;
          setMessages((prev) => mergeUniqueMessages(prev, [msg]));
          setHasSynced(true);
          if (shouldScroll) {
            window.requestAnimationFrame(() => scrollToBottom(true));
          } else {
            setShowJumpButton(true);
          }
        },
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineCount(Math.max(1, Object.keys(state).length));
      })
      .subscribe((status) => {
        if (cancelled) return;
        if (status === 'SUBSCRIBED') {
          setConnected(true);
          setReconnecting(false);
          void channel.track({ code: userCode });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnected(false);
          setReconnecting(true);
        }
      });

    return () => {
      cancelled = true;
      void sb.removeChannel(channel);
    };
  }, [scrollToBottom, userCode, user]);

  // Fallback: Load initial snapshot over HTTP when Supabase is not configured yet
  useEffect(() => {
    if (isSupabaseConfigured) return;
    let cancelled = false;
    fetch('/api/chat/messages', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { messages?: GroupChatMessage[]; onlineCount?: number } | null) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.messages)) {
          setMessages((prev) => mergeUniqueMessages(prev, data.messages!));
        }
        if (typeof data.onlineCount === 'number' && data.onlineCount > 0) {
          setOnlineCount(data.onlineCount);
        }
        setHasSynced(true);
      })
      .catch(() => {
        // WebSocket handles live sync
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fallback: Real-time WebSocket connection when Supabase is not configured yet
  useEffect(() => {
    if (isSupabaseConfigured) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;

    const connect = () => {
      if (disposed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/chat`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setConnected(false);
        setReconnecting(true);
        const delay = Math.min(6000, 800 * Math.pow(1.6, reconnectAttemptRef.current++));
        reconnectTimer = window.setTimeout(connect, delay);
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnected(true);
        setReconnecting(false);

        if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
        heartbeatTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'chat:ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        let parsed: ServerChatEvent;
        try {
          parsed = JSON.parse(String(event.data)) as ServerChatEvent;
        } catch {
          return;
        }

        if (parsed.type === 'chat:init') {
          setMessages((prev) => mergeUniqueMessages(prev, parsed.messages || []));
          if (typeof parsed.onlineCount === 'number') {
            setOnlineCount(Math.max(1, parsed.onlineCount));
          }
          setHasSynced(true);
          if (isNearBottomRef.current) {
            window.requestAnimationFrame(() => scrollToBottom(false));
          }
        } else if (parsed.type === 'chat:message' && parsed.message) {
          const shouldScroll =
            isNearBottomRef.current || parsed.message.authorCode === userCode;
          setMessages((prev) => mergeUniqueMessages(prev, [parsed.message]));
          setHasSynced(true);
          if (shouldScroll) {
            window.requestAnimationFrame(() => scrollToBottom(true));
          } else {
            setShowJumpButton(true);
          }
        } else if (parsed.type === 'chat:presence') {
          if (typeof parsed.onlineCount === 'number') {
            setOnlineCount(Math.max(1, parsed.onlineCount));
          }
        } else if (parsed.type === 'chat:error' && parsed.message) {
          showError(parsed.message);
        }
      };

      ws.onclose = () => {
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (disposed) return;
        setConnected(false);
        setReconnecting(true);
        const delay = Math.min(6000, 800 * Math.pow(1.6, reconnectAttemptRef.current++));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose handles reconnect cleanly
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (errorTimerRef.current !== null) window.clearTimeout(errorTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [scrollToBottom, showError, userCode]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setShowJumpButton(false);
    }
  };

  const handleSend = async () => {
    if (isChatBanned) {
      showError('Votre compte est suspendu du chat.');
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed) return;

    if (isSupabaseConfigured && supabase) {
      if (!user) {
        showError('Connectez-vous pour envoyer un message.');
        return;
      }
      const { error } = await supabase.from('chat_messages').insert({
        user_id: user.id,
        author_name: playerName.trim().slice(0, 18) || 'Joueur',
        author_code: userCode,
        author_avatar: avatarId,
        text: trimmed.slice(0, MAX_MESSAGE_LENGTH),
      });
      if (error) {
        showError(
          error.message.toLowerCase().includes('row-level security')
            ? 'Envoi bloqué : votre compte est suspendu du chat.'
            : 'Impossible d’envoyer le message pour le moment.',
        );
        return;
      }
      setDraft('');
      inputRef.current?.focus();
      return;
    }

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      showError('Connexion en cours, réessayez dans un instant.');
      return;
    }

    const payload = {
      type: 'chat:send',
      clientMsgId: makeClientMsgId(),
      authorName: playerName.trim().slice(0, 18) || 'Joueur',
      authorCode: userCode,
      authorAvatar: avatarId,
      text: trimmed.slice(0, MAX_MESSAGE_LENGTH),
    };

    try {
      ws.send(JSON.stringify(payload));
      setDraft('');
      inputRef.current?.focus();
    } catch {
      showError('Impossible d’envoyer le message pour le moment.');
    }
  };

  if (requiresAuth) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#FAF8F4] leading-tight">
            Chat du{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-sunset pr-1">
              groupe
            </span>
          </h1>
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#081224]/85 px-6 py-8 text-center space-y-4">
            <MessageCircle className="mx-auto h-9 w-9 text-[#7DD3FC]/80" aria-hidden="true" />
            <div className="space-y-1.5">
              <h2 className="font-editorial text-xl font-bold text-[#FAF8F4]">
                Chat réservé aux membres
              </h2>
              <p className="text-xs text-[#9BB0BE] leading-relaxed">
                Connectez-vous ou créez un compte pour lire les messages et discuter avec la communauté d’Escale Arcadia.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth?.()}
              className="w-full min-h-[42px] rounded-xl bg-[#F2B84B] px-5 text-sm font-bold text-[#0A1826] hover:bg-[#F7C766] transition-colors"
            >
              Se connecter / S’inscrire
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact Group Chat Header — title + online count only */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#FAF8F4] leading-tight">
          Chat du{' '}
          <span className="font-script font-bold text-[1.15em] text-grad-sunset pr-1">
            groupe
          </span>
        </h1>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#081224]/85 px-2.5 py-1 text-xs font-mono-tabular text-[#D9E4EA] shrink-0">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${connected ? 'bg-[#34D399]' : 'bg-[#F2B84B]'}`}
          />
          <span>{onlineCount} en ligne</span>
        </div>
      </div>

      {/* Transient reconnection or validation warning */}
      {(reconnecting || errorBanner) && (
        <div className="mt-2.5 rounded-xl border border-[#F2B84B]/30 bg-[#F2B84B]/10 px-3.5 py-2 text-xs text-[#FDE68A] shrink-0">
          {errorBanner ?? 'Reconnexion au chat du groupe…'}
        </div>
      )}

      {/* Scrollable Message Feed */}
      <div className="relative flex-1 min-h-0 mt-3">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto no-scrollbar space-y-2.5 pr-0.5 pb-2"
        >
          {messages.length === 0 ? (
            hasSynced ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-2xl border border-white/8 bg-[#081224]/60 px-6 text-center">
                <MessageCircle className="h-8 w-8 text-[#7DD3FC]/70" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-[#FAF8F4]">
                  Le salon du groupe est prêt
                </p>
                <p className="mt-1 max-w-xs text-xs text-[#8EA5B7]">
                  Envoyez un message ci-dessous pour discuter avec tous les joueurs d’Escale Arcadia.
                </p>
              </div>
            ) : (
              <div className="space-y-3 py-2" aria-label="Chargement des messages">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className={`flex items-end gap-2 ${idx % 2 === 1 ? 'justify-end' : 'justify-start'}`}
                  >
                    {idx % 2 === 0 && (
                      <div className="h-7 w-7 shrink-0 rounded-lg bg-white/[0.06] animate-pulse" />
                    )}
                    <div
                      className={`h-14 rounded-2xl border border-white/8 bg-[#081224]/75 animate-pulse ${
                        idx % 2 === 1 ? 'w-48 sm:w-64' : 'w-56 sm:w-72'
                      }`}
                    />
                  </div>
                ))}
              </div>
            )
          ) : (
            messages.map((msg, idx) => {
              const isOwn = msg.authorCode === userCode;
              const avatar = getProfileAvatarById(isOwn ? avatarId : msg.authorAvatar ?? 'origin');
              const openAuthorProfile = () =>
                setSelectedPlayer({
                  userId: msg.userId ?? (isOwn ? user?.id : undefined),
                  userCode: msg.authorCode,
                  displayName: msg.authorName,
                  avatarId: isOwn ? avatarId : msg.authorAvatar ?? 'origin',
                });

              const showAutoAd =
                !isAdmin && activeAds.length > 0 && (idx + 1) % 10 === 0;
              const adSlotIdx = Math.floor(idx / 10);
              const autoAd = showAutoAd
                ? activeAds[adSlotIdx % activeAds.length] ?? activeAds[0]
                : null;

              return (
                <Fragment key={msg.id}>
                  <div
                    className={`flex items-end gap-2 ${isOwn ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isOwn && (
                      <button
                        type="button"
                        onClick={openAuthorProfile}
                        aria-label={`Voir le profil de ${msg.authorName}`}
                        className="shrink-0 mb-0.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD3FC]"
                      >
                        <img
                          src={avatar.src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-7 w-7 rounded-lg object-cover border border-white/12 hover:border-[#7DD3FC]/70 transition-colors"
                        />
                      </button>
                    )}
                    <div
                      className={`max-w-[82%] sm:max-w-[72%] rounded-2xl border px-3.5 py-2.5 ${
                        isOwn
                          ? 'bg-[#F2B84B]/16 border-[#F2B84B]/35 text-[#FAF8F4] rounded-br-md'
                          : 'bg-[#081224]/92 border-white/10 text-[#E2E8F0] rounded-bl-md'
                      }`}
                    >
                      <div className="flex items-baseline gap-2 text-[11px] leading-none">
                        <button
                          type="button"
                          onClick={openAuthorProfile}
                          className={`font-semibold truncate max-w-[140px] hover:underline text-left ${
                            isOwn ? 'text-[#F2B84B]' : 'text-[#7DD3FC]'
                          }`}
                        >
                          {isOwn ? `${msg.authorName} (vous)` : msg.authorName}
                        </button>
                        <button
                          type="button"
                          onClick={openAuthorProfile}
                          className="font-mono-tabular text-[10px] text-[#7E95A8] hover:text-[#CBD6DE] shrink-0"
                        >
                          {msg.authorCode}
                        </button>
                        <span className="font-mono-tabular text-[10px] text-[#7E95A8] ml-auto shrink-0">
                          {formatTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] sm:text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
                        {msg.text}
                      </p>
                    </div>
                    {isOwn && (
                      <button
                        type="button"
                        onClick={openAuthorProfile}
                        aria-label="Voir votre profil réseau"
                        className="shrink-0 mb-0.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B84B]"
                      >
                        <img
                          src={avatar.src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-7 w-7 rounded-lg object-cover border border-[#F2B84B]/45 hover:border-[#F2B84B] transition-colors"
                        />
                      </button>
                    )}
                  </div>

                  {/* Automatic sponsored ad inserted every 10 messages — CTA button only */}
                  {autoAd && (
                    <aside
                      aria-label="Annonce sponsorisée"
                      className="my-2 rounded-2xl border border-[#F2B84B]/30 bg-gradient-to-br from-[#0E1E36]/95 to-[#071121]/98 p-3.5 shadow-md shadow-black/35 space-y-2.5"
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={autoAd.imageDataUrl}
                          alt={autoAd.description.slice(0, 60)}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 shrink-0 rounded-xl object-cover border border-white/12 bg-[#040B16]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#F2B84B]">
                            Sponsorisé
                          </span>
                          <p className="text-xs text-[#E2E8F0] leading-snug line-clamp-2 break-words">
                            {autoAd.description}
                          </p>
                        </div>
                      </div>
                      <a
                        href={autoAd.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordAdClick(autoAd.id)}
                        className="w-full inline-flex items-center justify-center gap-2 min-h-[38px] px-4 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors"
                      >
                        <span>{AD_BUTTON_META[autoAd.buttonType].ctaText}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </aside>
                  )}
                </Fragment>
              );
            })
          )}
        </div>

        {showJumpButton && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-xl border border-[#F2B84B]/40 bg-[#081224]/95 px-3 py-1.5 text-xs font-semibold text-[#F2B84B] shadow-lg shadow-black/45 hover:bg-[#0D2032] transition-colors"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bas</span>
          </button>
        )}
      </div>

      {/* Group Message Composer */}
      {isSupabaseConfigured && !user ? (
        <div className="mt-2.5 shrink-0 rounded-2xl border border-white/12 bg-[#081224]/94 p-3 flex items-center justify-between gap-3">
          <p className="text-xs text-[#CBD6DE] leading-snug">
            Connectez-vous ou créez un compte pour participer au chat.
          </p>
          <button
            type="button"
            onClick={() => onOpenAuth?.()}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs font-bold hover:bg-[#F7C766] transition-colors whitespace-nowrap shrink-0"
          >
            Connexion
          </button>
        </div>
      ) : isChatBanned ? (
        <div className="mt-2.5 shrink-0 rounded-2xl border border-[#FB7185]/40 bg-[#FB7185]/12 p-3 flex items-center gap-2.5 text-xs text-[#FDA4AF]">
          <Ban className="w-4 h-4 shrink-0 text-[#FB7185]" aria-hidden="true" />
          <span>Votre compte a été suspendu du chat par un administrateur.</span>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="mt-2.5 shrink-0"
        >
          <div className="flex items-center gap-2 rounded-2xl border border-white/12 bg-[#081224]/94 p-1.5 shadow-lg shadow-black/30 focus-within:border-[#F2B84B]/55">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              maxLength={MAX_MESSAGE_LENGTH}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Envoyer un message à tout le monde…"
              aria-label="Message pour le chat du groupe"
              className="flex-1 min-w-0 min-h-[42px] bg-transparent px-3 text-sm text-[#FAF8F4] placeholder:text-[#7E95A8] focus:outline-none select-text"
            />

            {draft.length > 220 && (
              <span className="font-mono-tabular text-[11px] text-[#9BB0BE] pr-1 shrink-0">
                {MAX_MESSAGE_LENGTH - draft.length}
              </span>
            )}

            <button
              type="submit"
              disabled={!draft.trim() || !connected}
              aria-label="Envoyer le message"
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs sm:text-sm font-bold hover:bg-[#F7C766] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition-all shrink-0"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Envoyer</span>
            </button>
          </div>
        </form>
      )}

      <PlayerProfileModal
        player={selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
      />
    </div>
  );
}
