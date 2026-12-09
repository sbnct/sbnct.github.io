import { supabase } from './supabase';
import {
  PHOTO_BUCKET,
  PHOTO_CACHE_CONTROL_SECONDS,
} from './photoImageDelivery';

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
