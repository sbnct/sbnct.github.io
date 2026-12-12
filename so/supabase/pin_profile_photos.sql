ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS photos_profile_pinned_created_idx
  ON public.photos (user_id, is_pinned DESC, created_at DESC);
