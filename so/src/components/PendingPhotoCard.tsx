import React, { useEffect } from 'react';
import { Trash2, WandSparkles } from 'lucide-react';

interface PendingPhotoCardProps {
  imageUrl: string;
  title: string;
  number: number;
  onOpen: () => void;
  onRemove: () => void;
  onRetouch: () => void;
  onTitleChange?: (title: string) => void;
}

export const PendingPhotoCard: React.FC<PendingPhotoCardProps> = ({
  imageUrl,
  title,
  number,
  onOpen,
  onRemove,
  onRetouch,
  onTitleChange,
}) => (
  <div className="rounded-2xl border border-black/[0.08] bg-[#FAFAFA] p-3">
    <div className="relative mx-auto flex aspect-square w-full max-w-sm items-center justify-center overflow-hidden rounded-xl bg-[#F0F0F0]">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`View ${title || `photo ${number}`} full screen`}
        className="flex h-full w-full items-center justify-center focus-visible:outline-2 focus-visible:outline-black"
      >
        <img src={imageUrl} alt={title} className="h-full w-full object-contain" />
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${title || `photo ${number}`}`}
        title="Remove photo"
        className="absolute left-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black"
      >
        <Trash2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onRetouch}
        aria-label={`Retouch ${title || `photo ${number}`}`}
        title="Retouch photo"
        className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black"
      >
        <WandSparkles className="h-4 w-4" />
      </button>
    </div>
    <div className="mt-3">
      <label className="mb-1.5 block text-[11px] font-medium text-[#737373]">
        Photo {number} name
      </label>
      {onTitleChange ? (
        <input
          type="text"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="Photo name"
          className="w-full min-h-[40px] rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-base outline-none focus:border-[#0A0A0A] md:text-xs"
        />
      ) : (
        <p className="truncate text-sm font-medium text-[#0A0A0A]">
          {title || `Photo ${number}`}
        </p>
      )}
    </div>
  </div>
);

interface PhotoLightboxProps {
  imageUrl: string;
  title: string;
  onClose: () => void;
}

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  imageUrl,
  title,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/95 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Full-screen preview of ${title}`}
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close full-screen photo"
        className="absolute right-4 top-4 z-10 rounded-full bg-white/15 px-4 py-2 text-xs font-medium text-white hover:bg-white/25"
      >
        Close
      </button>
      <img
        src={imageUrl}
        alt={title}
        className="max-h-full max-w-full object-contain"
        onClick={(event) => event.stopPropagation()}
      />
    </div>
  );
};
