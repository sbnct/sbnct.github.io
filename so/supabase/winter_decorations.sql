ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS winter_decorations jsonb;

NOTIFY pgrst, 'reload schema';
