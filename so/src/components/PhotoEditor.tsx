import React, { useEffect, useMemo, useState } from 'react';
import { Check, Crop, RotateCcw, WandSparkles, X } from 'lucide-react';

export type PhotoEffect =
  | 'Original'
  | 'Vivid'
  | 'Vivid Warm'
  | 'Vivid Cool'
  | 'Dramatic'
  | 'Dramatic Warm'
  | 'Dramatic Cool'
  | 'Mono'
  | 'Silvertone'
  | 'Noir';

const EFFECTS: { name: PhotoEffect; filter: string }[] = [
  { name: 'Original', filter: 'none' },
  { name: 'Vivid', filter: 'saturate(1.55) contrast(1.08)' },
  { name: 'Vivid Warm', filter: 'saturate(1.55) contrast(1.08) sepia(0.18)' },
  { name: 'Vivid Cool', filter: 'saturate(1.45) contrast(1.08) hue-rotate(10deg)' },
  { name: 'Dramatic', filter: 'saturate(0.85) contrast(1.45)' },
  { name: 'Dramatic Warm', filter: 'saturate(0.9) contrast(1.4) sepia(0.2)' },
  { name: 'Dramatic Cool', filter: 'saturate(0.8) contrast(1.45) hue-rotate(12deg)' },
  { name: 'Mono', filter: 'grayscale(1)' },
  { name: 'Silvertone', filter: 'grayscale(1) contrast(1.2) brightness(1.08)' },
  { name: 'Noir', filter: 'grayscale(1) contrast(1.65) brightness(0.9)' },
];

const ASPECT_RATIOS = [
  { label: 'Original', value: 'original' },
  { label: '1:1', value: '1/1' },
  { label: '4:3', value: '4/3' },
  { label: '16:9', value: '16/9' },
];

interface PhotoEditorProps {
  imageUrl: string;
  fileName: string;
  onClose: () => void;
  onSave: (file: File) => Promise<void> | void;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not load this photo for editing.'));
    image.src = src;
  });
}

function renderEditedImage(
  image: HTMLImageElement,
  filter: string,
  rotation: number,
  aspectRatio: string
): Promise<Blob> {
  const radians = (rotation * Math.PI) / 180;
  const rotatedWidth =
    Math.abs(image.width * Math.cos(radians)) +
    Math.abs(image.height * Math.sin(radians));
  const rotatedHeight =
    Math.abs(image.width * Math.sin(radians)) +
    Math.abs(image.height * Math.cos(radians));
  const ratio =
    aspectRatio === 'original'
      ? image.width / image.height
      : aspectRatio.split('/').map(Number).reduce((a, b) => a / b);
  const canvasWidth = Math.min(rotatedWidth, rotatedHeight * ratio);
  const canvasHeight = canvasWidth / ratio;
  const scale = Math.max(canvasWidth / rotatedWidth, canvasHeight / rotatedHeight);
  const outputScale = Math.min(1, 4096 / Math.max(canvasWidth, canvasHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(canvasWidth * outputScale));
  canvas.height = Math.max(1, Math.round(canvasHeight * outputScale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error('Could not prepare the edited photo.'));

  context.filter = filter;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(radians);
  context.scale(scale * outputScale, scale * outputScale);
  context.drawImage(image, -image.width / 2, -image.height / 2);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not export the edited photo.'))),
      'image/jpeg',
      0.94
    );
  });
}

export const PhotoEditor: React.FC<PhotoEditorProps> = ({
  imageUrl,
  fileName,
  onClose,
  onSave,
}) => {
  const [effect, setEffect] = useState<PhotoEffect>('Original');
  const [rotation, setRotation] = useState(0);
  const [aspectRatio, setAspectRatio] = useState('original');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceRatio, setSourceRatio] = useState(1);
  const selectedFilter = useMemo(
    () => EFFECTS.find((option) => option.name === effect)?.filter || 'none',
    [effect]
  );
  const ratio = useMemo(() => {
    if (aspectRatio === 'original') return sourceRatio;
    const [width, height] = aspectRatio.split('/').map(Number);
    return width / height;
  }, [aspectRatio, sourceRatio]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const image = await loadImage(imageUrl);
      const blob = await renderEditedImage(image, selectedFilter, rotation, aspectRatio);
      if (blob.size > 10 * 1024 * 1024) {
        throw new Error('Edited photo must be smaller than 10 MB.');
      }
      const baseName = fileName.replace(/\.[^/.]+$/, '') || 'photo';
      await onSave(new File([blob], `${baseName}-edited.jpg`, { type: 'image/jpeg' }));
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'Could not save this edit.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-[#101010] text-white animate-modal-backdrop"
      role="region"
      aria-label="Photo editor"
      onClick={(event) => event.stopPropagation()}
    >
      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 border-b border-white/10">
        <div className="flex items-center gap-2">
          <WandSparkles className="h-4 w-4" />
          <h2 className="text-sm font-semibold">Retouch</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label="Close photo editor"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
        <div
          className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl bg-black"
          style={{
            aspectRatio: String(ratio),
            width: `min(90vw, ${72 * ratio}vh)`,
            height: `min(72vh, ${(90 / ratio).toFixed(2)}vw)`,
          }}
        >
          <img
            src={imageUrl}
            alt="Photo preview"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalHeight > 0) setSourceRatio(naturalWidth / naturalHeight);
            }}
            className="h-full w-full object-cover transition-transform duration-200"
            style={{
              filter: selectedFilter,
              transform: `rotate(${rotation}deg)`,
            }}
          />
        </div>
      </main>

      <section className="max-h-[42vh] shrink-0 space-y-4 overflow-y-auto border-t border-white/10 bg-[#181818] px-4 py-4 sm:px-6">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium">
            <WandSparkles className="h-3.5 w-3.5" />
            Effects
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {EFFECTS.map((option) => (
              <button
                key={option.name}
                type="button"
                aria-pressed={effect === option.name}
                onClick={() => setEffect(option.name)}
                className={`shrink-0 rounded-xl border px-3 py-2 text-xs transition-colors ${
                  effect === option.name
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 hover:bg-white/10'
                }`}
              >
                {option.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium">
              <Crop className="h-3.5 w-3.5" />
              Crop
            </div>
            <div className="flex flex-wrap gap-2">
              {ASPECT_RATIOS.map((ratio) => (
                <button
                  key={ratio.value}
                  type="button"
                  aria-pressed={aspectRatio === ratio.value}
                  onClick={() => setAspectRatio(ratio.value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                    aspectRatio === ratio.value
                      ? 'border-white bg-white text-black'
                      : 'border-white/15 hover:bg-white/10'
                  }`}
                >
                  {ratio.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-2 flex items-center gap-2 text-xs font-medium">
              <RotateCcw className="h-3.5 w-3.5" />
              Straighten: {rotation}°
            </span>
            <input
              type="range"
              min="-45"
              max="45"
              value={rotation}
              onChange={(event) => setRotation(Number(event.target.value))}
              className="w-full accent-white"
            />
          </label>
        </div>

        {error && <p className="text-xs text-red-300">{error}</p>}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-4 text-xs font-semibold text-black hover:bg-white/90 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Saving…' : 'Save edit'}
          </button>
        </div>
      </section>
    </div>
  );
};
