import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { registerCloudAdEventHandler, setSharedCloudAdsPool } from '../ads/adStore';
import {
  getRandomAvatarId,
  PROFILE_AVATARS,
  saveSelectedAvatarId,
  type ProfileAvatarId,
} from '../game/profileAvatars';
import { loadSaveStats, persistSaveStats } from '../game/storage';
import { isAdminAccount } from '../lib/admin';
import {
  attachPendingReferralIfNeeded,
  fetchActiveCloudAds,
  fetchMyProfile,
  recordCloudAdEvent,
  signInWithEmail,
  signOutSupabase,
  signUpWithEmail,
  type CloudProfile,
} from '../lib/supabaseService';

interface RegisterParams {
  email: string;
  password: string;
  username: string;
  avatarId?: ProfileAvatarId;
  pendingRefCode?: string;
}

interface LoginParams {
  email: string;
  password: string;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: CloudProfile | null;
  isAdmin: boolean;
  refreshProfile: () => Promise<void>;
  registerWithEmail: (params: RegisterParams) => Promise<{ error: string | null; needsEmailConfirm?: boolean }>;
  loginWithEmail: (params: LoginParams) => Promise<{ error: string | null }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  configured: false,
  loading: false,
  session: null,
  user: null,
  profile: null,
  isAdmin: false,
  refreshProfile: async () => {},
  registerWithEmail: async () => ({ error: 'Supabase non configuré.' }),
  loginWithEmail: async () => ({ error: 'Supabase non configuré.' }),
  logout: async () => {},
});

function syncLocalIdentityFromProfile(profile: CloudProfile | null): void {
  if (!profile) return;
  if (profile.avatar_id && PROFILE_AVATARS.some((a) => a.id === profile.avatar_id)) {
    saveSelectedAvatarId(profile.avatar_id as ProfileAvatarId);
  }
  if (profile.display_name) {
    const latest = loadSaveStats();
    if (latest.playerName !== profile.display_name) {
      persistSaveStats({ ...latest, playerName: profile.display_name });
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<CloudProfile | null>(null);

  const loadProfileForUser = useCallback(async (userId: string) => {
    await attachPendingReferralIfNeeded();
    const fetched = await fetchMyProfile(userId);
    setProfile(fetched);
    syncLocalIdentityFromProfile(fetched);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return;
    const fetched = await fetchMyProfile(session.user.id);
    if (fetched) {
      setProfile(fetched);
      syncLocalIdentityFromProfile(fetched);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase) {
      registerCloudAdEventHandler(null);
      setLoading(false);
      return;
    }

    registerCloudAdEventHandler(recordCloudAdEvent);
    let active = true;

    void fetchActiveCloudAds().then((activeAds) => {
      if (active) setSharedCloudAdsPool(activeAds);
    });

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        setSession(data.session);
        if (data.session?.user?.id) {
          await loadProfileForUser(data.session.user.id);
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user?.id) {
        void loadProfileForUser(nextSession.user.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      registerCloudAdEventHandler(null);
      sub.subscription.unsubscribe();
    };
  }, [loadProfileForUser]);

  const registerWithEmail = useCallback(async (params: RegisterParams) => {
    const chosenAvatar = params.avatarId ?? getRandomAvatarId();
    const result = await signUpWithEmail({
      email: params.email,
      password: params.password,
      username: params.username,
      avatarId: chosenAvatar,
      pendingRefCode: params.pendingRefCode,
    });
    if (!result.error && !result.needsEmailConfirm) {
      saveSelectedAvatarId(chosenAvatar);
      const latest = loadSaveStats();
      const cleanedName = params.username.trim().replace(/\s+/g, ' ').slice(0, 18);
      if (cleanedName) {
        persistSaveStats({ ...latest, playerName: cleanedName });
      }
    }
    return result;
  }, []);

  const loginWithEmail = useCallback(async (params: LoginParams) => {
    return signInWithEmail(params);
  }, []);

  const logout = useCallback(async () => {
    await signOutSupabase();
    setSession(null);
    setProfile(null);
  }, []);

  const user = session?.user ?? null;
  const isAdmin = isAdminAccount({
    email: user?.email,
    emailConfirmedAt: user?.email_confirmed_at,
    isAdminFlag: profile?.is_admin,
  });

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        session,
        user,
        profile,
        isAdmin,
        refreshProfile,
        registerWithEmail,
        loginWithEmail,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
