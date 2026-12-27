import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, LogIn, Mail, Sparkles, User, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isValidReferralCode, normalizeReferralCode } from '../game/referralStore';
import { DEFAULT_AVATAR_ID } from '../game/profileAvatars';
import { getPendingReferralCode, savePendingReferralCode } from '../lib/supabaseService';

interface AuthCardProps {
  compact?: boolean;
  authPromptNonce?: number;
}

type AuthMode = 'register' | 'login';

export function AuthCard({ compact = false, authPromptNonce = 0 }: AuthCardProps) {
  const { registerWithEmail, loginWithEmail } = useAuth();
  const [mode, setMode] = useState<AuthMode>(() => (authPromptNonce > 0 ? 'login' : 'register'));
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [refInput, setRefInput] = useState<string>(() => getPendingReferralCode() ?? '');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (authPromptNonce <= 0) return;
    setMode('login');
    setErrorMsg(null);
    setHighlighted(true);
    const frame = window.requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const emailInput = cardRef.current?.querySelector<HTMLInputElement>('input[type="email"]');
      emailInput?.focus({ preventScroll: true });
    });
    const timer = window.setTimeout(() => setHighlighted(false), 1400);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [authPromptNonce]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Veuillez saisir une adresse e-mail valide.');
      return;
    }

    if (mode === 'register') {
      const cleanName = username.trim().replace(/\s+/g, ' ').slice(0, 18);
      if (cleanName.length < 2) {
        setErrorMsg('Le nom d’utilisateur doit contenir au moins 2 caractères.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Le mot de passe doit contenir au moins 6 caractères.');
        return;
      }

      const cleanedRef = normalizeReferralCode(refInput);
      if (cleanedRef) {
        if (!isValidReferralCode(cleanedRef)) {
          setErrorMsg('Format de code invalide (ex. EA-2408).');
          return;
        }
        savePendingReferralCode(cleanedRef);
      }

      setBusy(true);
      const { error } = await registerWithEmail({
        email: cleanEmail,
        password,
        username: cleanName,
        avatarId: DEFAULT_AVATAR_ID,
        pendingRefCode: cleanedRef || undefined,
      });
      if (error) {
        setErrorMsg(error);
      }
      setBusy(false);
      return;
    }

    if (!password) {
      setErrorMsg('Veuillez saisir votre mot de passe.');
      return;
    }

    setBusy(true);
    const { error } = await loginWithEmail({
      email: cleanEmail,
      password,
    });
    if (error) {
      setErrorMsg(error);
    }
    setBusy(false);
  };

  return (
    <section
      ref={cardRef}
      className={`rounded-2xl border bg-gradient-to-br from-[#F2B84B]/12 via-[#081224]/92 to-[#38BDF8]/10 transition-all duration-300 ${
        highlighted
          ? 'border-[#F2B84B] ring-2 ring-[#F2B84B]/55 shadow-lg shadow-[#F2B84B]/20'
          : 'border-[#F2B84B]/30'
      } ${
        compact ? 'p-4 space-y-3.5' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="font-editorial text-lg sm:text-xl font-bold text-[#FAF8F4]">
            {mode === 'register' ? 'Créer un' : 'Se'}{' '}
            <span className="font-script font-bold text-[1.15em] text-grad-sunset pr-0.5">
              {mode === 'register' ? 'compte' : 'connecter'}
            </span>
          </h2>
          <p className="text-xs text-[#CBD6DE] leading-relaxed">
            {mode === 'register'
              ? 'Inscription instantanée par e-mail, sans confirmation.'
              : 'Retrouvez vos Cosmos, vos scores et le chat en direct.'}
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-[#050C18] p-0.5 border border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'bg-[#F2B84B] text-[#0A1826]'
                : 'text-[#9BB0BE] hover:text-[#FAF8F4]'
            }`}
          >
            Inscription
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-[#F2B84B] text-[#0A1826]'
                : 'text-[#9BB0BE] hover:text-[#FAF8F4]'
            }`}
          >
            Connexion
          </button>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3" noValidate>
        {mode === 'register' && (
          <div className="space-y-1">
            <label
              htmlFor="auth-username"
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9BB0BE]"
            >
              <User className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
              <span>Nom d’utilisateur</span>
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="nickname"
              maxLength={18}
              value={username}
              placeholder="Ex. CapitaineAlex"
              onChange={(e) => {
                setUsername(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#050C18] px-3.5 text-sm text-[#FAF8F4] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F2B84B]"
            />
          </div>
        )}

        <div className="space-y-1">
          <label
            htmlFor="auth-email"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9BB0BE]"
          >
            <Mail className="w-3.5 h-3.5 text-[#F2B84B]" aria-hidden="true" />
            <span>Adresse e-mail</span>
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            placeholder="vous@exemple.com"
            onChange={(e) => {
              setEmail(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#050C18] px-3.5 text-sm text-[#FAF8F4] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F2B84B]"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="auth-password"
            className="block text-[11px] font-medium text-[#9BB0BE]"
          >
            Mot de passe {mode === 'register' ? '(6 caractères minimum)' : ''}
          </label>
          <div className="relative">
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              placeholder="••••••••"
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#050C18] pl-3.5 pr-11 text-sm text-[#FAF8F4] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F2B84B]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              className="absolute inset-y-0 right-1 flex w-9 items-center justify-center rounded-lg text-[#9BB0BE] hover:text-[#FAF8F4] transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mode === 'register' && (
          <>
            <div className="space-y-1">
              <label
                htmlFor="pre-signup-ref-code"
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9BB0BE]"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#F2B84B]" aria-hidden="true" />
                <span>Code de parrainage (optionnel)</span>
              </label>
              <input
                id="pre-signup-ref-code"
                type="text"
                maxLength={10}
                value={refInput}
                placeholder="Ex. EA-2408"
                onChange={(e) => {
                  setRefInput(e.target.value.toUpperCase());
                  if (errorMsg) setErrorMsg(null);
                }}
                className="w-full min-h-[40px] rounded-xl border border-white/15 bg-[#050C18] px-3.5 font-mono-tabular text-sm text-[#FAF8F4] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F2B84B]"
              />
            </div>

            <p className="inline-flex items-center gap-1.5 text-[11px] text-[#9BB0BE]">
              <Sparkles className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" aria-hidden="true" />
              <span>Vous démarrez avec le profil original Phare Originel (d’autres à débloquer dans Skins).</span>
            </p>
          </>
        )}

        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-[#FB7185]">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F2B84B] px-4 text-sm font-bold text-[#0A1826] hover:bg-[#F7C766] active:scale-[0.99] disabled:opacity-60 transition-all"
        >
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
          ) : mode === 'register' ? (
            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {busy
              ? mode === 'register'
                ? 'Création du compte…'
                : 'Connexion…'
              : mode === 'register'
                ? 'Créer mon compte'
                : 'Se connecter'}
          </span>
        </button>
      </form>
    </section>
  );
}
