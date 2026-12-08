import { supabase } from './supabase';

export const PHOTO_BUCKET = 'photos';
export const PHOTO_CACHE_CONTROL_SECONDS = '31536000';
export const USE_SUPABASE_IMAGE_TRANSFORMATIONS =
  import.meta.env.VITE_SUPABASE_IMAGE_TRANSFORMATIONS === 'true';

export function getPhotoThumbnailStoragePath(storagePath: string): string {
  return `${storagePath}.thumb.webp`;
}

function getStoragePath(src: string): string | null {
  const publicObjectPrefix = `/storage/v1/object/public/${PHOTO_BUCKET}/`;
  const renderedImagePrefix = `/storage/v1/render/image/public/${PHOTO_BUCKET}/`;
  const prefix = [publicObjectPrefix, renderedImagePrefix].find((candidate) =>
    src.includes(candidate)
  );

  if (prefix) {
    const pathStart = src.indexOf(prefix) + prefix.length;
    return src.slice(pathStart).split(/[?#]/, 1)[0] || null;
  }

  if (/^(https?:|blob:|data:)/i.test(src)) return null;
  return src.replace(/^\/+/, '').split(/[?#]/, 1)[0] || null;
}

export interface PhotoImageSources {
  primary: string;
  fallback: string;
}

export function getPhotoImageSources(
  src: string,
  options: { width?: number; height?: number; quality: number }
): PhotoImageSources {
  const storagePath = getStoragePath(src);
  if (!storagePath) return { primary: src, fallback: src };

  const originalUrl = /^https?:/i.test(src)
    ? src
    : supabase.storage.from(PHOTO_BUCKET).getPublicUrl(storagePath).data.publicUrl;

  if (USE_SUPABASE_IMAGE_TRANSFORMATIONS) {
    const transform = {
      quality: options.quality,
      ...(options.width ? { width: options.width } : {}),
      ...(options.height ? { height: options.height } : {}),
    };
    const transformedUrl = supabase.storage
      .from(PHOTO_BUCKET)
      .getPublicUrl(storagePath, { transform }).data.publicUrl;
    return { primary: transformedUrl, fallback: originalUrl };
  }

  // Free projects use pre-generated thumbnails; missing legacy thumbnails fall back to originals.
  const thumbnailUrl = supabase.storage
    .from(PHOTO_BUCKET)
    .getPublicUrl(getPhotoThumbnailStoragePath(storagePath))
    .data.publicUrl;
  return { primary: thumbnailUrl, fallback: originalUrl };
}
