import { supabase } from './supabase';
import {
  PHOTO_BUCKET,
  PHOTO_CACHE_CONTROL_SECONDS,
  USE_SUPABASE_IMAGE_TRANSFORMATIONS,
  getPhotoThumbnailStoragePath,
} from './photoImageDelivery';
import { createPhotoThumbnail } from './photoUploadValidation';

export async function uploadPhotoAssets(
  storagePath: string,
  imageFile: File
): Promise<void> {
  const thumbnailFile = USE_SUPABASE_IMAGE_TRANSFORMATIONS
    ? null
    : await createPhotoThumbnail(imageFile);
  const storage = supabase.storage.from(PHOTO_BUCKET);

  const { error: originalError } = await storage.upload(storagePath, imageFile, {
    cacheControl: PHOTO_CACHE_CONTROL_SECONDS,
    upsert: false,
  });
  if (originalError) {
    throw new Error(
      `Storage upload failed (${originalError.message}). Ensure the "photos" bucket and policies from the SQL script are active.`
    );
  }

  if (!thumbnailFile) return;

  const thumbnailPath = getPhotoThumbnailStoragePath(storagePath);
  const { error: thumbnailError } = await storage.upload(
    thumbnailPath,
    thumbnailFile,
    {
      cacheControl: PHOTO_CACHE_CONTROL_SECONDS,
      upsert: false,
    }
  );
  if (!thumbnailError) return;

  const { error: cleanupError } = await storage.remove([storagePath]);
  if (cleanupError) {
    throw new Error(
      `Thumbnail upload failed (${thumbnailError.message}); original cleanup failed (${cleanupError.message}).`
    );
  }
  throw new Error(`Thumbnail upload failed (${thumbnailError.message}).`);
}
