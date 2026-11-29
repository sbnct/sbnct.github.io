export const MAX_PHOTO_FILE_SIZE_BYTES = 10 * 1024 * 1024;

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

  let dimensions: { width: number; height: number };
  try {
    dimensions = await readImageDimensions(file);
  } catch {
    return `${file.name} could not be read as an image.`;
  }

  const isPortrait = dimensions.height > dimensions.width;
  const maxWidth = isPortrait ? 768 : 1024;
  const maxHeight = isPortrait ? 1024 : 768;

  if (dimensions.width > maxWidth || dimensions.height > maxHeight) {
    return `${file.name} is ${dimensions.width} × ${dimensions.height} px; maximum dimensions are ${maxWidth} × ${maxHeight} px.`;
  }

  return null;
}
