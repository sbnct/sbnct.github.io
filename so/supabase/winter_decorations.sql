ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS winter_decorations jsonb;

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
NOTIFY pgrst, 'reload schema';
