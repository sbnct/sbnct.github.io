import React, { useEffect, useRef, useState } from 'react';
import { Gamepad2, Layers, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Collection, PhotoPrivacy } from '../types';
import { sanitizeFilename } from '../lib/utils';
import { CustomDropdown, DropdownOption } from './CustomDropdown';
import { CreateCollectionModal } from './CreateCollectionModal';
import {
  acceptUploadRules,
  formatCooldownDuration,
  getUploadCooldownRemainingMs,
  hasAcceptedUploadRules,
  recordPhotoUploadTimestamp,
  syncUploadCooldownFromServer,
} from '../lib/uploadGuard';
import { RulesModal } from './RulesModal';
import { PlayWhileWaitingModal } from './PlayWhileWaitingModal';
import { LimitedUsersPicker } from './LimitedUsersPicker';
import { SlidingTabs } from './SlidingTabs';
import { ModalPortal, useModalPresence } from './ModalPortal';
import {
  compressPhotoForUpload,
  getPhotoUploadErrorMessage,
  validatePhotoUpload,
} from '../lib/photoUploadValidation';

interface AddPhotoModalProps {
  isOpen: boolean;
  currentUserId: string;
  banNotice: string | null;
  collections: Collection[];
  defaultCollectionId: string;
  onClose: () => void;
  onSuccess: (uploadedCount: number, destinationLabel: string) => void;
  onCollectionCreated: (collection: Collection) => void;
}

interface PendingPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  title: string;
  privacy: PhotoPrivacy;
  allowedUserIds: string[];
  collectionId: string;
  tagsText: string;
}

type CollectionModalTarget =
  | { kind: 'unified' }
  | { kind: 'photo'; photoId: string }
  | null;

const PHOTO_PRIVACY_OPTIONS: DropdownOption[] = [
  { value: 'public', label: 'Public (Feed & Profile)' },
  { value: 'followers', label: 'Followers (Only followers)' },
  { value: 'limited', label: 'Limited (Only chosen users)' },
  { value: 'unlisted', label: 'By Link (Only via shared link)' },
  { value: 'private', label: 'Private (Gallery only)' },
];

const COMPACT_PHOTO_PRIVACY_OPTIONS: DropdownOption[] = [
  { value: 'public', label: 'Public' },
  { value: 'followers', label: 'Followers' },
  { value: 'limited', label: 'Limited' },
  { value: 'unlisted', label: 'By Link' },
  { value: 'private', label: 'Private' },
];

export const AddPhotoModal: React.FC<AddPhotoModalProps> = ({
  isOpen,
  currentUserId,
  banNotice,
  collections,
  defaultCollectionId,
  onClose,
  onSuccess,
  onCollectionCreated,
}) => {
  const [items, setItems] = useState<PendingPhotoItem[]>([]);
  const [useUnified, setUseUnified] = useState(false);
  const [unifiedTitle, setUnifiedTitle] = useState('');
  const [unifiedPrivacy, setUnifiedPrivacy] = useState<PhotoPrivacy>('public');
  const [unifiedAllowedIds, setUnifiedAllowedIds] = useState<string[]>([]);
  const [unifiedCollectionId, setUnifiedCollectionId] = useState(defaultCollectionId);
  const [unifiedTags, setUnifiedTags] = useState('');
  const [collectionModalTarget, setCollectionModalTarget] =
    useState<CollectionModalTarget>(null);
  const [fileLimitNotice, setFileLimitNotice] = useState<string | null>(null);
  const [validatingFiles, setValidatingFiles] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownMs, setCooldownMs] = useState(0);
  const [rulesConfirmOpen, setRulesConfirmOpen] = useState(false);
  const [playWhileWaitingOpen, setPlayWhileWaitingOpen] = useState(false);
  const { shouldRender, isClosing } = useModalPresence(isOpen);

  useEffect(() => {
    if (isOpen) {
      setUnifiedCollectionId(defaultCollectionId);
      setUseUnified(false);
      setError(null);
      setFileLimitNotice(null);
      syncUploadCooldownFromServer(currentUserId).then(setCooldownMs);
    }
  }, [isOpen, defaultCollectionId, currentUserId]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => {
      setCooldownMs(getUploadCooldownRemainingMs(currentUserId));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, currentUserId]);

  useEffect(() => {
    if (items.length < 2) setUseUnified(false);
  }, [items.length]);

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
  }, []);

  if (!shouldRender) return null;

  const targetCollection = collections.find((c) => c.id === defaultCollectionId);
  const destinationName = targetCollection ? targetCollection.name : 'Unsorted';
  const unifiedCollectionOptions: DropdownOption[] = [
    { value: '', label: 'Unsorted (No Collection)' },
    ...collections.map((collection) => ({
      value: collection.id,
      label: collection.name,
    })),
  ];
  const photoCollectionOptions: DropdownOption[] = [
    { value: '', label: 'Unsorted' },
    ...collections.map((collection) => ({
      value: collection.id,
      label: collection.name,
    })),
  ];

  const handleClose = () => {
    if (submitting || validatingFiles) return;
    items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    setItems([]);
    setUseUnified(false);
    setUnifiedTitle('');
    setUnifiedTags('');
    setUnifiedAllowedIds([]);
    setFileLimitNotice(null);
    setError(null);
    onClose();
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const fileList = Array.from(input.files || []);
    input.value = '';
    if (fileList.length === 0 || validatingFiles) return;

    setError(null);
    setFileLimitNotice(null);

    const remainingSlots = Math.max(0, 10 - items.length);
    const filesToCheck = fileList.slice(0, remainingSlots);
    const notices: string[] = [];
    if (fileList.length > remainingSlots) {
      notices.push(
        `Maximum 10 photos per upload. Only the first ${remainingSlots} selected files can be added.`
      );
    }

    setValidatingFiles(true);
    const previewUrls: string[] = [];
    try {
      const validFiles: File[] = [];
      for (const file of filesToCheck) {
        const validationMessage = await validatePhotoUpload(file);
        if (validationMessage) notices.push(validationMessage);
        else validFiles.push(file);
      }

      const accepted = validFiles.map((file, index) => {
        const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const previewUrl = URL.createObjectURL(file);
        previewUrls.push(previewUrl);
        return {
          id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl,
          title: baseName || `Photo ${items.length + index + 1}`,
          privacy: 'public' as PhotoPrivacy,
          allowedUserIds: [],
          collectionId: defaultCollectionId,
          tagsText: '',
        };
      });

      setItems((prev) => [...prev, ...accepted]);
      setFileLimitNotice(notices.length > 0 ? notices.join(' ') : null);
    } catch (err) {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      setError(err instanceof Error ? err.message : 'Could not check selected photos.');
    } finally {
      setValidatingFiles(false);
    }
  };

  const removePendingItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const updatePendingItem = (id: string, patch: Partial<PendingPhotoItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const parseTags = (raw: string): string[] => {
    return raw
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 12);
  };

  const performUpload = async () => {
    if (banNotice) {
      setError(banNotice);
      return;
    }

    setSubmitting(true);
    try {
      const uploadedRows: {
        user_id: string;
        collection_id: string | null;
        title: string;
        image_url: string;
        storage_path: string;
        privacy: PhotoPrivacy;
        allowed_user_ids: string[];
        tags: string[];
        photo_date: string;
      }[] = [];

      const today = new Date().toISOString().slice(0, 10);

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const uploadFile = await compressPhotoForUpload(item.file);
        const safeName = sanitizeFilename(uploadFile.name || `photo-${i}.webp`);
        const storagePath = `${currentUserId}/${Date.now()}-${i}-${safeName}`;

        const { error: uploadErr } = await supabase.storage
          .from('photos')
          .upload(storagePath, uploadFile, {
            cacheControl: '31536000',
            upsert: false,
          });

        if (uploadErr) {
          throw new Error(`Storage upload failed (${uploadErr.message}).`);
        }

        const { data: urlData } = supabase.storage
          .from('photos')
          .getPublicUrl(storagePath);

        const resolvedTitle = useUnified
          ? items.length === 1
            ? unifiedTitle.trim()
            : `${unifiedTitle.trim()} ${i + 1}`
          : item.title.trim();

        const resolvedPrivacy = useUnified ? unifiedPrivacy : item.privacy;
        const resolvedAllowedIds =
          resolvedPrivacy === 'limited'
            ? useUnified
              ? unifiedAllowedIds
              : item.allowedUserIds
            : [];
        const resolvedCollectionId = useUnified
          ? unifiedCollectionId || null
          : item.collectionId || null;
        const resolvedTags = parseTags(useUnified ? unifiedTags : item.tagsText);

        uploadedRows.push({
          user_id: currentUserId,
          collection_id: resolvedCollectionId,
          title: resolvedTitle,
          image_url: urlData.publicUrl,
          storage_path: storagePath,
          privacy: resolvedPrivacy,
          allowed_user_ids: resolvedAllowedIds,
          tags: resolvedTags,
          photo_date: today,
        });
      }

      let { error: insertErr } = await supabase.from('photos').insert(uploadedRows);
      if (
        insertErr &&
        insertErr.message?.toLowerCase().includes('allowed_user_ids') &&
        uploadedRows.every((r) => r.privacy !== 'limited')
      ) {
        const fallbackRows = uploadedRows.map(
          ({ allowed_user_ids: _ignored, ...rest }) => rest
        );
        const retry = await supabase.from('photos').insert(fallbackRows);
        insertErr = retry.error;
      }
      if (insertErr) {
        throw new Error(insertErr.message);
      }

      recordPhotoUploadTimestamp(currentUserId);
      setCooldownMs(getUploadCooldownRemainingMs(currentUserId));

      const hasPublic = uploadedRows.some((r) => r.privacy === 'public');
      try {
        await supabase.from('activity_logs').insert({
          user_id: currentUserId,
          actor_id: currentUserId,
          action_type: 'upload',
          description:
            uploadedRows.length === 1
              ? `Uploaded "${uploadedRows[0].title}"`
              : `Uploaded ${uploadedRows.length} photos`,
          is_public: hasPublic,
        });
      } catch {
        // Non-fatal
      }

      const selectedCol = collections.find((c) => c.id === unifiedCollectionId);
      const destinationLabel = useUnified
        ? selectedCol
          ? `to "${selectedCol.name}"`
          : 'to Unsorted'
        : `to "${destinationName}"`;

      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
      setItems([]);
      setUnifiedTitle('');
      setUnifiedTags('');
      setUnifiedAllowedIds([]);
      setFileLimitNotice(null);
      onSuccess(uploadedRows.length, destinationLabel);
      onClose();
    } catch (err) {
      setError(getPhotoUploadErrorMessage(err, banNotice));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadPhotos = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (banNotice) {
      setError(banNotice);
      return;
    }

    if (validatingFiles) {
      setError('Please wait while the selected photos are checked.');
      return;
    }

    const remaining = await syncUploadCooldownFromServer(currentUserId);
    if (remaining > 0) {
      setCooldownMs(remaining);
      setError(
        `Please wait ${formatCooldownDuration(remaining)} before uploading more photos.`
      );
      return;
    }

    if (items.length === 0) {
      setError('Please select at least 1 photo (up to 10).');
      return;
    }

    if (useUnified && !unifiedTitle.trim()) {
      setError('Please enter a photo name.');
      return;
    }

    if (!useUnified && items.some((it) => !it.title.trim())) {
      setError('Every photo needs a name.');
      return;
    }

    if (!hasAcceptedUploadRules(currentUserId)) {
      setRulesConfirmOpen(true);
      return;
    }

    await performUpload();
  };

  return (
    <ModalPortal>
    <div
      className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
        isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={`Add photo to ${destinationName}`}
      onClick={handleClose}
    >
      <form
        onSubmit={handleUploadPhotos}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white border border-black/[0.08] rounded-3xl p-5 sm:p-7 space-y-5 shadow-2xl ${
          isClosing ? 'animate-modal-pop-out' : 'animate-modal-pop'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#0A0A0A] truncate">
              Add to {destinationName}
            </h2>
            <p className="text-xs text-[#737373] mt-0.5 tabular-nums">
              {items.length} / 10 photos selected
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close add photo modal"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-black/[0.08] text-[#0A0A0A] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {items.length > 1 && (
          <SlidingTabs
            value={useUnified ? 'unified' : 'per-photo'}
            onChange={(v) => setUseUnified(v === 'unified')}
            buttonClassName="min-h-[36px] px-3 py-1.5 text-xs"
            items={[
              { id: 'unified', label: 'Unified Settings' },
              { id: 'per-photo', label: 'Per Photo' },
            ]}
          />
        )}

        {error && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {items.length < 10 && (
          <label className="block border border-dashed border-black/20 hover:border-[#0A0A0A] rounded-2xl p-5 text-center cursor-pointer bg-[#FAFAFA] hover:bg-[#F5F5F7] transition-colors">
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesSelected}
              disabled={validatingFiles}
              className="hidden"
            />
            <Upload className="w-5 h-5 mx-auto text-[#0A0A0A] mb-2" strokeWidth={1.75} />
            <p className="text-xs font-medium text-[#0A0A0A]">
              {validatingFiles
                ? 'Checking selected photos...'
                : `Choose up to ${10 - items.length} more ${
                    10 - items.length === 1 ? 'photo' : 'photos'
                  }`}
            </p>
            <p className="text-[11px] text-[#737373] mt-1">
              PNG, JPG, WEBP, or HEIC supported
            </p>
            <p className="text-[11px] text-[#737373] mt-1">
              Max 10 MB
            </p>
            <p className="text-[11px] text-[#737373] mt-1">
              Photos are optimized for smaller uploads when possible
            </p>
          </label>
        )}

        {fileLimitNotice && (
          <p className="text-xs text-[#525252] bg-[#F5F5F7] px-3.5 py-2.5 rounded-xl">
            {fileLimitNotice}
          </p>
        )}

        {items.length > 0 && useUnified && (
          <div className="grid grid-cols-5 gap-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="relative aspect-square rounded-xl overflow-hidden border border-black/[0.08] bg-[#F5F5F7]"
              >
                <img
                  src={item.previewUrl}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removePendingItem(item.id)}
                  aria-label="Remove photo"
                  className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {useUnified ? (
          <div className="space-y-4 pt-2 border-t border-black/[0.06]">
            <div>
              <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                Name {items.length > 1 ? '(applied with index)' : ''}
              </label>
              <input
                type="text"
                value={unifiedTitle}
                onChange={(e) => setUnifiedTitle(e.target.value)}
                placeholder="e.g. Morning Light"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                  Privacy
                </label>
                <CustomDropdown
                  value={unifiedPrivacy}
                  options={PHOTO_PRIVACY_OPTIONS}
                  onChange={(value) =>
                    setUnifiedPrivacy(value as PhotoPrivacy)
                  }
                  ariaLabel="Photo privacy"
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent text-base md:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                  Destination
                </label>
                <CustomDropdown
                  value={unifiedCollectionId}
                  options={unifiedCollectionOptions}
                  onChange={setUnifiedCollectionId}
                  ariaLabel="Photo collection"
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent text-base md:text-sm"
                  onCreateNew={() =>
                    setCollectionModalTarget({ kind: 'unified' })
                  }
                  createNewLabel="Create new collection"
                />
              </div>
            </div>

            {unifiedPrivacy === 'limited' && (
              <LimitedUsersPicker
                compact
                currentUserId={currentUserId}
                selectedUserIds={unifiedAllowedIds}
                onChange={setUnifiedAllowedIds}
              />
            )}

            <div>
              <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                Tags (optional, comma-separated)
              </label>
              <input
                type="text"
                value={unifiedTags}
                onChange={(e) => setUnifiedTags(e.target.value)}
                placeholder="architecture, monochrome, japan"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm transition-colors"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3.5 pt-2 border-t border-black/[0.06]">
            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#737373] flex flex-col items-center gap-2">
                <Layers className="w-5 h-5 opacity-50" />
                <span>Select photos above to customise each one individually.</span>
              </div>
            ) : (
              items.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-2xl border border-black/[0.08] bg-[#FAFAFA] space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={item.previewUrl}
                      alt={item.title}
                      className="w-14 h-14 rounded-xl object-cover border border-black/[0.08] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-medium text-[#737373] tabular-nums">
                          Photo {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removePendingItem(item.id)}
                          className="text-xs text-[#737373] hover:text-red-600 transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) =>
                          updatePendingItem(item.id, { title: e.target.value })
                        }
                        placeholder="Photo name"
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-black/[0.08] focus:border-[#0A0A0A] outline-none text-base md:text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <CustomDropdown
                      value={item.privacy}
                      options={COMPACT_PHOTO_PRIVACY_OPTIONS}
                      onChange={(value) =>
                        updatePendingItem(item.id, {
                          privacy: value as PhotoPrivacy,
                        })
                      }
                      ariaLabel={`Privacy for ${item.title}`}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-black/[0.08] text-xs"
                    />

                    <CustomDropdown
                      value={item.collectionId}
                      options={photoCollectionOptions}
                      onChange={(value) =>
                        updatePendingItem(item.id, { collectionId: value })
                      }
                      ariaLabel={`Collection for ${item.title}`}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-black/[0.08] text-xs"
                      onCreateNew={() =>
                        setCollectionModalTarget({
                          kind: 'photo',
                          photoId: item.id,
                        })
                      }
                      createNewLabel="Create new collection"
                    />

                    <input
                      type="text"
                      value={item.tagsText}
                      onChange={(e) =>
                        updatePendingItem(item.id, { tagsText: e.target.value })
                      }
                      placeholder="Tags (comma-separated)"
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-black/[0.08] text-base md:text-xs"
                    />
                  </div>

                  {item.privacy === 'limited' && (
                    <LimitedUsersPicker
                      compact
                      currentUserId={currentUserId}
                      selectedUserIds={item.allowedUserIds}
                      onChange={(nextIds) =>
                        updatePendingItem(item.id, { allowedUserIds: nextIds })
                      }
                    />
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {cooldownMs > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.08] text-xs text-[#525252] tabular-nums">
            <span>
              Rate limit active: you can upload your next photos in{' '}
              <strong className="font-semibold text-[#0A0A0A]">
                {formatCooldownDuration(cooldownMs)}
              </strong>
              .
            </span>
            <button
              type="button"
              onClick={() => setPlayWhileWaitingOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3 font-medium text-[#0A0A0A] transition-colors hover:bg-[#FAFAFA]"
            >
              <Gamepad2 className="h-4 w-4" />
              Play while waiting
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.06]">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting || validatingFiles}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium text-[#525252] hover:bg-[#F5F5F7] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              submitting || validatingFiles || items.length === 0 || cooldownMs > 0
            }
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A0A0A] text-white text-xs sm:text-sm font-medium hover:bg-black/85 transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            {submitting
              ? 'Uploading...'
              : cooldownMs > 0
              ? `Wait ${formatCooldownDuration(cooldownMs)}`
              : `Upload ${items.length || ''} ${
                  items.length === 1 ? 'Photo' : 'Photos'
                }`}
          </button>
        </div>
      </form>

      <RulesModal
        isOpen={rulesConfirmOpen}
        onClose={() => setRulesConfirmOpen(false)}
        requireAcknowledge
        onAcknowledge={() => {
          acceptUploadRules(currentUserId);
          setRulesConfirmOpen(false);
          performUpload();
        }}
      />
      <PlayWhileWaitingModal
        isOpen={playWhileWaitingOpen}
        onClose={() => setPlayWhileWaitingOpen(false)}
      />
    </div>
    <CreateCollectionModal
      isOpen={collectionModalTarget !== null}
      currentUserId={currentUserId}
      onClose={() => setCollectionModalTarget(null)}
      onCreated={(collection) => {
        onCollectionCreated(collection);
        if (collectionModalTarget?.kind === 'unified') {
          setUnifiedCollectionId(collection.id);
        } else if (collectionModalTarget?.kind === 'photo') {
          updatePendingItem(collectionModalTarget.photoId, {
            collectionId: collection.id,
          });
        }
      }}
    />
    </ModalPortal>
  );
};
