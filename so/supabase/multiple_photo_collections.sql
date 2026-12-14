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

CREATE INDEX IF NOT EXISTS photos_collection_ids_gin_idx
  ON public.photos USING GIN (collection_ids);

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

DROP TRIGGER IF EXISTS trg_remove_deleted_collection_from_photos
  ON public.collections;
CREATE TRIGGER trg_remove_deleted_collection_from_photos
  AFTER DELETE ON public.collections
  FOR EACH ROW
  EXECUTE FUNCTION public.remove_deleted_collection_from_photos();
