import { supabase } from './supabase';
import {
  PHOTO_BUCKET,
  PHOTO_CACHE_CONTROL_SECONDS,
  getPhotoThumbnailStoragePath,
} from './photoImageDelivery';
import { sanitizeFilename } from './utils';
import type { Photo, PhotoEditState } from '../types';

export function getPhotoAssetStoragePaths(
  photo: Pick<Photo, 'storage_path' | 'original_storage_path'>
): string[] {
  const storagePaths = new Set(
    [photo.storage_path, photo.original_storage_path].filter(
      (path): path is string => Boolean(path)
    )
  );
  return Array.from(storagePaths).flatMap((path) => [
    path,
    getPhotoThumbnailStoragePath(path),
  ]);
}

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
  photo: Pick<
    Photo,
    | 'id'
    | 'title'
    | 'image_url'
    | 'storage_path'
    | 'original_image_url'
    | 'original_storage_path'
  >,
  file: File,
  editState: PhotoEditState
): Promise<{
  imageUrl: string;
  storagePath: string;
  originalImageUrl: string;
  originalStoragePath: string | null;
  editState: PhotoEditState;
  cleanupError: string | null;
}> {
  const storage = supabase.storage.from(PHOTO_BUCKET);
  const safeName = sanitizeFilename(file.name || `${photo.title}.jpg`);
  const storagePath = `${userId}/${Date.now()}-edited-${safeName}`;
  const { error: uploadError } = await storage.upload(storagePath, file, {
    cacheControl: PHOTO_CACHE_CONTROL_SECONDS,
    upsert: false,
  });
  if (uploadError) {
    throw new Error(`Could not upload the retouched photo: ${uploadError.message}`);
  }

  const imageUrl = storage.getPublicUrl(storagePath).data.publicUrl;
  const originalImageUrl = photo.original_image_url || photo.image_url;
  const originalStoragePath = photo.original_storage_path || photo.storage_path;
  const { error: updateError } = await supabase
    .from('photos')
    .update({
      image_url: imageUrl,
      storage_path: storagePath,
      original_image_url: originalImageUrl,
      original_storage_path: originalStoragePath,
      retouch_state: editState,
    })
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
    return {
      imageUrl,
      storagePath,
      originalImageUrl,
      originalStoragePath,
      editState,
      cleanupError: null,
    };
  }

  const cleanupPaths =
    photo.storage_path === originalStoragePath
      ? []
      : getPhotoAssetStoragePaths({
          storage_path: photo.storage_path,
          original_storage_path: null,
        });
  const { error: cleanupError } = cleanupPaths.length
    ? await storage.remove(cleanupPaths)
    : { error: null };
  return {
    imageUrl,
    storagePath,
    originalImageUrl,
    originalStoragePath,
    editState,
    cleanupError: cleanupError?.message || null,
  };
}
