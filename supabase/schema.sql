-- ============================================================================
-- Escale Arcadia — Supabase PostgreSQL Schema (Vercel-ready)
-- Copy & run this entire file in Supabase Dashboard → SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper: current ISO week key (e.g. '2026-W52')
CREATE OR REPLACE FUNCTION public.current_iso_week_key()
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW');
$$;

-- Helper: generate unique EA-XXXXXX code
CREATE OR REPLACE FUNCTION public.generate_user_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT;
  v_exists BOOLEAN;
BEGIN
  LOOP
    v_code := 'EA-' || lpad((1000 + floor(random() * 900000))::int::text, 6, '0');
    SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_code;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_code TEXT NOT NULL UNIQUE CHECK (user_code ~ '^EA-\d{4,6}$'),
  display_name TEXT NOT NULL DEFAULT 'Joueur' CHECK (char_length(display_name) BETWEEN 1 AND 18),
  avatar_id TEXT NOT NULL DEFAULT 'origin' CHECK (avatar_id ~ '^[a-z0-9_-]{1,24}$'),
  cosmos_balance INTEGER NOT NULL DEFAULT 0 CHECK (cosmos_balance >= 0),
  total_xp INTEGER NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  weekly_xp INTEGER NOT NULL DEFAULT 0 CHECK (weekly_xp >= 0),
  week_key TEXT NOT NULL DEFAULT public.current_iso_week_key(),
  referred_by_code TEXT CHECK (referred_by_code IS NULL OR referred_by_code ~ '^EA-\d{4,6}$'),
  referred_at TIMESTAMPTZ,
  is_admin BOOLEAN NOT NULL DEFAULT false,
  unlocked_skins TEXT[] NOT NULL DEFAULT ARRAY['classique']::text[],
  selected_skin TEXT NOT NULL DEFAULT 'classique',
  unlocked_avatars TEXT[] NOT NULL DEFAULT ARRAY['origin']::text[],
  is_chat_banned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe idempotent migration for existing databases
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS unlocked_skins TEXT[] NOT NULL DEFAULT ARRAY['classique']::text[];
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS selected_skin TEXT NOT NULL DEFAULT 'classique';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS unlocked_avatars TEXT[] NOT NULL DEFAULT ARRAY['origin']::text[];
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_chat_banned BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.profiles ALTER COLUMN avatar_id SET DEFAULT 'origin';

-- Helper: verify owner/admin strictly server-side
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    lower(COALESCE(auth.jwt() ->> 'email', '')) = 'oppeningblague@gmail.com'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Public leaderboard view (isolates private cosmos_balance / referred_by_code)
CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  id,
  user_code,
  display_name,
  avatar_id,
  total_xp,
  CASE WHEN week_key = public.current_iso_week_key() THEN weekly_xp ELSE 0 END AS weekly_xp,
  created_at,
  selected_skin
FROM public.profiles;

GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- Protect sensitive columns from direct client UPDATE
CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.trusted_rpc', true) = 'true' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.user_code IS DISTINCT FROM OLD.user_code
     OR NEW.avatar_id IS DISTINCT FROM OLD.avatar_id
     OR NEW.cosmos_balance IS DISTINCT FROM OLD.cosmos_balance
     OR NEW.total_xp IS DISTINCT FROM OLD.total_xp
     OR NEW.weekly_xp IS DISTINCT FROM OLD.weekly_xp
     OR NEW.week_key IS DISTINCT FROM OLD.week_key
     OR NEW.referred_by_code IS DISTINCT FROM OLD.referred_by_code
     OR NEW.referred_at IS DISTINCT FROM OLD.referred_at
     OR NEW.is_admin IS DISTINCT FROM OLD.is_admin
     OR NEW.unlocked_skins IS DISTINCT FROM OLD.unlocked_skins
     OR NEW.selected_skin IS DISTINCT FROM OLD.selected_skin
     OR NEW.unlocked_avatars IS DISTINCT FROM OLD.unlocked_avatars
     OR NEW.is_chat_banned IS DISTINCT FROM OLD.is_chat_banned THEN
    RAISE EXCEPTION 'Modification directe non autorisée.';
  END IF;

  NEW.display_name := left(btrim(regexp_replace(COALESCE(NEW.display_name, 'Joueur'), '\s+', ' ', 'g')), 18);
  IF char_length(NEW.display_name) = 0 THEN
    NEW.display_name := 'Joueur';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_columns();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.profiles;
CREATE POLICY "profiles_update_own_safe"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Auto-create profile when a new user signs up (username + random avatar)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_avatar TEXT;
  v_allowed_avatars TEXT[] := ARRAY[
    'ninja', 'luna', 'lion', 'nova', 'wolf', 'sirene', 'valkyrie', 'sakura',
    'panther', 'athena', 'kitsune', 'aurora', 'mecha', 'titan', 'dragon', 'ape',
    'mage', 'owl', 'surfer', 'captain', 'shark', 'astronaut', 'kraken', 'phoenix'
  ];
BEGIN
  PERFORM set_config('app.trusted_rpc', 'true', true);
  v_name := left(
    btrim(
      regexp_replace(
        COALESCE(
          NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''),
          NULLIF(btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
          NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
          NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''),
          split_part(COALESCE(NEW.email, 'Joueur'), '@', 1),
          'Joueur'
        ),
        '\s+',
        ' ',
        'g'
      )
    ),
    18
  );
  IF char_length(v_name) < 2 THEN
    v_name := 'Joueur';
  END IF;

  v_avatar := 'origin';

  INSERT INTO public.profiles (id, user_code, display_name, avatar_id, unlocked_avatars, is_admin)
  VALUES (
    NEW.id,
    public.generate_user_code(),
    v_name,
    v_avatar,
    ARRAY['origin']::text[],
    lower(COALESCE(NEW.email, '')) = 'oppeningblague@gmail.com'
      AND NEW.email_confirmed_at IS NOT NULL
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Promote owner account if already created before running this script
DO $$
BEGIN
  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles p
  SET is_admin = true
  FROM auth.users u
  WHERE p.id = u.id AND lower(COALESCE(u.email, '')) = 'oppeningblague@gmail.com' AND p.is_admin = false;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. REFERRALS (10% lifetime Cosmos & XP commissions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  commission_cosmos INTEGER NOT NULL DEFAULT 0 CHECK (commission_cosmos >= 0),
  commission_xp INTEGER NOT NULL DEFAULT 0 CHECK (commission_xp >= 0),
  total_cosmos_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_cosmos_earned >= 0),
  total_xp_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_xp_earned >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals(referrer_id);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referrals_select_participant" ON public.referrals;
CREATE POLICY "referrals_select_participant"
  ON public.referrals FOR SELECT
  TO authenticated
  USING (auth.uid() = referrer_id OR auth.uid() = referred_id);

-- RPC: attach sponsor code ONLY on new accounts (within 15 minutes of signup)
CREATE OR REPLACE FUNCTION public.attach_referral_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := upper(regexp_replace(COALESCE(p_code, ''), '\s+', '', 'g'));
  v_me public.profiles%ROWTYPE;
  v_referrer public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;
  IF v_clean !~ '^EA-\d{4,6}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Code de parrainage invalide.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profil introuvable.');
  END IF;
  IF v_me.referred_by_code IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Parrain déjà enregistré.');
  END IF;
  IF v_me.created_at < now() - interval '15 minutes' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Le code de parrainage s’utilise uniquement à la création du compte.');
  END IF;
  IF v_me.user_code = v_clean THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vous ne pouvez pas utiliser votre propre code.');
  END IF;

  SELECT * INTO v_referrer FROM public.profiles WHERE user_code = v_clean;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Aucun joueur trouvé avec ce code.');
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET referred_by_code = v_clean, referred_at = now()
  WHERE id = v_uid;

  INSERT INTO public.referrals (referrer_id, referred_id)
  VALUES (v_referrer.id, v_uid)
  ON CONFLICT (referred_id) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'code', v_clean);
END;
$$;

GRANT EXECUTE ON FUNCTION public.attach_referral_code(TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. GAME SCORES & WEEKLY LEADERBOARD
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.game_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game TEXT NOT NULL CHECK (game IN ('phare', 'surf', 'blocks', 'cosmos2048', 'snake', 'brick', 'flappy', 'jump')),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  distance INTEGER NOT NULL DEFAULT 0 CHECK (distance >= 0),
  night INTEGER NOT NULL DEFAULT 1 CHECK (night >= 1),
  difficulty TEXT NOT NULL DEFAULT 'normal' CHECK (difficulty IN ('calme', 'normal', 'tempete')),
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  week_key TEXT NOT NULL DEFAULT public.current_iso_week_key(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe idempotent migration for existing databases adding all arcade games
ALTER TABLE public.game_scores DROP CONSTRAINT IF EXISTS game_scores_game_check;
DELETE FROM public.game_scores WHERE game NOT IN ('phare', 'surf', 'blocks', 'cosmos2048', 'snake', 'brick', 'flappy', 'jump');
ALTER TABLE public.game_scores ADD CONSTRAINT game_scores_game_check CHECK (game IN ('phare', 'surf', 'blocks', 'cosmos2048', 'snake', 'brick', 'flappy', 'jump'));

CREATE INDEX IF NOT EXISTS idx_game_scores_week_game ON public.game_scores(week_key, game, score DESC, distance DESC);
CREATE INDEX IF NOT EXISTS idx_game_scores_user ON public.game_scores(user_id, created_at DESC);

ALTER TABLE public.game_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_scores_select_all" ON public.game_scores;
CREATE POLICY "game_scores_select_all"
  ON public.game_scores FOR SELECT
  TO anon, authenticated
  USING (true);

-- RPC: record game run atomically + credit 10% lifetime commission to referrer
CREATE OR REPLACE FUNCTION public.record_game_run(
  p_game TEXT,
  p_score INTEGER,
  p_distance INTEGER DEFAULT 0,
  p_night INTEGER DEFAULT 1,
  p_difficulty TEXT DEFAULT 'normal',
  p_coins INTEGER DEFAULT 0,
  p_cosmos_earned INTEGER DEFAULT 0,
  p_xp_earned INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_week TEXT := public.current_iso_week_key();
  v_score INTEGER := greatest(0, least(5000000, COALESCE(p_score, 0)));
  v_distance INTEGER := greatest(0, least(500000, COALESCE(p_distance, 0)));
  v_night INTEGER := greatest(1, least(500, COALESCE(p_night, 1)));
  v_coins INTEGER := greatest(0, least(100000, COALESCE(p_coins, 0)));
  v_cosmos INTEGER := greatest(0, least(2500, COALESCE(p_cosmos_earned, 0)));
  v_xp INTEGER := greatest(0, least(2500, COALESCE(p_xp_earned, 0)));
  v_diff TEXT := CASE WHEN p_difficulty IN ('calme', 'normal', 'tempete') THEN p_difficulty ELSE 'normal' END;
  v_me public.profiles%ROWTYPE;
  v_ref_id UUID;
  v_comm_cosmos INTEGER := 0;
  v_comm_xp INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;
  IF p_game NOT IN ('phare', 'surf', 'blocks', 'cosmos2048', 'snake', 'brick', 'flappy', 'jump') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Jeu invalide.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profil introuvable.');
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  INSERT INTO public.game_scores (user_id, game, score, distance, night, difficulty, coins, week_key)
  VALUES (v_uid, p_game, v_score, v_distance, v_night, v_diff, v_coins, v_week);

  UPDATE public.profiles
  SET
    cosmos_balance = cosmos_balance + v_cosmos,
    total_xp = total_xp + v_xp,
    weekly_xp = CASE WHEN week_key = v_week THEN weekly_xp + v_xp ELSE v_xp END,
    week_key = v_week
  WHERE id = v_uid;

  -- 10% lifetime referral commission (zero penalty to player)
  IF v_me.referred_by_code IS NOT NULL AND (v_cosmos > 0 OR v_xp > 0) THEN
    SELECT referrer_id INTO v_ref_id FROM public.referrals WHERE referred_id = v_uid FOR UPDATE;
    IF v_ref_id IS NOT NULL THEN
      v_comm_cosmos := floor(v_cosmos * 0.10)::int;
      v_comm_xp := floor(v_xp * 0.10)::int;

      IF v_comm_cosmos > 0 OR v_comm_xp > 0 THEN
        UPDATE public.profiles
        SET
          cosmos_balance = cosmos_balance + v_comm_cosmos,
          total_xp = total_xp + v_comm_xp,
          weekly_xp = CASE WHEN week_key = v_week THEN weekly_xp + v_comm_xp ELSE v_comm_xp END,
          week_key = v_week
        WHERE id = v_ref_id;

        UPDATE public.referrals
        SET
          commission_cosmos = commission_cosmos + v_comm_cosmos,
          commission_xp = commission_xp + v_comm_xp,
          total_cosmos_earned = total_cosmos_earned + v_cosmos,
          total_xp_earned = total_xp_earned + v_xp
        WHERE referred_id = v_uid;
      END IF;
    END IF;
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid;
  RETURN jsonb_build_object(
    'ok', true,
    'cosmos_balance', v_me.cosmos_balance,
    'total_xp', v_me.total_xp,
    'weekly_xp', v_me.weekly_xp
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_game_run(TEXT, INTEGER, INTEGER, INTEGER, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. LIVE GROUP CHAT (replaces server.ts WebSocket for Vercel)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 18),
  author_code TEXT NOT NULL CHECK (author_code ~ '^EA-\d{4,6}$'),
  author_avatar TEXT NOT NULL DEFAULT 'astronaut' CHECK (author_avatar ~ '^[a-z0-9_-]{1,24}$'),
  text TEXT NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON public.chat_messages(created_at DESC);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_select_all" ON public.chat_messages;
CREATE POLICY "chat_select_all"
  ON public.chat_messages FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "chat_insert_verified_own" ON public.chat_messages;
CREATE POLICY "chat_insert_verified_own"
  ON public.chat_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.user_code = author_code
        AND NOT p.is_chat_banned
    )
  );

DROP POLICY IF EXISTS "chat_delete_admin" ON public.chat_messages;
CREATE POLICY "chat_delete_admin"
  ON public.chat_messages FOR DELETE
  TO authenticated
  USING (public.is_admin() OR auth.uid() = user_id);

-- Enable Supabase Realtime for live chat
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. SHARED PLAYER ADS & STATS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 15),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 4 AND 150),
  image_url TEXT NOT NULL CHECK (image_url ~ '^https?://'),
  button_type TEXT NOT NULL CHECK (button_type IN ('whatsapp', 'website', 'app', 'social')),
  target_url TEXT NOT NULL CHECK (target_url ~ '^https?://'),
  budget_cosmos INTEGER NOT NULL CHECK (budget_cosmos >= 0),
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  views_per_day INTEGER NOT NULL CHECK (views_per_day >= 20),
  target_views INTEGER NOT NULL CHECK (target_views >= 20),
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  clicks INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired')),
  refunded_cosmos INTEGER NOT NULL DEFAULT 0 CHECK (refunded_cosmos >= 0),
  refund_processed BOOLEAN NOT NULL DEFAULT false,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- Safe idempotent migration for existing databases
ALTER TABLE public.ads ADD COLUMN IF NOT EXISTS refunded_cosmos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.ads ADD COLUMN IF NOT EXISTS refund_processed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.ads ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;
ALTER TABLE public.ads DROP CONSTRAINT IF EXISTS ads_views_per_day_check;
ALTER TABLE public.ads ADD CONSTRAINT ads_views_per_day_check CHECK (views_per_day >= 20);
ALTER TABLE public.ads DROP CONSTRAINT IF EXISTS ads_target_views_check;
ALTER TABLE public.ads ADD CONSTRAINT ads_target_views_check CHECK (target_views >= 20);

CREATE INDEX IF NOT EXISTS idx_ads_active ON public.ads(status, expires_at DESC);

ALTER TABLE public.ads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ads_select_active_or_own" ON public.ads;
CREATE POLICY "ads_select_active_or_own"
  ON public.ads FOR SELECT
  TO anon, authenticated
  USING ((status = 'active' AND expires_at > now()) OR auth.uid() = owner_id OR public.is_admin());

DROP POLICY IF EXISTS "ads_delete_own" ON public.ads;
CREATE POLICY "ads_delete_own"
  ON public.ads FOR DELETE
  TO authenticated
  USING (auth.uid() = owner_id OR public.is_admin());

CREATE OR REPLACE FUNCTION public.create_ad_campaign(
  p_title TEXT,
  p_description TEXT,
  p_image_url TEXT,
  p_button_type TEXT,
  p_target_url TEXT,
  p_duration_days INTEGER,
  p_views_per_day INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_me public.profiles%ROWTYPE;
  v_is_admin BOOLEAN := false;
  v_active_count INTEGER;
  v_days INTEGER := greatest(1, least(365, COALESCE(p_duration_days, 1)));
  v_per_day INTEGER := greatest(20, least(100000, COALESCE(p_views_per_day, 100)));
  v_total_views INTEGER := v_days * v_per_day;
  v_cost INTEGER := greatest(100, v_total_views * 5);
  v_ad public.ads%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profil introuvable.');
  END IF;

  v_is_admin := public.is_admin() OR v_me.is_admin;

  IF NOT v_is_admin THEN
    SELECT count(*) INTO v_active_count
    FROM public.ads
    WHERE owner_id = v_uid AND status = 'active' AND expires_at > now();
    IF v_active_count >= 1 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Une seule publicité active à la fois est autorisée.');
    END IF;

    IF v_me.cosmos_balance < v_cost THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Solde Cosmos insuffisant.');
    END IF;

    PERFORM set_config('app.trusted_rpc', 'true', true);
    UPDATE public.profiles SET cosmos_balance = cosmos_balance - v_cost WHERE id = v_uid;
  ELSE
    v_cost := 0;
  END IF;

  INSERT INTO public.ads (
    owner_id, title, description, image_url, button_type, target_url,
    budget_cosmos, duration_days, views_per_day, target_views, expires_at
  )
  VALUES (
    v_uid,
    left(btrim(p_title), 15),
    left(btrim(p_description), 150),
    p_image_url,
    p_button_type,
    p_target_url,
    v_cost,
    v_days,
    v_per_day,
    v_total_views,
    now() + make_interval(days => v_days)
  )
  RETURNING * INTO v_ad;

  RETURN jsonb_build_object(
    'ok', true,
    'ad', to_jsonb(v_ad),
    'cosmos_balance', CASE WHEN v_is_admin THEN v_me.cosmos_balance ELSE v_me.cosmos_balance - v_cost END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_ad_campaign(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_ad_event(p_ad_id UUID, p_event TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_event = 'view' THEN
    UPDATE public.ads
    SET
      views = views + 1,
      status = CASE WHEN views + 1 >= target_views THEN 'completed' ELSE status END
    WHERE id = p_ad_id AND status = 'active' AND expires_at > now();
  ELSIF p_event = 'click' THEN
    UPDATE public.ads
    SET clicks = clicks + 1
    WHERE id = p_ad_id AND (status = 'active' OR status = 'completed');
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_ad_event(UUID, TEXT) TO anon, authenticated;

-- Atomic proportional refund for expired ads whose view goal was not reached
CREATE OR REPLACE FUNCTION public.process_expired_ad_refunds()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ad public.ads%ROWTYPE;
  v_refund INTEGER;
  v_total_refund INTEGER := 0;
  v_refunds JSONB := '[]'::jsonb;
  v_balance INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.', 'refunds', '[]'::jsonb);
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  FOR v_ad IN
    SELECT * FROM public.ads
    WHERE owner_id = v_uid
      AND status = 'active'
      AND expires_at <= now()
      AND NOT refund_processed
    FOR UPDATE
  LOOP
    IF v_ad.target_views > 0 AND v_ad.views >= v_ad.target_views THEN
      UPDATE public.ads
      SET status = 'completed', refund_processed = true, refunded_cosmos = 0, refunded_at = now()
      WHERE id = v_ad.id;
    ELSE
      IF v_ad.budget_cosmos > 0 AND v_ad.target_views > 0 THEN
        v_refund := least(
          v_ad.budget_cosmos,
          floor((v_ad.budget_cosmos::numeric * greatest(0, v_ad.target_views - v_ad.views)) / v_ad.target_views)::int
        );
      ELSE
        v_refund := 0;
      END IF;

      UPDATE public.ads
      SET status = 'expired', refund_processed = true, refunded_cosmos = v_refund, refunded_at = now()
      WHERE id = v_ad.id;

      IF v_refund > 0 THEN
        v_total_refund := v_total_refund + v_refund;
        v_refunds := v_refunds || jsonb_build_array(
          jsonb_build_object(
            'ad_id', v_ad.id,
            'title', v_ad.title,
            'views', v_ad.views,
            'target_views', v_ad.target_views,
            'refunded_cosmos', v_refund
          )
        );
      END IF;
    END IF;
  END LOOP;

  IF v_total_refund > 0 THEN
    UPDATE public.profiles
    SET cosmos_balance = cosmos_balance + v_total_refund
    WHERE id = v_uid;
  END IF;

  SELECT cosmos_balance INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'refunds', v_refunds,
    'total_refunded', v_total_refund,
    'cosmos_balance', COALESCE(v_balance, 0)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.process_expired_ad_refunds() TO authenticated;

-- Service-role helper to settle all expired ads across all players (cron-safe, idempotent)
CREATE OR REPLACE FUNCTION public.process_all_expired_ad_refunds()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ad public.ads%ROWTYPE;
  v_refund INTEGER;
  v_count INTEGER := 0;
BEGIN
  PERFORM set_config('app.trusted_rpc', 'true', true);

  FOR v_ad IN
    SELECT * FROM public.ads
    WHERE status = 'active'
      AND expires_at <= now()
      AND NOT refund_processed
    FOR UPDATE
  LOOP
    IF v_ad.target_views > 0 AND v_ad.views >= v_ad.target_views THEN
      UPDATE public.ads
      SET status = 'completed', refund_processed = true, refunded_cosmos = 0, refunded_at = now()
      WHERE id = v_ad.id;
    ELSE
      IF v_ad.budget_cosmos > 0 AND v_ad.target_views > 0 THEN
        v_refund := least(
          v_ad.budget_cosmos,
          floor((v_ad.budget_cosmos::numeric * greatest(0, v_ad.target_views - v_ad.views)) / v_ad.target_views)::int
        );
      ELSE
        v_refund := 0;
      END IF;

      UPDATE public.ads
      SET status = 'expired', refund_processed = true, refunded_cosmos = v_refund, refunded_at = now()
      WHERE id = v_ad.id;

      IF v_refund > 0 THEN
        UPDATE public.profiles SET cosmos_balance = cosmos_balance + v_refund WHERE id = v_ad.owner_id;
        v_count := v_count + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.process_all_expired_ad_refunds() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. WEEKLY REWARDS DISTRIBUTION (6,000 General + 4,200 per game = 39,600 Cosmos)
-- Schedule every Monday 00:05 UTC with Supabase pg_cron or Vercel Cron.
-- ----------------------------------------------------------------------------
-- Idempotency table so a cron retry can never double-pay the same week
CREATE TABLE IF NOT EXISTS public.weekly_reward_runs (
  week_key TEXT PRIMARY KEY,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.weekly_reward_runs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.distribute_weekly_rewards(p_week_key TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_general_prizes INTEGER[] := ARRAY[3000, 1800, 1200];
  v_game_prizes INTEGER[] := ARRAY[2100, 1260, 840];
  v_game TEXT;
  v_idx INTEGER;
BEGIN
  -- Prevent double payout for the same ISO week
  INSERT INTO public.weekly_reward_runs (week_key)
  VALUES (p_week_key)
  ON CONFLICT (week_key) DO NOTHING;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  -- General Top 3 (3,000 Cosmos split)
  v_idx := 0;
  FOR v_row IN
    SELECT id FROM public.profiles
    WHERE week_key = p_week_key AND weekly_xp > 0
    ORDER BY weekly_xp DESC
    LIMIT 3
  LOOP
    v_idx := v_idx + 1;
    UPDATE public.profiles SET cosmos_balance = cosmos_balance + v_general_prizes[v_idx] WHERE id = v_row.id;
  END LOOP;

  -- Per-game Top 3 (2,100 Cosmos split each)
  FOREACH v_game IN ARRAY ARRAY['phare', 'surf', 'blocks', 'cosmos2048', 'snake', 'brick', 'flappy', 'jump']
  LOOP
    v_idx := 0;
    FOR v_row IN
      SELECT user_id FROM (
        SELECT user_id, MAX(CASE WHEN v_game = 'surf' THEN distance ELSE score END) AS best_val
        FROM public.game_scores
        WHERE week_key = p_week_key AND game = v_game
        GROUP BY user_id
        ORDER BY best_val DESC
        LIMIT 3
      ) top3
    LOOP
      v_idx := v_idx + 1;
      UPDATE public.profiles SET cosmos_balance = cosmos_balance + v_game_prizes[v_idx] WHERE id = v_row.user_id;
    END LOOP;
  END LOOP;
END;
$$;

-- Restrict distribute_weekly_rewards strictly to service role / cron
REVOKE ALL ON FUNCTION public.distribute_weekly_rewards(TEXT) FROM PUBLIC, anon, authenticated;

-- Optional Supabase pg_cron alternative (run manually in SQL Editor if you prefer pg_cron over Vercel Cron):
-- SELECT cron.schedule(
--   'escale-weekly-rewards',
--   '5 0 * * 1',
--   $$SELECT public.distribute_weekly_rewards(to_char((now() AT TIME ZONE 'UTC') - interval '3 days', 'IYYY-"W"IW'));$$
-- );

-- ----------------------------------------------------------------------------
-- 7. STORAGE BUCKET FOR AD IMAGES
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ad-images', 'ad-images', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "ad_images_public_read" ON storage.objects;
CREATE POLICY "ad_images_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'ad-images');

DROP POLICY IF EXISTS "ad_images_auth_insert_own" ON storage.objects;
CREATE POLICY "ad_images_auth_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'ad-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "ad_images_auth_delete_own" ON storage.objects;
CREATE POLICY "ad_images_auth_delete_own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'ad-images'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );

-- ----------------------------------------------------------------------------
-- 8. APP SETTINGS (editable WhatsApp support number) & USER REPORTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_settings_public_read" ON public.app_settings;
CREATE POLICY "app_settings_public_read"
  ON public.app_settings FOR SELECT
  TO anon, authenticated
  USING (key IN ('support_whatsapp'));

DROP POLICY IF EXISTS "app_settings_admin_write" ON public.app_settings;
CREATE POLICY "app_settings_admin_write"
  ON public.app_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.app_settings (key, value)
VALUES ('support_whatsapp', '')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_set_support_whatsapp(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_digits TEXT := left(regexp_replace(COALESCE(p_phone, ''), '[^\d]', '', 'g'), 15);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;
  IF v_digits <> '' AND char_length(v_digits) < 7 THEN
    RAISE EXCEPTION 'Numéro WhatsApp invalide.';
  END IF;

  INSERT INTO public.app_settings (key, value, updated_at)
  VALUES ('support_whatsapp', v_digits, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  RETURN v_digits;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_support_whatsapp(TEXT) TO authenticated;

CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reporter_name TEXT NOT NULL DEFAULT 'Joueur' CHECK (char_length(reporter_name) BETWEEN 1 AND 18),
  reporter_code TEXT NOT NULL DEFAULT 'EA-0000' CHECK (char_length(reporter_code) BETWEEN 1 AND 12),
  category TEXT NOT NULL CHECK (category IN ('bug', 'joueur', 'publicite', 'autre')),
  message TEXT NOT NULL CHECK (char_length(btrim(message)) BETWEEN 5 AND 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.reports(status, created_at DESC);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports_insert_any" ON public.reports;
CREATE POLICY "reports_insert_any"
  ON public.reports FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    (reporter_id IS NULL OR reporter_id = auth.uid())
    AND status = 'open'
  );

DROP POLICY IF EXISTS "reports_select_admin" ON public.reports;
CREATE POLICY "reports_select_admin"
  ON public.reports FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "reports_update_admin" ON public.reports;
CREATE POLICY "reports_update_admin"
  ON public.reports FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "reports_delete_admin" ON public.reports;
CREATE POLICY "reports_delete_admin"
  ON public.reports FOR DELETE
  TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.admin_update_report_status(p_report_id UUID, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;
  IF p_status NOT IN ('open', 'resolved') THEN
    RAISE EXCEPTION 'Statut invalide.';
  END IF;
  UPDATE public.reports SET status = p_status WHERE id = p_report_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_report_status(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_report(p_report_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;
  DELETE FROM public.reports WHERE id = p_report_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_report(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. ADMIN DASHBOARD & MODERATION RPCs (owner strictly verified server-side)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_week TEXT := public.current_iso_week_key();
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;

  SELECT jsonb_build_object(
    'total_users', (SELECT count(*)::int FROM public.profiles),
    'active_week_users', (SELECT count(*)::int FROM public.profiles WHERE week_key = v_week AND weekly_xp > 0),
    'total_runs', (SELECT count(*)::int FROM public.game_scores),
    'today_runs', (SELECT count(*)::int FROM public.game_scores WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC')),
    'total_cosmos', (SELECT COALESCE(sum(cosmos_balance), 0)::bigint FROM public.profiles WHERE NOT is_admin),
    'total_xp', (SELECT COALESCE(sum(total_xp), 0)::bigint FROM public.profiles WHERE NOT is_admin),
    'total_referrals', (SELECT count(*)::int FROM public.referrals),
    'banned_chat_users', (SELECT count(*)::int FROM public.profiles WHERE is_chat_banned = true),
    'total_skins_unlocked', (
      SELECT COALESCE(
        sum(
          greatest(0, COALESCE(array_length(unlocked_skins, 1), 1) - 1)
          + greatest(0, COALESCE(array_length(unlocked_avatars, 1), 1) - 1)
        ),
        0
      )::int
      FROM public.profiles
    ),
    'total_ads', (SELECT count(*)::int FROM public.ads),
    'active_ads', (SELECT count(*)::int FROM public.ads WHERE status = 'active' AND expires_at > now()),
    'total_ad_budget_cosmos', (SELECT COALESCE(sum(budget_cosmos), 0)::bigint FROM public.ads),
    'total_ad_views', (SELECT COALESCE(sum(views), 0)::bigint FROM public.ads),
    'total_ad_clicks', (SELECT COALESCE(sum(clicks), 0)::bigint FROM public.ads),
    'total_chat_messages', (SELECT count(*)::int FROM public.chat_messages),
    'open_reports_count', (SELECT count(*)::int FROM public.reports WHERE status = 'open'),
    'support_whatsapp', COALESCE((SELECT value FROM public.app_settings WHERE key = 'support_whatsapp'), ''),
    'game_breakdown', COALESCE((
      SELECT jsonb_agg(to_jsonb(g_row))
      FROM (
        SELECT game, count(*)::int AS runs
        FROM public.game_scores
        GROUP BY game
        ORDER BY runs DESC
      ) g_row
    ), '[]'::jsonb),
    'recent_players', COALESCE((
      SELECT jsonb_agg(to_jsonb(p_row))
      FROM (
        SELECT id, user_code, display_name, avatar_id, selected_skin, cosmos_balance, total_xp,
               CASE WHEN week_key = v_week THEN weekly_xp ELSE 0 END AS weekly_xp,
               is_admin, is_chat_banned, referred_by_code, created_at
        FROM public.profiles
        ORDER BY created_at DESC
        LIMIT 100
      ) p_row
    ), '[]'::jsonb),
    'ads', COALESCE((
      SELECT jsonb_agg(to_jsonb(a_row))
      FROM (
        SELECT a.id, a.owner_id, COALESCE(pr.display_name, 'Joueur') AS owner_name,
               a.title, a.description, a.image_url, a.button_type, a.target_url,
               a.budget_cosmos, a.duration_days, a.views_per_day, a.target_views,
               a.views, a.clicks, a.status, a.created_at, a.expires_at
        FROM public.ads a
        LEFT JOIN public.profiles pr ON pr.id = a.owner_id
        ORDER BY a.created_at DESC
        LIMIT 50
      ) a_row
    ), '[]'::jsonb),
    'recent_messages', COALESCE((
      SELECT jsonb_agg(to_jsonb(m_row))
      FROM (
        SELECT id, user_id, author_name, author_code, author_avatar, text, created_at
        FROM public.chat_messages
        ORDER BY created_at DESC
        LIMIT 50
      ) m_row
    ), '[]'::jsonb),
    'recent_reports', COALESCE((
      SELECT jsonb_agg(to_jsonb(r_row))
      FROM (
        SELECT id, reporter_name, reporter_code, category, message, status, created_at
        FROM public.reports
        ORDER BY (status = 'open') DESC, created_at DESC
        LIMIT 50
      ) r_row
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_stats() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_adjust_player_cosmos(
  p_user_id UUID,
  p_delta INTEGER DEFAULT 0,
  p_set_exact INTEGER DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  IF p_set_exact IS NOT NULL THEN
    UPDATE public.profiles
    SET cosmos_balance = greatest(0, p_set_exact)
    WHERE id = p_user_id
    RETURNING cosmos_balance INTO v_next;
  ELSE
    UPDATE public.profiles
    SET cosmos_balance = greatest(0, cosmos_balance + COALESCE(p_delta, 0))
    WHERE id = p_user_id
    RETURNING cosmos_balance INTO v_next;
  END IF;

  RETURN COALESCE(v_next, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_adjust_player_cosmos(UUID, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_adjust_player_xp(
  p_user_id UUID,
  p_total_xp INTEGER DEFAULT NULL,
  p_weekly_xp INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_weekly INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET
    total_xp = CASE WHEN p_total_xp IS NOT NULL THEN greatest(0, p_total_xp) ELSE total_xp END,
    weekly_xp = CASE WHEN p_weekly_xp IS NOT NULL THEN greatest(0, p_weekly_xp) ELSE weekly_xp END
  WHERE id = p_user_id
  RETURNING total_xp, weekly_xp INTO v_total, v_weekly;

  RETURN jsonb_build_object('total_xp', COALESCE(v_total, 0), 'weekly_xp', COALESCE(v_weekly, 0));
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_adjust_player_xp(UUID, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_player_chat_ban(p_user_id UUID, p_banned BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_banned BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET is_chat_banned = COALESCE(p_banned, false)
  WHERE id = p_user_id AND NOT is_admin
  RETURNING is_chat_banned INTO v_banned;

  RETURN COALESCE(v_banned, false);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_player_chat_ban(UUID, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_player_name(p_user_id UUID, p_display_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;

  v_clean := left(btrim(regexp_replace(COALESCE(p_display_name, 'Joueur'), '\s+', ' ', 'g')), 18);
  IF char_length(v_clean) < 2 THEN
    v_clean := 'Joueur';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET display_name = v_clean
  WHERE id = p_user_id;

  RETURN v_clean;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_player_name(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_player_messages(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;

  DELETE FROM public.chat_messages WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_player_messages(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_ad(p_ad_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;
  DELETE FROM public.ads WHERE id = p_ad_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_ad(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_ad_status(p_ad_id UUID, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;
  IF p_status NOT IN ('active', 'completed', 'expired') THEN
    RAISE EXCEPTION 'Statut invalide.';
  END IF;
  UPDATE public.ads
  SET
    status = p_status,
    expires_at = CASE WHEN p_status = 'active' AND expires_at <= now() THEN now() + interval '7 days' ELSE expires_at END
  WHERE id = p_ad_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_ad_status(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_chat_message(p_msg_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès administrateur requis.';
  END IF;
  DELETE FROM public.chat_messages WHERE id = p_msg_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_chat_message(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. COSMETIC SKINS SHOP (One-time purchase Cosmos sink, purely cosmetic)
-- Commun: 300 | Rare: 1 000 | Épique: 2 500 | Légendaire: 6 000
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purchase_cosmetic_skin(p_skin_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_me public.profiles%ROWTYPE;
  v_is_admin BOOLEAN := false;
  v_price INTEGER;
  v_unlocked TEXT[];
  v_next_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;

  v_price := CASE p_skin_id
    WHEN 'classique' THEN 0
    WHEN 'brise_oceane' THEN 300
    WHEN 'eclat_ambre' THEN 300
    WHEN 'corail_stellaire' THEN 1000
    WHEN 'flux_cobalt' THEN 1000
    WHEN 'nebuleuse_violette' THEN 2500
    WHEN 'flamme_solaire' THEN 2500
    WHEN 'couronne_astrale' THEN 6000
    WHEN 'eclipse_imperiale' THEN 6000
    ELSE NULL
  END;

  IF v_price IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Skin introuvable.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profil introuvable.');
  END IF;

  v_unlocked := COALESCE(v_me.unlocked_skins, ARRAY['classique']::text[]);
  IF NOT ('classique' = ANY(v_unlocked)) THEN
    v_unlocked := array_prepend('classique', v_unlocked);
  END IF;

  IF p_skin_id = ANY(v_unlocked) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ce skin est déjà débloqué sur votre compte.');
  END IF;

  v_is_admin := public.is_admin() OR v_me.is_admin;
  IF NOT v_is_admin AND v_price > 0 THEN
    IF v_me.cosmos_balance < v_price THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', format('Solde insuffisant : il faut %s Cosmos.', v_price)
      );
    END IF;
    v_next_balance := v_me.cosmos_balance - v_price;
  ELSE
    v_next_balance := v_me.cosmos_balance;
  END IF;

  v_unlocked := array_append(v_unlocked, p_skin_id);

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET
    cosmos_balance = v_next_balance,
    unlocked_skins = v_unlocked,
    selected_skin = p_skin_id
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'cosmos_balance', v_next_balance,
    'unlocked_skins', v_unlocked,
    'selected_skin', p_skin_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.purchase_cosmetic_skin(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.select_cosmetic_skin(p_skin_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_me public.profiles%ROWTYPE;
  v_unlocked TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profil introuvable.');
  END IF;

  v_unlocked := COALESCE(v_me.unlocked_skins, ARRAY['classique']::text[]);
  IF p_skin_id <> 'classique' AND NOT (p_skin_id = ANY(v_unlocked)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vous devez d’abord débloquer ce skin.');
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET selected_skin = p_skin_id
  WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true, 'selected_skin', p_skin_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.select_cosmetic_skin(TEXT) TO authenticated;

-- Cosmetic Profile Avatars (Starter: origin | Commun: 300 | Rare: 1 000 | Épique: 2 500 | Légendaire: 6 000)
CREATE OR REPLACE FUNCTION public.purchase_cosmetic_avatar(p_avatar_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_me public.profiles%ROWTYPE;
  v_is_admin BOOLEAN := false;
  v_price INTEGER;
  v_unlocked TEXT[];
  v_next_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;

  v_price := CASE p_avatar_id
    WHEN 'origin' THEN 0
    WHEN 'surfer' THEN 300
    WHEN 'captain' THEN 300
    WHEN 'owl' THEN 300
    WHEN 'luna' THEN 300
    WHEN 'sakura' THEN 300
    WHEN 'ninja' THEN 300
    WHEN 'wolf' THEN 1000
    WHEN 'shark' THEN 1000
    WHEN 'astronaut' THEN 1000
    WHEN 'nova' THEN 1000
    WHEN 'athena' THEN 1000
    WHEN 'kitsune' THEN 1000
    WHEN 'panther' THEN 2500
    WHEN 'sirene' THEN 2500
    WHEN 'aurora' THEN 2500
    WHEN 'mecha' THEN 2500
    WHEN 'mage' THEN 2500
    WHEN 'valkyrie' THEN 2500
    WHEN 'lion' THEN 6000
    WHEN 'titan' THEN 6000
    WHEN 'dragon' THEN 6000
    WHEN 'ape' THEN 6000
    WHEN 'kraken' THEN 6000
    WHEN 'phoenix' THEN 6000
    ELSE NULL
  END;

  IF v_price IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Profil introuvable.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Compte introuvable.');
  END IF;

  v_unlocked := COALESCE(v_me.unlocked_avatars, ARRAY['origin']::text[]);
  IF NOT ('origin' = ANY(v_unlocked)) THEN
    v_unlocked := array_prepend('origin', v_unlocked);
  END IF;
  IF v_me.avatar_id IS NOT NULL AND NOT (v_me.avatar_id = ANY(v_unlocked)) THEN
    v_unlocked := array_append(v_unlocked, v_me.avatar_id);
  END IF;

  IF p_avatar_id = ANY(v_unlocked) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ce profil est déjà débloqué sur votre compte.');
  END IF;

  v_is_admin := public.is_admin() OR v_me.is_admin;
  IF NOT v_is_admin AND v_price > 0 THEN
    IF v_me.cosmos_balance < v_price THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', format('Solde insuffisant : il faut %s Cosmos.', v_price)
      );
    END IF;
    v_next_balance := v_me.cosmos_balance - v_price;
  ELSE
    v_next_balance := v_me.cosmos_balance;
  END IF;

  v_unlocked := array_append(v_unlocked, p_avatar_id);

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET
    cosmos_balance = v_next_balance,
    unlocked_avatars = v_unlocked,
    avatar_id = p_avatar_id
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'cosmos_balance', v_next_balance,
    'unlocked_avatars', v_unlocked,
    'avatar_id', p_avatar_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.purchase_cosmetic_avatar(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.select_cosmetic_avatar(p_avatar_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_me public.profiles%ROWTYPE;
  v_unlocked TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Connexion requise.');
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Compte introuvable.');
  END IF;

  v_unlocked := COALESCE(v_me.unlocked_avatars, ARRAY['origin']::text[]);
  IF p_avatar_id <> 'origin'
     AND p_avatar_id <> COALESCE(v_me.avatar_id, 'origin')
     AND NOT (p_avatar_id = ANY(v_unlocked)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vous devez d’abord débloquer ce profil dans Skins.');
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET avatar_id = p_avatar_id
  WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true, 'avatar_id', p_avatar_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.select_cosmetic_avatar(TEXT) TO authenticated;
