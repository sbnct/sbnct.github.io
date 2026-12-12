import { supabase } from './supabase';
import {
  PHOTO_BUCKET,
  PHOTO_CACHE_CONTROL_SECONDS,
  getPhotoThumbnailStoragePath,
} from './photoImageDelivery';
import { sanitizeFilename } from './utils';

export async function uploadPhotoAssets(
  storagePath: string,
  imageFile: File
): Promise<void> {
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
}

export async function saveRetouchedPhoto(
  userId: string,
  photo: { id: string; title: string; storage_path: string | null },
  file: File
): Promise<{ imageUrl: string; storagePath: string; cleanupError: string | null }> {
  const storage = supabase.storage.from(PHOTO_BUCKET);
  const storagePath = `${userId}/${Date.now()}-edited-${sanitizeFilename(file.name || `${photo.title}.jpg`)}`;
  const { error: uploadError } = await storage.upload(storagePath, file, {
    cacheControl: PHOTO_CACHE_CONTROL_SECONDS,
    upsert: false,
  });
  if (uploadError) {
    throw new Error(`Could not upload the retouched photo: ${uploadError.message}`);
  }

  const imageUrl = storage.getPublicUrl(storagePath).data.publicUrl;
  const { error: updateError } = await supabase
    .from('photos')
    .update({ image_url: imageUrl, storage_path: storagePath })
    .eq('id', photo.id)
    .eq('user_id', userId);
  if (updateError) {
    const { error: cleanupUploadError } = await storage.remove([storagePath]);
    const cleanupMessage = cleanupUploadError
      ? ` The new upload could not be removed: ${cleanupUploadError.message}`
      : '';
    throw new Error(`Could not save the retouched photo: ${updateError.message}.${cleanupMessage}`);
  }

  if (!photo.storage_path) {
    return { imageUrl, storagePath, cleanupError: null };
  }

  const { error: cleanupError } = await storage.remove([
    photo.storage_path,
    getPhotoThumbnailStoragePath(photo.storage_path),
  ]);
  return {
    imageUrl,
    storagePath,
    cleanupError: cleanupError?.message || null,
  };
}
