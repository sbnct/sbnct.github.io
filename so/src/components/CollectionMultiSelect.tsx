import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FolderPlus } from 'lucide-react';
import { Collection } from '../types';

interface CollectionMultiSelectProps {
  collections: Collection[];
  selectedIds: string[];
  onChange: (selectedIds: string[]) => void;
  ariaLabel: string;
  onCreateNew?: () => void;
  disabled?: boolean;
}

export const CollectionMultiSelect: React.FC<CollectionMultiSelectProps> = ({
  collections,
  selectedIds,
  onChange,
  ariaLabel,
  onCreateNew,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedCollections = collections.filter((collection) =>
    selectedIds.includes(collection.id)
  );
  const label =
    selectedCollections.length === 0
      ? 'Unsorted'
      : selectedCollections.length === 1
        ? selectedCollections[0].name
        : `${selectedCollections.length} collections selected`;

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () =>
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [isOpen]);

  const toggleCollection = (collectionId: string) => {
    onChange(
      selectedIds.includes(collectionId)
        ? selectedIds.filter((id) => id !== collectionId)
        : [...selectedIds, collectionId]
    );
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        disabled={disabled}
        onClick={() => setIsOpen((open) => !open)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 text-left text-sm text-[#0A0A0A] disabled:opacity-50"
      >
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full z-40 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-black/[0.1] bg-white p-1.5 shadow-xl">
          {collections.length > 0 ? (
            collections.map((collection) => {
              const checked = selectedIds.includes(collection.id);
              return (
                <label
                  key={collection.id}
                  className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-[#0A0A0A] hover:bg-[#F5F5F7]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCollection(collection.id)}
                    className="h-4 w-4 shrink-0 accent-[#0A0A0A]"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {collection.name}
                  </span>
                  {checked && <Check className="h-3.5 w-3.5 shrink-0" />}
                </label>
              );
            })
          ) : (
            <p className="px-2.5 py-2 text-xs text-[#737373]">
              No collections yet.
            </p>
          )}
          {onCreateNew && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onCreateNew();
              }}
              className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Create new collection
            </button>
          )}
        </div>
      )}
    </div>
  );
};
