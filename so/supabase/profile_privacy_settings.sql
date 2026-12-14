-- Apply after the existing Supabase schema.sql.
-- Adds profile privacy, follow requests, and database-enforced visibility.
-- Note: the existing photos bucket is public; previously exposed direct image URLs
-- remain accessible until photo storage is migrated to private signed URLs.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_privacy text NOT NULL DEFAULT 'public';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS winter_decorations jsonb;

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
