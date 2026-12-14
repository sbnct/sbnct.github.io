-- ============================================================================
-- StartOrigin — Complete Supabase SQL Schema, Functions, Triggers, RLS & Storage
-- Run this entire script in your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Tables
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  username text NOT NULL,
  email text NOT NULL,
  bio text NOT NULL DEFAULT '',
  avatar_url text NOT NULL DEFAULT '',
  winter_decorations jsonb,
  is_verified boolean NOT NULL DEFAULT false,
  banned_until timestamptz,
  ban_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS winter_decorations jsonb;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS banned_until timestamptz;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ban_reason text NOT NULL DEFAULT '';

UPDATE public.profiles
SET is_verified = true
WHERE lower(username) IN ('subnocte', 'w1nterxd');

-- Case-insensitive unique username constraint
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  privacy text NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers', 'limited', 'unlisted', 'private')),
  allowed_user_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collections
  ADD COLUMN IF NOT EXISTS privacy text NOT NULL DEFAULT 'public';
ALTER TABLE public.collections
  ADD COLUMN IF NOT EXISTS allowed_user_ids uuid[] NOT NULL DEFAULT '{}';

ALTER TABLE public.collections
  DROP CONSTRAINT IF EXISTS collections_privacy_check;
ALTER TABLE public.collections
  ADD CONSTRAINT collections_privacy_check CHECK (privacy IN ('public', 'followers', 'limited', 'unlisted', 'private'));

CREATE INDEX IF NOT EXISTS collections_user_id_idx ON public.collections (user_id);
CREATE INDEX IF NOT EXISTS collections_allowed_users_gin_idx ON public.collections USING GIN (allowed_user_ids);

CREATE TABLE IF NOT EXISTS public.photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES public.collections(id) ON DELETE SET NULL,
  collection_ids uuid[] NOT NULL DEFAULT '{}',
  title text NOT NULL,
  image_url text NOT NULL,
  storage_path text,
  original_image_url text,
  original_storage_path text,
  retouch_state jsonb,
  privacy text NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers', 'limited', 'unlisted', 'private')),
  allowed_user_ids uuid[] NOT NULL DEFAULT '{}',
  tags text[] NOT NULL DEFAULT '{}',
  photo_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS allowed_user_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS collection_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS original_image_url text;
ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS original_storage_path text;
ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS retouch_state jsonb;
UPDATE public.photos
SET collection_ids = array_append(collection_ids, collection_id)
WHERE collection_id IS NOT NULL
  AND NOT (collection_id = ANY(collection_ids));

ALTER TABLE public.photos
  DROP CONSTRAINT IF EXISTS photos_collection_id_fkey;
ALTER TABLE public.photos
  ADD CONSTRAINT photos_collection_id_fkey
  FOREIGN KEY (collection_id) REFERENCES public.collections(id) ON DELETE SET NULL;

ALTER TABLE public.photos
  DROP CONSTRAINT IF EXISTS photos_privacy_check;
ALTER TABLE public.photos
  ADD CONSTRAINT photos_privacy_check CHECK (privacy IN ('public', 'followers', 'limited', 'unlisted', 'private'));

CREATE INDEX IF NOT EXISTS photos_user_id_idx ON public.photos (user_id);
CREATE INDEX IF NOT EXISTS photos_collection_id_idx ON public.photos (collection_id);
CREATE INDEX IF NOT EXISTS photos_collection_ids_gin_idx ON public.photos USING GIN (collection_ids);
CREATE INDEX IF NOT EXISTS photos_privacy_created_idx ON public.photos (privacy, created_at DESC);
CREATE INDEX IF NOT EXISTS photos_tags_gin_idx ON public.photos USING GIN (tags);
CREATE INDEX IF NOT EXISTS photos_allowed_users_gin_idx ON public.photos USING GIN (allowed_user_ids);

CREATE TABLE IF NOT EXISTS public.photo_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id uuid NOT NULL REFERENCES public.photos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (photo_id, user_id)
);

CREATE INDEX IF NOT EXISTS photo_likes_photo_id_idx ON public.photo_likes (photo_id);
CREATE INDEX IF NOT EXISTS photo_likes_user_id_idx ON public.photo_likes (user_id);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscriber_id, target_user_id),
  CHECK (subscriber_id <> target_user_id)
);

CREATE INDEX IF NOT EXISTS subscriptions_target_idx ON public.subscriptions (target_user_id);
CREATE INDEX IF NOT EXISTS subscriptions_subscriber_idx ON public.subscriptions (subscriber_id);

CREATE TABLE IF NOT EXISTS public.subscription_restrictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restricted_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, restricted_user_id),
  CHECK (owner_id <> restricted_user_id)
);

CREATE INDEX IF NOT EXISTS subscription_restrictions_owner_idx
  ON public.subscription_restrictions (owner_id);
CREATE INDEX IF NOT EXISTS subscription_restrictions_user_idx
  ON public.subscription_restrictions (restricted_user_id);

CREATE TABLE IF NOT EXISTS public.saved_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, collection_id)
);

CREATE INDEX IF NOT EXISTS saved_collections_user_idx ON public.saved_collections (user_id);

CREATE TABLE IF NOT EXISTS public.saved_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  photo_id uuid NOT NULL REFERENCES public.photos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, photo_id)
);

CREATE INDEX IF NOT EXISTS saved_photos_user_idx ON public.saved_photos (user_id);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action_type text NOT NULL CHECK (action_type IN ('upload', 'collection', 'like', 'subscribe', 'save_collection', 'save_photo', 'achievement')),
  target_id uuid,
  description text NOT NULL,
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activity_logs_user_created_idx ON public.activity_logs (user_id, created_at DESC);

-- 3. Trigger Functions
CREATE OR REPLACE FUNCTION public.touch_collection_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_collections_updated_at ON public.collections;
CREATE TRIGGER trg_collections_updated_at
  BEFORE UPDATE ON public.collections
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_collection_updated_at();

CREATE OR REPLACE FUNCTION public.touch_collection_on_photo_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    UPDATE public.collections
    SET updated_at = now()
    WHERE id = ANY(NEW.collection_ids);
  END IF;
  IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
    UPDATE public.collections
    SET updated_at = now()
    WHERE id = ANY(OLD.collection_ids);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_photos_touch_collection ON public.photos;
CREATE TRIGGER trg_photos_touch_collection
  AFTER INSERT OR UPDATE OR DELETE ON public.photos
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_collection_on_photo_change();

CREATE OR REPLACE FUNCTION public.remove_deleted_collection_from_photos()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.photos AS photo
  SET collection_ids = array_remove(photo.collection_ids, OLD.id),
      collection_id = CASE
        WHEN photo.collection_id = OLD.id OR photo.collection_id IS NULL THEN (
          SELECT remaining.id
          FROM unnest(array_remove(photo.collection_ids, OLD.id))
            WITH ORDINALITY AS remaining(id, position)
          ORDER BY remaining.position
          LIMIT 1
        )
        ELSE photo.collection_id
      END
  WHERE photo.collection_id = OLD.id
     OR OLD.id = ANY(photo.collection_ids);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_remove_deleted_collection_from_photos ON public.collections;
CREATE TRIGGER trg_remove_deleted_collection_from_photos
  AFTER DELETE ON public.collections
  FOR EACH ROW
  EXECUTE FUNCTION public.remove_deleted_collection_from_photos();

-- Automatically create profile row when a new auth user registers
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_username text;
BEGIN
  v_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''), split_part(NEW.email, '@', 1));
  v_username := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'username'), ''),
    'user_' || substr(replace(NEW.id::text, '-', ''), 1, 8)
  );

  INSERT INTO public.profiles (id, name, username, email, is_verified)
  VALUES (
    NEW.id,
    v_name,
    v_username,
    COALESCE(NEW.email, ''),
    lower(v_username) IN ('subnocte', 'w1nterxd')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 4. Auth Helper RPC Functions (Case-Insensitive Username Login & Availability Check)
CREATE OR REPLACE FUNCTION public.get_email_by_username(p_username text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email
  FROM public.profiles
  WHERE lower(username) = lower(trim(p_username))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_email_by_username(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_email_by_username(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(username) = lower(trim(p_username))
  );
$$;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photo_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_user_banned(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.banned_until IS NOT NULL
      AND p.banned_until > now()
  );
$$;

-- Profiles Policies
DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Profiles are viewable by everyone"
  ON public.profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id AND NOT public.is_user_banned(auth.uid()))
  WITH CHECK (auth.uid() = id AND NOT public.is_user_banned(auth.uid()));

-- Collections Policies
DROP POLICY IF EXISTS "Users can view own or public collections" ON public.collections;
CREATE POLICY "Users can view own or public collections"
  ON public.collections FOR SELECT
  USING (
    auth.uid() = user_id
    OR privacy IN ('public', 'unlisted')
    OR (
      privacy = 'followers'
      AND auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.subscriptions s
        WHERE s.subscriber_id = auth.uid()
          AND s.target_user_id = collections.user_id
      )
    )
    OR (
      privacy = 'limited'
      AND auth.uid() IS NOT NULL
      AND auth.uid() = ANY(allowed_user_ids)
    )
  );

DROP POLICY IF EXISTS "Users can create own collections" ON public.collections;
CREATE POLICY "Users can create own collections"
  ON public.collections FOR INSERT
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can update own collections" ON public.collections;
CREATE POLICY "Users can update own collections"
  ON public.collections FOR UPDATE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can delete own collections" ON public.collections;
CREATE POLICY "Users can delete own collections"
  ON public.collections FOR DELETE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

-- Photos Policies
DROP POLICY IF EXISTS "Public photos are viewable by all; private by owner" ON public.photos;
CREATE POLICY "Public photos are viewable by all; private by owner"
  ON public.photos FOR SELECT
  USING (
    privacy IN ('public', 'unlisted')
    OR auth.uid() = user_id
    OR (
      privacy = 'followers'
      AND auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.subscriptions s
        WHERE s.subscriber_id = auth.uid()
          AND s.target_user_id = photos.user_id
      )
    )
    OR (
      privacy = 'limited'
      AND auth.uid() IS NOT NULL
      AND auth.uid() = ANY(allowed_user_ids)
    )
  );

DROP POLICY IF EXISTS "Users can insert own photos" ON public.photos;
CREATE POLICY "Users can insert own photos"
  ON public.photos FOR INSERT
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can update own photos" ON public.photos;
CREATE POLICY "Users can update own photos"
  ON public.photos FOR UPDATE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can delete own photos" ON public.photos;
CREATE POLICY "Users can delete own photos"
  ON public.photos FOR DELETE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

-- Photo Likes Policies
DROP POLICY IF EXISTS "Likes are viewable by everyone" ON public.photo_likes;
CREATE POLICY "Likes are viewable by everyone"
  ON public.photo_likes FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can like photos" ON public.photo_likes;
CREATE POLICY "Authenticated users can like photos"
  ON public.photo_likes FOR INSERT
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can remove own likes" ON public.photo_likes;
CREATE POLICY "Users can remove own likes"
  ON public.photo_likes FOR DELETE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

-- Subscriptions Policies
DROP POLICY IF EXISTS "Subscriptions are viewable by everyone" ON public.subscriptions;
CREATE POLICY "Subscriptions are viewable by everyone"
  ON public.subscriptions FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can subscribe as themselves" ON public.subscriptions;
CREATE POLICY "Users can subscribe as themselves"
  ON public.subscriptions FOR INSERT
  WITH CHECK (
    auth.uid() = subscriber_id
    AND subscriber_id <> target_user_id
    AND NOT public.is_user_banned(auth.uid())
    AND NOT EXISTS (
      SELECT 1
      FROM public.subscription_restrictions r
      WHERE r.owner_id = target_user_id
        AND r.restricted_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can unsubscribe themselves" ON public.subscriptions;
CREATE POLICY "Users can unsubscribe themselves"
  ON public.subscriptions FOR DELETE
  USING (
    (auth.uid() = subscriber_id OR auth.uid() = target_user_id)
    AND NOT public.is_user_banned(auth.uid())
  );

-- Subscription Restrictions Policies
DROP POLICY IF EXISTS "Owners and restricted users can view restrictions" ON public.subscription_restrictions;
CREATE POLICY "Owners and restricted users can view restrictions"
  ON public.subscription_restrictions FOR SELECT
  USING (auth.uid() = owner_id OR auth.uid() = restricted_user_id);

DROP POLICY IF EXISTS "Owners can restrict users from subscribing" ON public.subscription_restrictions;
CREATE POLICY "Owners can restrict users from subscribing"
  ON public.subscription_restrictions FOR INSERT
  WITH CHECK (
    auth.uid() = owner_id
    AND owner_id <> restricted_user_id
    AND NOT public.is_user_banned(auth.uid())
  );

DROP POLICY IF EXISTS "Owners can allow restricted users again" ON public.subscription_restrictions;
CREATE POLICY "Owners can allow restricted users again"
  ON public.subscription_restrictions FOR DELETE
  USING (auth.uid() = owner_id AND NOT public.is_user_banned(auth.uid()));

-- Saved Collections Policies
DROP POLICY IF EXISTS "Saved collections are viewable by everyone" ON public.saved_collections;
CREATE POLICY "Saved collections are viewable by everyone"
  ON public.saved_collections FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can save collections for themselves" ON public.saved_collections;
CREATE POLICY "Users can save collections for themselves"
  ON public.saved_collections FOR INSERT
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can unsave own saved collections" ON public.saved_collections;
CREATE POLICY "Users can unsave own saved collections"
  ON public.saved_collections FOR DELETE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

-- Saved Photos Policies
DROP POLICY IF EXISTS "Saved photos are viewable by everyone" ON public.saved_photos;
CREATE POLICY "Saved photos are viewable by everyone"
  ON public.saved_photos FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can save photos for themselves" ON public.saved_photos;
CREATE POLICY "Users can save photos for themselves"
  ON public.saved_photos FOR INSERT
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

DROP POLICY IF EXISTS "Users can unsave own saved photos" ON public.saved_photos;
CREATE POLICY "Users can unsave own saved photos"
  ON public.saved_photos FOR DELETE
  USING (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

-- Activity Logs Policies
DROP POLICY IF EXISTS "Public activity viewable by all; private by owner" ON public.activity_logs;
CREATE POLICY "Public activity viewable by all; private by owner"
  ON public.activity_logs FOR SELECT
  USING (is_public = true OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated users can insert own activity" ON public.activity_logs;
CREATE POLICY "Authenticated users can insert own activity"
  ON public.activity_logs FOR INSERT
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

-- 6. Storage Buckets & Policies
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('photos', 'photos', true, 10485760)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit;

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read access for photos bucket" ON storage.objects;
CREATE POLICY "Public read access for photos bucket"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('photos', 'avatars'));

DROP POLICY IF EXISTS "Authenticated users can upload to own folder" ON storage.objects;
CREATE POLICY "Authenticated users can upload to own folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('photos', 'avatars')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update own storage objects" ON storage.objects;
CREATE POLICY "Users can update own storage objects"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('photos', 'avatars')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete own storage objects" ON storage.objects;
CREATE POLICY "Users can delete own storage objects"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('photos', 'avatars')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. Achievement Progress Tracking
ALTER TABLE public.activity_logs
  DROP CONSTRAINT IF EXISTS activity_logs_action_type_check;
ALTER TABLE public.activity_logs
  ADD CONSTRAINT activity_logs_action_type_check
  CHECK (action_type IN ('upload', 'collection', 'like', 'subscribe', 'save_collection', 'save_photo', 'achievement'));

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id text NOT NULL,
  progress integer NOT NULL DEFAULT 0,
  target integer NOT NULL,
  unlocked boolean NOT NULL DEFAULT false,
  unlocked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS user_achievements_user_idx
  ON public.user_achievements (user_id, unlocked);

ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Unlocked achievements are viewable by everyone; progress by owner" ON public.user_achievements;
CREATE POLICY "Unlocked achievements are viewable by everyone; progress by owner"
  ON public.user_achievements FOR SELECT
  USING (unlocked = true OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own achievement progress" ON public.user_achievements;
CREATE POLICY "Users can insert own achievement progress"
  ON public.user_achievements FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own achievement progress" ON public.user_achievements;
CREATE POLICY "Users can update own achievement progress"
  ON public.user_achievements FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.refresh_user_achievements(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_photos int := 0;
  v_collections int := 0;
  v_followers int := 0;
  v_following int := 0;
  v_saved int := 0;
  v_likes_received int := 0;
  v_verified boolean := false;
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_photos FROM public.photos WHERE user_id = p_user_id;
  SELECT COUNT(*) INTO v_collections FROM public.collections WHERE user_id = p_user_id;
  SELECT COUNT(*) INTO v_followers FROM public.subscriptions WHERE target_user_id = p_user_id;
  SELECT COUNT(*) INTO v_following FROM public.subscriptions WHERE subscriber_id = p_user_id;
  SELECT COUNT(*) INTO v_saved FROM public.saved_photos WHERE user_id = p_user_id;
  SELECT COUNT(*) INTO v_likes_received
  FROM public.photo_likes pl
  JOIN public.photos p ON p.id = pl.photo_id
  WHERE p.user_id = p_user_id;

  SELECT (COALESCE(is_verified, false) OR lower(username) IN ('subnocte', 'w1nterxd'))
  INTO v_verified
  FROM public.profiles
  WHERE id = p_user_id;

  INSERT INTO public.user_achievements (user_id, achievement_id, progress, target, unlocked, unlocked_at, updated_at)
  VALUES
    (p_user_id, 'ten_frames', LEAST(v_photos, 10), 10, v_photos >= 10, CASE WHEN v_photos >= 10 THEN now() ELSE NULL END, now()),
    (p_user_id, 'fifty_frames', LEAST(v_photos, 50), 50, v_photos >= 50, CASE WHEN v_photos >= 50 THEN now() ELSE NULL END, now()),
    (p_user_id, 'century_archive', LEAST(v_photos, 150), 150, v_photos >= 150, CASE WHEN v_photos >= 150 THEN now() ELSE NULL END, now()),
    (p_user_id, 'five_collections', LEAST(v_collections, 5), 5, v_collections >= 5, CASE WHEN v_collections >= 5 THEN now() ELSE NULL END, now()),
    (p_user_id, 'fifteen_collections', LEAST(v_collections, 15), 15, v_collections >= 15, CASE WHEN v_collections >= 15 THEN now() ELSE NULL END, now()),
    (p_user_id, 'twentyfive_followers', LEAST(v_followers, 25), 25, v_followers >= 25, CASE WHEN v_followers >= 25 THEN now() ELSE NULL END, now()),
    (p_user_id, 'hundred_followers', LEAST(v_followers, 100), 100, v_followers >= 100, CASE WHEN v_followers >= 100 THEN now() ELSE NULL END, now()),
    (p_user_id, 'hundred_likes', LEAST(v_likes_received, 100), 100, v_likes_received >= 100, CASE WHEN v_likes_received >= 100 THEN now() ELSE NULL END, now()),
    (p_user_id, 'grand_patron', LEAST(v_saved, 30) + LEAST(v_following, 15), 45, (v_saved >= 30 AND v_following >= 15), CASE WHEN (v_saved >= 30 AND v_following >= 15) THEN now() ELSE NULL END, now()),
    (p_user_id, 'origin_verified', CASE WHEN v_verified THEN 1 ELSE 0 END, 1, v_verified, CASE WHEN v_verified THEN now() ELSE NULL END, now())
  ON CONFLICT (user_id, achievement_id) DO UPDATE
  SET
    progress = EXCLUDED.progress,
    target = EXCLUDED.target,
    unlocked = EXCLUDED.unlocked,
    unlocked_at = COALESCE(public.user_achievements.unlocked_at, EXCLUDED.unlocked_at),
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_achievements_by_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_user_achievements(OLD.user_id);
    RETURN OLD;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.refresh_user_achievements(NEW.user_id);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    PERFORM public.refresh_user_achievements(OLD.user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_photos_achievements ON public.photos;
CREATE TRIGGER trg_photos_achievements
  AFTER INSERT OR UPDATE OR DELETE ON public.photos
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_achievements_by_user();

DROP TRIGGER IF EXISTS trg_collections_achievements ON public.collections;
CREATE TRIGGER trg_collections_achievements
  AFTER INSERT OR UPDATE OR DELETE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_achievements_by_user();

DROP TRIGGER IF EXISTS trg_saved_photos_achievements ON public.saved_photos;
CREATE TRIGGER trg_saved_photos_achievements
  AFTER INSERT OR DELETE ON public.saved_photos
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_achievements_by_user();

CREATE OR REPLACE FUNCTION public.trg_sync_achievements_on_subscription()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.refresh_user_achievements(NEW.target_user_id);
    PERFORM public.refresh_user_achievements(NEW.subscriber_id);
  END IF;
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_user_achievements(OLD.target_user_id);
    PERFORM public.refresh_user_achievements(OLD.subscriber_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_subscriptions_achievements ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_achievements
  AFTER INSERT OR DELETE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_achievements_on_subscription();

CREATE OR REPLACE FUNCTION public.trg_sync_achievements_on_like()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  SELECT user_id INTO v_owner
  FROM public.photos
  WHERE id = COALESCE(NEW.photo_id, OLD.photo_id);
  IF v_owner IS NOT NULL THEN
    PERFORM public.refresh_user_achievements(v_owner);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_photo_likes_achievements ON public.photo_likes;
CREATE TRIGGER trg_photo_likes_achievements
  AFTER INSERT OR DELETE ON public.photo_likes
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_achievements_on_like();

-- Backfill progress for existing users
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.profiles LOOP
    PERFORM public.refresh_user_achievements(r.id);
  END LOOP;
END;
$$;

-- 8. Notifications & Realtime Triggers
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('follow', 'new_post', 'like', 'ban')),
  photo_id uuid REFERENCES public.photos(id) ON DELETE CASCADE,
  ban_until timestamptz,
  ban_reason text NOT NULL DEFAULT '',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications
  ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS ban_until timestamptz;
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS ban_reason text NOT NULL DEFAULT '';
ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('follow', 'new_post', 'like', 'ban'));

CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_recipient_unread_idx
  ON public.notifications (recipient_id, is_read)
  WHERE is_read = false;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
  ON public.notifications FOR SELECT
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "Users can mark own notifications read" ON public.notifications;
CREATE POLICY "Users can mark own notifications read"
  ON public.notifications FOR UPDATE
  USING (auth.uid() = recipient_id)
  WITH CHECK (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
CREATE POLICY "Users can delete own notifications"
  ON public.notifications FOR DELETE
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "Actors can insert notifications" ON public.notifications;
CREATE POLICY "Actors can insert notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (
    auth.uid() = actor_id
    AND actor_id <> recipient_id
    AND type <> 'ban'
  );

CREATE OR REPLACE FUNCTION public.notify_on_profile_ban()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.banned_until IS NOT NULL
     AND NEW.banned_until > now()
     AND (
       OLD.banned_until IS DISTINCT FROM NEW.banned_until
       OR OLD.ban_reason IS DISTINCT FROM NEW.ban_reason
     ) THEN
    INSERT INTO public.notifications (
      recipient_id,
      actor_id,
      type,
      ban_until,
      ban_reason
    )
    VALUES (
      NEW.id,
      NULL,
      'ban',
      NEW.banned_until,
      COALESCE(NEW.ban_reason, '')
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_profile_ban ON public.profiles;
CREATE TRIGGER trg_notify_on_profile_ban
  AFTER UPDATE OF banned_until, ban_reason ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_profile_ban();

INSERT INTO public.notifications (
  recipient_id,
  actor_id,
  type,
  ban_until,
  ban_reason
)
SELECT p.id, NULL, 'ban', p.banned_until, COALESCE(p.ban_reason, '')
FROM public.profiles p
WHERE p.banned_until > now()
  AND NOT EXISTS (
    SELECT 1
    FROM public.notifications n
    WHERE n.recipient_id = p.id
      AND n.type = 'ban'
      AND n.ban_until = p.banned_until
  );

-- Notify user when someone starts following them
CREATE OR REPLACE FUNCTION public.notify_on_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.subscriber_id <> NEW.target_user_id THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type)
    VALUES (NEW.target_user_id, NEW.subscriber_id, 'follow');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_follow ON public.subscriptions;
CREATE TRIGGER trg_notify_on_follow
  AFTER INSERT ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_follow();

-- Notify photo owner when someone likes their post
CREATE OR REPLACE FUNCTION public.notify_on_like()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  SELECT user_id INTO v_owner
  FROM public.photos
  WHERE id = NEW.photo_id;

  IF v_owner IS NOT NULL AND v_owner <> NEW.user_id THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, photo_id)
    VALUES (v_owner, NEW.user_id, 'like', NEW.photo_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_like ON public.photo_likes;
CREATE TRIGGER trg_notify_on_like
  AFTER INSERT ON public.photo_likes
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_like();

-- Notify followers when a followed user posts a visible photo
CREATE OR REPLACE FUNCTION public.notify_on_new_post()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.privacy = 'public' OR NEW.privacy = 'followers' THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, photo_id)
    SELECT s.subscriber_id, NEW.user_id, 'new_post', NEW.id
    FROM public.subscriptions s
    WHERE s.target_user_id = NEW.user_id
      AND s.subscriber_id <> NEW.user_id;
  ELSIF NEW.privacy = 'limited' THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, photo_id)
    SELECT s.subscriber_id, NEW.user_id, 'new_post', NEW.id
    FROM public.subscriptions s
    WHERE s.target_user_id = NEW.user_id
      AND s.subscriber_id <> NEW.user_id
      AND s.subscriber_id = ANY(NEW.allowed_user_ids);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_new_post ON public.photos;
CREATE TRIGGER trg_notify_on_new_post
  AFTER INSERT ON public.photos
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_new_post();

-- Enable realtime updates on notifications and profiles safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'profiles'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
    END IF;
  END IF;
END;
$$;

-- 9. Profile Privacy & Follow Requests (applied after the base schema above)
-- Adds profile privacy, follow requests, and database-enforced visibility.
-- Note: the existing photos bucket is public; previously exposed direct image URLs
-- remain accessible until photo storage is migrated to private signed URLs.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_privacy text NOT NULL DEFAULT 'public';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_profile_privacy_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_profile_privacy_check
  CHECK (profile_privacy IN ('public', 'followers', 'private'));

CREATE TABLE IF NOT EXISTS public.follow_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (requester_id, target_user_id),
  CHECK (requester_id <> target_user_id)
);

CREATE INDEX IF NOT EXISTS follow_requests_target_created_idx
  ON public.follow_requests (target_user_id, created_at DESC);

ALTER TABLE public.follow_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.follow_requests TO authenticated;

DROP POLICY IF EXISTS "Request participants can view follow requests"
  ON public.follow_requests;
CREATE POLICY "Request participants can view follow requests"
  ON public.follow_requests FOR SELECT
  USING (auth.uid() = requester_id OR auth.uid() = target_user_id);

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS follow_request_id uuid
  REFERENCES public.follow_requests(id) ON DELETE CASCADE;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('follow', 'follow_request', 'new_post', 'like', 'ban'));

CREATE OR REPLACE FUNCTION public.can_view_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_profile_id
      AND (
        auth.uid() = p.id
        OR (
          NOT EXISTS (
            SELECT 1
            FROM public.subscription_restrictions r
            WHERE r.owner_id = p.id
              AND r.restricted_user_id = auth.uid()
          )
          AND (
            p.profile_privacy = 'public'
            OR (
              p.profile_privacy = 'followers'
              AND EXISTS (
                SELECT 1
                FROM public.subscriptions s
                WHERE s.subscriber_id = auth.uid()
                  AND s.target_user_id = p.id
              )
            )
            OR EXISTS (
              SELECT 1
              FROM public.follow_requests fr
              WHERE fr.requester_id = p.id
                AND fr.target_user_id = auth.uid()
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_profile_content(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_profile_id
      AND (
        auth.uid() = p.id
        OR (
          NOT EXISTS (
            SELECT 1
            FROM public.subscription_restrictions r
            WHERE r.owner_id = p.id
              AND r.restricted_user_id = auth.uid()
          )
          AND (
            p.profile_privacy = 'public'
            OR (
              p.profile_privacy = 'followers'
              AND EXISTS (
                SELECT 1
                FROM public.subscriptions s
                WHERE s.subscriber_id = auth.uid()
                  AND s.target_user_id = p.id
              )
            )
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_view_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_profile_content(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_profile_content(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Profiles follow profile privacy"
  ON public.profiles FOR SELECT
  USING (public.can_view_profile(id));

CREATE OR REPLACE VIEW public.profile_directory AS
SELECT
  p.id,
  p.name,
  p.username,
  p.avatar_url,
  p.is_verified,
  p.profile_privacy,
  CASE WHEN public.can_view_profile(p.id) THEN p.banned_until END AS banned_until,
  CASE WHEN public.can_view_profile(p.id) THEN p.ban_reason ELSE '' END AS ban_reason,
  CASE WHEN public.can_view_profile(p.id) THEN p.created_at END AS created_at,
  CASE WHEN public.can_view_profile(p.id) THEN p.winter_decorations END AS winter_decorations
FROM public.profiles p
WHERE public.can_view_profile(p.id)
   OR (
     p.profile_privacy = 'followers'
     AND auth.uid() IS NOT NULL
     AND auth.uid() <> p.id
     AND NOT EXISTS (
       SELECT 1
       FROM public.subscription_restrictions r
       WHERE r.owner_id = p.id
         AND r.restricted_user_id = auth.uid()
     )
   );
GRANT SELECT ON public.profile_directory TO anon, authenticated;

DROP POLICY IF EXISTS "Unlocked achievements are viewable by everyone; progress by owner"
  ON public.user_achievements;
CREATE POLICY "Achievements follow profile privacy"
  ON public.user_achievements FOR SELECT
  USING (
    auth.uid() = user_id
    OR (unlocked = true AND public.can_access_profile_content(user_id))
  );

DROP POLICY IF EXISTS "Users can view own or public collections" ON public.collections;
CREATE POLICY "Collections follow profile and collection privacy"
  ON public.collections FOR SELECT
  USING (
    auth.uid() = user_id
    OR (
      public.can_access_profile_content(user_id)
      AND (
        privacy IN ('public', 'unlisted')
        OR (
          privacy = 'followers'
          AND EXISTS (
            SELECT 1
            FROM public.subscriptions s
            WHERE s.subscriber_id = auth.uid()
              AND s.target_user_id = collections.user_id
          )
        )
        OR (
          privacy = 'limited'
          AND auth.uid() IS NOT NULL
          AND auth.uid() = ANY(allowed_user_ids)
        )
      )
    )
  );

DROP POLICY IF EXISTS "Public photos are viewable by all; private by owner" ON public.photos;
CREATE POLICY "Photos follow profile and photo privacy"
  ON public.photos FOR SELECT
  USING (
    auth.uid() = user_id
    OR (
      public.can_access_profile_content(user_id)
      AND (
        privacy IN ('public', 'unlisted')
        OR (
          privacy = 'followers'
          AND EXISTS (
            SELECT 1
            FROM public.subscriptions s
            WHERE s.subscriber_id = auth.uid()
              AND s.target_user_id = photos.user_id
          )
        )
        OR (
          privacy = 'limited'
          AND auth.uid() IS NOT NULL
          AND auth.uid() = ANY(allowed_user_ids)
        )
      )
    )
  );

DROP POLICY IF EXISTS "Likes are viewable by everyone" ON public.photo_likes;
CREATE POLICY "Likes are viewable with their photos"
  ON public.photo_likes FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.photos p
      WHERE p.id = photo_likes.photo_id
    )
  );

DROP POLICY IF EXISTS "Subscriptions are viewable by everyone" ON public.subscriptions;
CREATE POLICY "Subscriptions follow profile privacy"
  ON public.subscriptions FOR SELECT
  USING (
    auth.uid() = subscriber_id
    OR auth.uid() = target_user_id
    OR public.can_access_profile_content(target_user_id)
  );

DROP POLICY IF EXISTS "Users can subscribe as themselves" ON public.subscriptions;
CREATE POLICY "Users can subscribe to public profiles"
  ON public.subscriptions FOR INSERT
  WITH CHECK (
    auth.uid() = subscriber_id
    AND subscriber_id <> target_user_id
    AND NOT public.is_user_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = target_user_id
        AND p.profile_privacy = 'public'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.subscription_restrictions r
      WHERE r.owner_id = target_user_id
        AND r.restricted_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners and restricted users can view restrictions"
  ON public.subscription_restrictions;
CREATE POLICY "Owners can view restrictions"
  ON public.subscription_restrictions FOR SELECT
  USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Saved photos are viewable by everyone" ON public.saved_photos;
CREATE POLICY "Saved photos follow profile privacy"
  ON public.saved_photos FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.can_access_profile_content(user_id)
  );

DROP POLICY IF EXISTS "Saved collections are viewable by everyone"
  ON public.saved_collections;
CREATE POLICY "Saved collections follow profile privacy"
  ON public.saved_collections FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.can_access_profile_content(user_id)
  );

DROP POLICY IF EXISTS "Public activity viewable by all; private by owner"
  ON public.activity_logs;
CREATE POLICY "Activity follows profile privacy"
  ON public.activity_logs FOR SELECT
  USING (
    auth.uid() = user_id
    OR (is_public = true AND public.can_access_profile_content(user_id))
  );

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view visible actor notifications"
  ON public.notifications FOR SELECT
  USING (
    auth.uid() = recipient_id
    AND (actor_id IS NULL OR public.can_view_profile(actor_id))
  );

DROP POLICY IF EXISTS "Actors can insert notifications" ON public.notifications;
CREATE POLICY "Actors can insert notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (
    auth.uid() = actor_id
    AND actor_id <> recipient_id
    AND type NOT IN ('ban', 'follow_request')
  );

CREATE OR REPLACE FUNCTION public.notify_on_follow_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.notifications (
    recipient_id,
    actor_id,
    type,
    follow_request_id
  )
  VALUES (
    NEW.target_user_id,
    NEW.requester_id,
    'follow_request',
    NEW.id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_follow_request ON public.follow_requests;
CREATE TRIGGER trg_notify_on_follow_request
  AFTER INSERT ON public.follow_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_follow_request();

CREATE OR REPLACE FUNCTION public.cleanup_follow_requests_on_privacy_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.profile_privacy IS DISTINCT FROM OLD.profile_privacy
     AND NEW.profile_privacy <> 'followers' THEN
    DELETE FROM public.follow_requests
    WHERE target_user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_follow_requests_on_privacy_change
  ON public.profiles;
CREATE TRIGGER trg_cleanup_follow_requests_on_privacy_change
  AFTER UPDATE OF profile_privacy ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_follow_requests_on_privacy_change();

CREATE OR REPLACE FUNCTION public.request_profile_follow(p_target_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_requester_id uuid := auth.uid();
  v_profile_privacy text;
  v_request_id uuid;
BEGIN
  IF v_requester_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_target_id IS NULL OR p_target_id = v_requester_id THEN
    RAISE EXCEPTION 'Invalid follow request target';
  END IF;

  SELECT profile_privacy
  INTO v_profile_privacy
  FROM public.profiles
  WHERE id = p_target_id;

  IF NOT FOUND OR v_profile_privacy <> 'followers' THEN
    RAISE EXCEPTION 'This profile is not accepting follow requests';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.subscription_restrictions r
    WHERE r.owner_id = p_target_id
      AND r.restricted_user_id = v_requester_id
  ) THEN
    RAISE EXCEPTION 'You are restricted from following this profile';
  END IF;
  IF public.is_user_banned(v_requester_id) THEN
    RAISE EXCEPTION 'Banned users cannot follow profiles';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.subscriber_id = v_requester_id
      AND s.target_user_id = p_target_id
  ) THEN
    RAISE EXCEPTION 'You already follow this profile';
  END IF;

  INSERT INTO public.follow_requests (requester_id, target_user_id)
  VALUES (v_requester_id, p_target_id)
  ON CONFLICT (requester_id, target_user_id) DO NOTHING
  RETURNING id INTO v_request_id;

  IF v_request_id IS NULL THEN
    SELECT id INTO v_request_id
    FROM public.follow_requests
    WHERE requester_id = v_requester_id
      AND target_user_id = p_target_id;
  END IF;

  RETURN v_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_follow_request(
  p_request_id uuid,
  p_accept boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_requester_id uuid;
  v_target_id uuid;
  v_profile_privacy text;
BEGIN
  SELECT requester_id, target_user_id
  INTO v_requester_id, v_target_id
  FROM public.follow_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF auth.uid() IS NULL OR auth.uid() <> v_target_id THEN
    RAISE EXCEPTION 'Only the profile owner can respond to this request';
  END IF;

  IF p_accept THEN
    SELECT profile_privacy
    INTO v_profile_privacy
    FROM public.profiles
    WHERE id = v_target_id;

    IF v_profile_privacy <> 'followers'
       OR EXISTS (
         SELECT 1
         FROM public.subscription_restrictions r
         WHERE r.owner_id = v_target_id
           AND r.restricted_user_id = v_requester_id
       ) THEN
      DELETE FROM public.follow_requests WHERE id = p_request_id;
      RETURN false;
    END IF;

    INSERT INTO public.subscriptions (subscriber_id, target_user_id)
    VALUES (v_requester_id, v_target_id)
    ON CONFLICT (subscriber_id, target_user_id) DO NOTHING;
  ELSE
    INSERT INTO public.subscription_restrictions (owner_id, restricted_user_id)
    VALUES (v_target_id, v_requester_id)
    ON CONFLICT (owner_id, restricted_user_id) DO NOTHING;

    DELETE FROM public.subscriptions
    WHERE subscriber_id = v_requester_id
      AND target_user_id = v_target_id;
  END IF;

  DELETE FROM public.follow_requests WHERE id = p_request_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.request_profile_follow(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_to_follow_request(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_profile_follow(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_follow_request(uuid, boolean)
  TO authenticated;

COMMIT;
