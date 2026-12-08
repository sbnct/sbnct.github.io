export const MAX_PHOTO_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_STORED_PHOTO_DIMENSION = 2048;
const WEBP_QUALITY = 0.82;

function readImageDimensions(
  file: File
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    const cleanUp = () => {
      URL.revokeObjectURL(objectUrl);
      image.onload = null;
      image.onerror = null;
    };

    image.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = image;
      cleanUp();
      if (width <= 0 || height <= 0) {
        reject(new Error('Image has invalid dimensions.'));
        return;
      }
      resolve({ width, height });
    };
    image.onerror = () => {
      cleanUp();
      reject(new Error('Image could not be decoded.'));
    };
    image.src = objectUrl;
  });
}

export async function validatePhotoUpload(file: File): Promise<string | null> {
  if (file.size > MAX_PHOTO_FILE_SIZE_BYTES) {
    return `${file.name} is larger than the 10 MB limit.`;
  }

  try {
    await readImageDimensions(file);
  } catch {
    return `${file.name} could not be read as an image.`;
  }

  return null;
}

export async function compressPhotoForUpload(file: File): Promise<File> {
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(`${file.name} could not be decoded.`));
      image.src = objectUrl;
    });

    const sourceWidth = image.naturalWidth;
    const sourceHeight = image.naturalHeight;
    if (sourceWidth <= 0 || sourceHeight <= 0) {
      throw new Error(`${file.name} has invalid dimensions.`);
    }

    if (
      file.type === 'image/webp' &&
      Math.max(sourceWidth, sourceHeight) <= MAX_STORED_PHOTO_DIMENSION
    ) {
      return file;
    }

    const scale = Math.min(
      1,
      MAX_STORED_PHOTO_DIMENSION / Math.max(sourceWidth, sourceHeight)
    );
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not prepare this photo for upload.');
    }

    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (!result) {
            reject(new Error(`${file.name} could not be compressed.`));
            return;
          }
          resolve(result);
        },
        'image/webp',
        WEBP_QUALITY
      );
    });

    if (blob.type !== 'image/webp') {
      throw new Error('This browser does not support WebP photo compression.');
    }
    if (blob.size >= file.size) return file;

    const nameWithoutExtension = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${nameWithoutExtension}.webp`, {
      type: blob.type,
      lastModified: file.lastModified,
    });
  } finally {
    image.onload = null;
    image.onerror = null;
    URL.revokeObjectURL(objectUrl);
  }
}

export function getPhotoUploadErrorMessage(
  error: unknown,
  banNotice: string | null
): string {
  const message = error instanceof Error ? error.message : 'Upload failed.';
  const lowerMessage = message.toLowerCase();
  if (
    banNotice &&
    lowerMessage.includes('row-level security policy') &&
    lowerMessage.includes('table "photos"')
  ) {
    return banNotice;
  }
  return message;
}
