import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Redo2,
  RotateCcw,
  Undo2,
  WandSparkles,
  X,
} from 'lucide-react';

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

const CROP_PRESETS = [
  { label: 'Free', ratio: null },
  { label: 'Original', ratio: 'original' },
  { label: '1:1', ratio: 1 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '16:9', ratio: 16 / 9 },
] as const;

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface EditState {
  effect: PhotoEffect;
  rotation: number;
  crop: CropRect;
}

interface CropDrag {
  handle: string;
  startX: number;
  startY: number;
  frameWidth: number;
  frameHeight: number;
  sourceRatio: number;
  startState: EditState;
}

interface PhotoEditorProps {
  imageUrl: string;
  fileName: string;
  onClose: () => void;
  onSave: (file: File) => Promise<void> | void;
}

const INITIAL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };
const INITIAL_EDIT: EditState = {
  effect: 'Original',
  rotation: 0,
  crop: INITIAL_CROP,
};
const MIN_CROP_SIZE = 0.16;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not load this photo for editing.'));
    image.src = src;
  });
}

const MAX_EDIT_FILE_SIZE = 10 * 1024 * 1024;
const MAX_EDIT_DIMENSION = 2048;

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, encoded] = dataUrl.split(',', 2);
  if (!header || !encoded) throw new Error('Could not export the edited photo.');
  const mimeType = header.match(/^data:([^;]+)/)?.[1] || 'image/jpeg';
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const fallbackToDataUrl = () => {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)));
      } catch (error) {
        reject(
          error instanceof Error
            ? error
            : new Error('Could not export the edited photo.')
        );
      }
    };

    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else fallbackToDataUrl();
      }, 'image/jpeg', quality);
    } catch {
      fallbackToDataUrl();
    }
  });
}

function applyPixelEffect(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  effect: PhotoEffect
): void {
  if (effect === 'Original') return;

  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = imageData.data;
  const settings = {
    saturation:
      effect.startsWith('Vivid') ? (effect === 'Vivid Cool' ? 1.45 : 1.55)
      : effect.startsWith('Dramatic') ? (effect === 'Dramatic Warm' ? 0.9 : 0.85)
      : 0,
    contrast:
      effect === 'Noir' ? 1.65
      : effect === 'Silvertone' ? 1.2
      : effect.startsWith('Dramatic') ? 1.4
      : effect.startsWith('Vivid') ? 1.08
      : 1,
    brightness:
      effect === 'Noir' ? 0.9 : effect === 'Silvertone' ? 1.08 : 1,
    warmth:
      effect.endsWith('Warm') ? 9
      : effect.endsWith('Cool') ? -8
      : 0,
  };
  const clampChannel = (value: number) => Math.min(255, Math.max(0, value));

  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    const saturatedRed = luminance + (red - luminance) * settings.saturation;
    const saturatedGreen = luminance + (green - luminance) * settings.saturation;
    const saturatedBlue = luminance + (blue - luminance) * settings.saturation;
    pixels[index] = clampChannel(
      (saturatedRed - 128) * settings.contrast +
        128 +
        settings.warmth +
        (effect === 'Vivid Cool' || effect === 'Dramatic Cool' ? -2 : 0)
    ) * settings.brightness;
    pixels[index + 1] = clampChannel(
      (saturatedGreen - 128) * settings.contrast +
        128 +
        (effect.endsWith('Warm') || effect.endsWith('Cool') ? 1 : 0)
    ) * settings.brightness;
    pixels[index + 2] = clampChannel(
      (saturatedBlue - 128) * settings.contrast +
        128 -
        settings.warmth
    ) * settings.brightness;
  }

  context.putImageData(imageData, 0, 0);
}

async function renderEditedImage(image: HTMLImageElement, edit: EditState): Promise<Blob> {
  const sx = edit.crop.x * image.width;
  const sy = edit.crop.y * image.height;
  const sw = edit.crop.width * image.width;
  const sh = edit.crop.height * image.height;
  const radians = (edit.rotation * Math.PI) / 180;
  const rotatedWidth =
    Math.abs(sw * Math.cos(radians)) + Math.abs(sh * Math.sin(radians));
  const rotatedHeight =
    Math.abs(sw * Math.sin(radians)) + Math.abs(sh * Math.cos(radians));
  const outputScale = Math.min(
    1,
    MAX_EDIT_DIMENSION / Math.max(rotatedWidth, rotatedHeight)
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rotatedWidth * outputScale));
  canvas.height = Math.max(1, Math.round(rotatedHeight * outputScale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error('Could not prepare the edited photo.'));

  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(radians);
  context.scale(outputScale, outputScale);
  context.drawImage(image, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  applyPixelEffect(context, canvas, edit.effect);

  for (const quality of [0.9, 0.82, 0.74, 0.66]) {
    const blob = await canvasToBlob(canvas, quality);
    if (blob.size <= MAX_EDIT_FILE_SIZE) return blob;
  }

  throw new Error('This photo is still too large to save after compression.');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const PhotoEditor: React.FC<PhotoEditorProps> = ({
  imageUrl,
  fileName,
  onClose,
  onSave,
}) => {
  const [edit, setEdit] = useState<EditState>(INITIAL_EDIT);
  const [undoStack, setUndoStack] = useState<EditState[]>([]);
  const [redoStack, setRedoStack] = useState<EditState[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceRatio, setSourceRatio] = useState(1);
  const cropFrameRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<CropDrag | null>(null);
  const rotationStartRef = useRef<EditState | null>(null);
  const selectedFilter = useMemo(
    () => EFFECTS.find((option) => option.name === edit.effect)?.filter || 'none',
    [edit.effect]
  );
  const rotatedImageBounds = useMemo(() => {
    const radians = (edit.rotation * Math.PI) / 180;
    const width =
      Math.abs(sourceRatio * Math.cos(radians)) + Math.abs(Math.sin(radians));
    const height =
      Math.abs(sourceRatio * Math.sin(radians)) + Math.abs(Math.cos(radians));
    return { width, height, ratio: height > 0 ? width / height : sourceRatio };
  }, [edit.rotation, sourceRatio]);

  const applyEdit = (nextEdit: EditState) => {
    setUndoStack((previous) => [...previous.slice(-29), edit]);
    setRedoStack([]);
    setEdit(nextEdit);
  };

  const handleUndo = () => {
    const prior = undoStack[undoStack.length - 1];
    if (!prior) return;
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, edit]);
    setEdit(prior);
  };

  const handleRedo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([...undoStack.slice(-29), edit]);
    setEdit(next);
  };

  const handleRevert = () => applyEdit(INITIAL_EDIT);

  const startRotation = () => {
    if (!rotationStartRef.current) rotationStartRef.current = edit;
  };

  const changeRotation = (rotation: number) => {
    startRotation();
    setEdit((current) => ({ ...current, rotation }));
  };

  const finishRotation = () => {
    const startingEdit = rotationStartRef.current;
    rotationStartRef.current = null;
    if (!startingEdit || startingEdit.rotation === edit.rotation) return;
    setUndoStack((previous) => [...previous.slice(-29), startingEdit]);
    setRedoStack([]);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [edit, handleRedo, handleUndo, onClose, redoStack, saving, undoStack]);

  const setCropPreset = (preset: (typeof CROP_PRESETS)[number]) => {
    if (preset.ratio === null) {
      applyEdit({ ...edit, crop: INITIAL_CROP });
      return;
    }

    const targetRatio =
      preset.ratio === 'original' ? sourceRatio : preset.ratio;
    const width = Math.min(1, targetRatio / sourceRatio);
    const height = Math.min(1, sourceRatio / targetRatio);
    applyEdit({
      ...edit,
      crop: {
        x: (1 - width) / 2,
        y: (1 - height) / 2,
        width,
        height,
      },
    });
  };

  const beginCropDrag = (
    event: React.PointerEvent<Element>,
    handle: string
  ) => {
    event.preventDefault();
    const bounds = cropFrameRef.current?.getBoundingClientRect();
    if (!bounds) return;
    cropFrameRef.current?.setPointerCapture(event.pointerId);
    cropDragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      frameWidth: bounds.width,
      frameHeight: bounds.height,
      sourceRatio,
      startState: edit,
    };
  };

  const moveCrop = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    const radians = (drag.startState.rotation * Math.PI) / 180;
    const visualDx = event.clientX - drag.startX;
    const visualDy = event.clientY - drag.startY;
    const sourceDx =
      visualDx * Math.cos(radians) + visualDy * Math.sin(radians);
    const sourceDy =
      -visualDx * Math.sin(radians) + visualDy * Math.cos(radians);
    const sourceWidth =
      (drag.frameWidth * drag.sourceRatio) / rotatedImageBounds.width;
    const sourceHeight = drag.frameHeight / rotatedImageBounds.height;
    const dx = sourceDx / sourceWidth;
    const dy = sourceDy / sourceHeight;
    const initial = drag.startState.crop;
    let next = { ...initial };

    if (drag.handle === 'move') {
      next.x = clamp(initial.x + dx, 0, 1 - initial.width);
      next.y = clamp(initial.y + dy, 0, 1 - initial.height);
    } else {
      if (drag.handle.includes('w')) {
        const x = clamp(initial.x + dx, 0, initial.x + initial.width - MIN_CROP_SIZE);
        next.width = initial.width + initial.x - x;
        next.x = x;
      }
      if (drag.handle.includes('e')) {
        next.width = clamp(initial.width + dx, MIN_CROP_SIZE, 1 - initial.x);
      }
      if (drag.handle.includes('n')) {
        const y = clamp(initial.y + dy, 0, initial.y + initial.height - MIN_CROP_SIZE);
        next.height = initial.height + initial.y - y;
        next.y = y;
      }
      if (drag.handle.includes('s')) {
        next.height = clamp(initial.height + dy, MIN_CROP_SIZE, 1 - initial.y);
      }
    }

    setEdit({ ...drag.startState, crop: next });
  };

  const finishCropDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    cropDragRef.current = null;
    if (cropFrameRef.current?.hasPointerCapture(event.pointerId)) {
      cropFrameRef.current.releasePointerCapture(event.pointerId);
    }
    const previousCrop = drag.startState.crop;
    if (
      edit.crop.x === previousCrop.x &&
      edit.crop.y === previousCrop.y &&
      edit.crop.width === previousCrop.width &&
      edit.crop.height === previousCrop.height
    ) {
      return;
    }
    setUndoStack((previous) => [...previous.slice(-29), drag.startState]);
    setRedoStack([]);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const image = await loadImage(imageUrl);
      const blob = await renderEditedImage(image, edit);
      if (blob.size > MAX_EDIT_FILE_SIZE) {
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
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:flex-nowrap sm:px-6 sm:py-3">
        <div className="flex items-center gap-2">
          <WandSparkles className="h-4 w-4" />
          <h2 className="text-sm font-semibold">Retouch</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleRevert}
            disabled={saving}
            aria-label="Revert all edits"
            title="Revert all edits"
            className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs hover:bg-white/10 disabled:opacity-40 sm:px-3"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Revert</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0 || saving}
            aria-label="Undo"
            title="Undo"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs hover:bg-white/10 disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0 || saving}
            aria-label="Redo"
            title="Redo"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs hover:bg-white/10 disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
            <span>Redo</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close photo editor"
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3 sm:p-4">
        <div
          ref={cropFrameRef}
          className="relative overflow-hidden rounded-xl bg-black"
          style={{
            aspectRatio: String(rotatedImageBounds.ratio),
            width: `min(90vw, ${42 * rotatedImageBounds.ratio}vh)`,
            height: `min(42vh, ${(90 / rotatedImageBounds.ratio).toFixed(2)}vw)`,
            touchAction: 'none',
          }}
          onPointerMove={moveCrop}
          onPointerUp={finishCropDrag}
          onPointerCancel={finishCropDrag}
        >
          <img
            src={imageUrl}
            alt="Photo preview"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalHeight > 0) setSourceRatio(naturalWidth / naturalHeight);
            }}
            className="absolute left-1/2 top-1/2 object-fill transition-transform duration-200"
            style={{
              filter: selectedFilter,
              width: `${(sourceRatio / rotatedImageBounds.width) * 100}%`,
              height: `${(1 / rotatedImageBounds.height) * 100}%`,
              transform: `translate(-50%, -50%) rotate(${edit.rotation}deg)`,
            }}
          />
          <div
            className="absolute left-1/2 top-1/2"
            style={{
              width: `${(sourceRatio / rotatedImageBounds.width) * 100}%`,
              height: `${(1 / rotatedImageBounds.height) * 100}%`,
              transform: `translate(-50%, -50%) rotate(${edit.rotation}deg)`,
            }}
          >
            <div
              className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
              style={{
                left: `${edit.crop.x * 100}%`,
                top: `${edit.crop.y * 100}%`,
                width: `${edit.crop.width * 100}%`,
                height: `${edit.crop.height * 100}%`,
                touchAction: 'none',
              }}
              onPointerDown={(event) => beginCropDrag(event, 'move')}
            >
              {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                <button
                  key={handle}
                  type="button"
                  aria-label={`Resize crop ${handle}`}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    beginCropDrag(event, handle);
                  }}
                  className={`absolute z-10 h-7 w-7 rounded-sm border-2 border-black bg-white shadow sm:h-6 sm:w-6 ${
                    handle.includes('n') ? 'top-0' : 'bottom-0'
                  } ${handle.includes('w') ? 'left-0' : 'right-0'}`}
                />
              ))}
            </div>
          </div>
        </div>
      </main>

      <section className="max-h-[45vh] shrink-0 space-y-3 overflow-y-auto border-t border-white/10 bg-[#181818] px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:max-h-[42vh] sm:space-y-4 sm:px-6 sm:py-4">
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
                aria-pressed={edit.effect === option.name}
                onClick={() => applyEdit({ ...edit, effect: option.name })}
                className={`min-h-10 shrink-0 rounded-xl border px-3 py-2 text-xs transition-colors ${
                  edit.effect === option.name
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 hover:bg-white/10'
                }`}
              >
                {option.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium">
              <Crop className="h-3.5 w-3.5" />
              Crop · drag inside to move, corners to resize
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {CROP_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCropPreset(preset)}
                  className="min-h-10 shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-2 flex items-center justify-between gap-2 text-xs font-medium">
              <span className="flex items-center gap-2">
                <RotateCcw className="h-3.5 w-3.5" />
                Straighten
              </span>
              <span className="tabular-nums">{edit.rotation}°</span>
            </span>
            <input
              type="range"
              min="-45"
              max="45"
              value={edit.rotation}
              onPointerDown={startRotation}
              onPointerUp={finishRotation}
              onPointerCancel={finishRotation}
              onKeyDown={startRotation}
              onKeyUp={finishRotation}
              onChange={(event) => changeRotation(Number(event.target.value))}
              className="min-h-10 w-full accent-white"
            />
          </label>
        </div>

        {error && <p className="text-xs text-red-300">{error}</p>}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-xs font-semibold text-black hover:bg-white/90 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save edit'}
          </button>
        </div>
      </section>
    </div>
  );
};
