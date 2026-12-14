import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  FolderPlus,
  Gamepad2,
  ImagePlus,
  Layers,
  Link2,
  Upload,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  Collection,
  CollectionPrivacy,
  PhotoEditState,
  PhotoPrivacy,
} from '../types';
import { createCollection } from '../lib/collections';
import {
  copyTextToClipboard,
  getCollectionShareUrl,
  sanitizeFilename,
} from '../lib/utils';
import {
  acceptUploadRules,
  formatCooldownDuration,
  getUploadCooldownRemainingMs,
  hasAcceptedUploadRules,
  recordPhotoUploadTimestamp,
  syncUploadCooldownFromServer,
} from '../lib/uploadGuard';
import { AuthView } from './AuthView';
import { RulesModal } from './RulesModal';
import { PlayWhileWaitingModal } from './PlayWhileWaitingModal';
import { LimitedUsersPicker } from './LimitedUsersPicker';
import { SlidingTabs } from './SlidingTabs';
import { CustomDropdown, DropdownOption } from './CustomDropdown';
import { CreateCollectionModal } from './CreateCollectionModal';
import { CollectionMultiSelect } from './CollectionMultiSelect';
import {
  getPhotoUploadErrorMessage,
  validatePhotoUpload,
} from '../lib/photoUploadValidation';
import { uploadPhotoAssets } from '../lib/photoStorage';
import { PendingPhotoCard, PhotoLightbox } from './PendingPhotoCard';
import { PhotoEditor } from './PhotoEditor';

interface AddViewProps {
  currentUserId: string | null;
  onAuthSuccess: () => void;
  onNavigateGallery: () => void;
  onDataChanged: () => void;
  banNotice: string | null;
  onShowToast?: (msg: string) => void;
}

interface PendingPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  originalFile: File;
  originalPreviewUrl: string;
  retouchState: PhotoEditState | null;
  title: string;
  privacy: PhotoPrivacy;
  allowedUserIds: string[];
  collectionIds: string[];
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

const COLLECTION_PRIVACY_OPTIONS: DropdownOption[] = [
  { value: 'public', label: 'Public (Visible on Profile & Photo Pages)' },
  { value: 'followers', label: 'Followers (Only followers)' },
  { value: 'limited', label: 'Limited (Only chosen users)' },
  { value: 'unlisted', label: 'By Link (Only viewable with copied link)' },
  { value: 'private', label: 'Private (Gallery only)' },
];

export const AddView: React.FC<AddViewProps> = ({
  currentUserId,
  onAuthSuccess,
  onNavigateGallery,
  onDataChanged,
  banNotice,
  onShowToast,
}) => {
  const [mode, setMode] = useState<'choose' | 'photo' | 'collection'>('choose');
  const [collections, setCollections] = useState<Collection[]>([]);

  // Add Photo state
  const [items, setItems] = useState<PendingPhotoItem[]>([]);
  const [useUnified, setUseUnified] = useState(false);
  const [unifiedTitle, setUnifiedTitle] = useState('');
  const [unifiedPrivacy, setUnifiedPrivacy] = useState<PhotoPrivacy>('public');
  const [unifiedAllowedIds, setUnifiedAllowedIds] = useState<string[]>([]);
  const [unifiedCollectionIds, setUnifiedCollectionIds] = useState<string[]>([]);
  const [unifiedTags, setUnifiedTags] = useState('');
  const [fileLimitNotice, setFileLimitNotice] = useState<string | null>(null);
  const [validatingFiles, setValidatingFiles] = useState(false);
  const [collectionModalTarget, setCollectionModalTarget] =
    useState<CollectionModalTarget>(null);
  const [previewItem, setPreviewItem] = useState<PendingPhotoItem | null>(null);
  const [retouchItem, setRetouchItem] = useState<PendingPhotoItem | null>(null);

  // Add Collection state
  const [collectionName, setCollectionName] = useState('');
  const [collectionPrivacy, setCollectionPrivacy] = useState<CollectionPrivacy>('public');
  const [collectionAllowedIds, setCollectionAllowedIds] = useState<string[]>([]);
  const [createdCollection, setCreatedCollection] = useState<{
    id: string;
    privacy: CollectionPrivacy;
  } | null>(null);
  const [copiedNewColLink, setCopiedNewColLink] = useState(false);

  // Submission & confirmation state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);
  const [cooldownMs, setCooldownMs] = useState(0);
  const [rulesInfoOpen, setRulesInfoOpen] = useState(false);
  const [rulesConfirmOpen, setRulesConfirmOpen] = useState(false);
  const [playWhileWaitingOpen, setPlayWhileWaitingOpen] = useState(false);

  useEffect(() => {
    if (!currentUserId) return;
    supabase
      .from('collections')
      .select('*')
      .eq('user_id', currentUserId)
      .order('updated_at', { ascending: false })
      .then(({ data }) => {
        setCollections((data as Collection[]) || []);
      });
  }, [currentUserId, mode]);

  useEffect(() => {
    if (!currentUserId) {
      setCooldownMs(0);
      return;
    }
    let active = true;
    syncUploadCooldownFromServer(currentUserId).then((rem) => {
      if (active) setCooldownMs(rem);
    });
    const timer = window.setInterval(() => {
      setCooldownMs(getUploadCooldownRemainingMs(currentUserId));
    }, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [currentUserId, mode]);

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => {
        URL.revokeObjectURL(it.previewUrl);
        if (it.originalPreviewUrl !== it.previewUrl) {
          URL.revokeObjectURL(it.originalPreviewUrl);
        }
      });
    };
  }, []);

  useEffect(() => {
    if (items.length < 2) setUseUnified(false);
  }, [items.length]);

  if (!currentUserId) {
    return (
      <AuthView
        embedded
        onSuccess={onAuthSuccess}
        subtitle="Sign in to upload photos or create collections."
      />
    );
  }

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const fileList = Array.from(input.files || []);
    input.value = '';
    if (fileList.length === 0 || validatingFiles) return;

    setError(null);
    setFileLimitNotice(null);
    setConfirmationMessage(null);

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
          originalFile: file,
          originalPreviewUrl: previewUrl,
          retouchState: null,
          title: baseName || `Photo ${items.length + index + 1}`,
          privacy: 'public' as PhotoPrivacy,
          allowedUserIds: [],
          collectionIds: [],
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
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.originalPreviewUrl !== target.previewUrl) {
          URL.revokeObjectURL(target.originalPreviewUrl);
        }
      }
      return prev.filter((p) => p.id !== id);
    });
  };

  const updatePendingItem = (id: string, patch: Partial<PendingPhotoItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRetouchedItem = (
    item: PendingPhotoItem,
    file: File,
    editState: PhotoEditState
  ) => {
    const previewUrl = URL.createObjectURL(file);
    if (item.previewUrl !== item.originalPreviewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
    updatePendingItem(item.id, {
      file,
      previewUrl,
      retouchState: editState,
    });
    setRetouchItem(null);
    setPreviewItem(null);
    onShowToast?.('Photo edit saved');
  };

  const parseTags = (raw: string): string[] => {
    return raw
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 12);
  };

  const performPhotoUpload = async () => {
    if (banNotice) {
      setError(banNotice);
      return;
    }

    setSubmitting(true);
    try {
      const uploadedRows: {
        user_id: string;
        collection_id: string | null;
        collection_ids: string[];
        title: string;
        image_url: string;
        storage_path: string;
        original_image_url: string | null;
        original_storage_path: string | null;
        retouch_state: PhotoEditState | null;
        privacy: PhotoPrivacy;
        allowed_user_ids: string[];
        tags: string[];
        photo_date: string;
      }[] = [];

      const today = new Date().toISOString().slice(0, 10);

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const safeName = sanitizeFilename(item.file.name || `photo-${i}`);
        const storagePath = `${currentUserId}/${Date.now()}-${i}-${safeName}`;

        await uploadPhotoAssets(storagePath, item.file);

        const { data: urlData } = supabase.storage
          .from('photos')
          .getPublicUrl(storagePath);
        let originalImageUrl: string | null = null;
        let originalStoragePath: string | null = null;
        if (item.retouchState) {
          const originalName = sanitizeFilename(
            item.originalFile.name || `photo-${i}`
          );
          originalStoragePath = `${currentUserId}/${Date.now()}-${i}-original-${originalName}`;
          await uploadPhotoAssets(originalStoragePath, item.originalFile);
          originalImageUrl = supabase.storage
            .from('photos')
            .getPublicUrl(originalStoragePath).data.publicUrl;
        }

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
        const resolvedCollectionIds = useUnified
          ? unifiedCollectionIds
          : item.collectionIds;
        const resolvedTags = parseTags(useUnified ? unifiedTags : item.tagsText);

        uploadedRows.push({
          user_id: currentUserId,
          collection_id: resolvedCollectionIds[0] || null,
          collection_ids: resolvedCollectionIds,
          title: resolvedTitle,
          image_url: urlData.publicUrl,
          storage_path: storagePath,
          original_image_url: originalImageUrl,
          original_storage_path: originalStoragePath,
          retouch_state: item.retouchState,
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

      // Log activity
      const hasPublic = uploadedRows.some((r) => r.privacy === 'public');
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

      const targetCollections = collections.filter((collection) =>
        unifiedCollectionIds.includes(collection.id)
      );
      const destinationLabel = useUnified
        ? targetCollections.length > 0
          ? `to ${targetCollections.map((collection) => `"${collection.name}"`).join(', ')}`
          : 'to Unsorted'
        : 'to your Gallery';

      const successMsg = `${uploadedRows.length} ${
        uploadedRows.length === 1 ? 'photo' : 'photos'
      } uploaded ${destinationLabel}.`;

      // Clear pending items
      items.forEach((it) => {
        URL.revokeObjectURL(it.previewUrl);
        if (it.originalPreviewUrl !== it.previewUrl) {
          URL.revokeObjectURL(it.originalPreviewUrl);
        }
      });
      setItems([]);
      setUnifiedTitle('');
      setUnifiedTags('');
      setUnifiedAllowedIds([]);
      setFileLimitNotice(null);
      onDataChanged();
      onShowToast?.(successMsg);
      onNavigateGallery();
    } catch (err) {
      setError(getPhotoUploadErrorMessage(err, banNotice));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadPhotos = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationMessage(null);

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
      setError('Please enter a photo name in unified settings.');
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

    await performPhotoUpload();
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationMessage(null);
    setCreatedCollection(null);
    setCopiedNewColLink(false);

    const trimmed = collectionName.trim();
    if (!trimmed) {
      setError('Please enter a collection name.');
      return;
    }

    setSubmitting(true);
    try {
      await createCollection(
        currentUserId,
        trimmed,
        collectionPrivacy,
        collectionAllowedIds
      );
      setCollectionName('');
      setCollectionPrivacy('public');
      setCollectionAllowedIds([]);
      onDataChanged();
      onShowToast?.(`Collection "${trimmed}" created.`);
      onNavigateGallery();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create collection.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadCollectionCreated = (collection: Collection) => {
    setCollections((previous) => [
      collection,
      ...previous.filter((item) => item.id !== collection.id),
    ]);

    if (collectionModalTarget?.kind === 'unified') {
      setUnifiedCollectionIds((selectedIds) =>
        selectedIds.includes(collection.id)
          ? selectedIds
          : [...selectedIds, collection.id]
      );
    } else if (collectionModalTarget?.kind === 'photo') {
      const photoId = collectionModalTarget.photoId;
      setItems((previous) =>
        previous.map((item) =>
          item.id === photoId &&
          !item.collectionIds.includes(collection.id)
            ? {
                ...item,
                collectionIds: [...item.collectionIds, collection.id],
              }
            : item
        )
      );
    }

    onDataChanged();
    onShowToast?.(`Collection "${collection.name}" created.`);
  };

  if (mode === 'choose') {
    return (
      <div className="relative min-h-[calc(100vh-140px)] md:min-h-[calc(100vh-40px)] flex flex-col items-center justify-center px-4 py-12">
        <button
          type="button"
          onClick={() => setRulesInfoOpen(true)}
          aria-label="Open StartOrigin rules"
          title="Rules"
          className="absolute top-4 right-4 sm:top-6 sm:right-6 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-black/[0.08] text-[#0A0A0A] transition-colors"
        >
          <BookOpen className="w-4 h-4" strokeWidth={1.75} />
        </button>

        <div className="w-full max-w-xl text-center mb-10">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#0A0A0A]">
            Add
          </h1>
        </div>

        <div className="w-full max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => {
              setMode('photo');
              setError(null);
              setConfirmationMessage(null);
            }}
            className="group p-7 rounded-3xl border border-black/[0.08] bg-white hover:bg-[#0A0A0A] hover:text-white transition-all text-left space-y-4 shadow-xs"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#F5F5F7] group-hover:bg-white/15 flex items-center justify-center transition-colors">
              <ImagePlus className="w-6 h-6 text-[#0A0A0A] group-hover:text-white" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-base font-semibold">Add Photo</h2>
              <p className="text-xs text-[#737373] group-hover:text-white/70 mt-1">
                Up to 10 photos
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('collection');
              setError(null);
              setConfirmationMessage(null);
            }}
            className="group p-7 rounded-3xl border border-black/[0.08] bg-white hover:bg-[#0A0A0A] hover:text-white transition-all text-left space-y-4 shadow-xs"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#F5F5F7] group-hover:bg-white/15 flex items-center justify-center transition-colors">
              <FolderPlus className="w-6 h-6 text-[#0A0A0A] group-hover:text-white" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-base font-semibold">Add Collection</h2>
              <p className="text-xs text-[#737373] group-hover:text-white/70 mt-1">
                Group your photos
              </p>
            </div>
          </button>
        </div>

        <RulesModal
          isOpen={rulesInfoOpen}
          onClose={() => setRulesInfoOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="relative min-h-[calc(100vh-140px)] md:min-h-[calc(100vh-40px)] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-2xl">
        <div className="flex items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('choose');
              setError(null);
              setConfirmationMessage(null);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.08] text-xs font-medium text-[#0A0A0A] inline-flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => setRulesInfoOpen(true)}
            aria-label="Open StartOrigin rules"
            title="Rules"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-black/[0.08] text-[#0A0A0A] transition-colors"
          >
            <BookOpen className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {confirmationMessage && (
          <div className="mb-6 p-5 rounded-3xl bg-[#F5F5F7] border border-black/[0.1] space-y-3">
            <div className="flex items-start gap-2.5 text-[#0A0A0A]">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="text-sm font-semibold">Success</p>
                <p className="text-xs text-[#525252] mt-0.5">{confirmationMessage}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onNavigateGallery}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0A0A0A] text-white text-xs font-medium hover:bg-black/85 transition-colors"
              >
                Open Gallery
              </button>
              {createdCollection && createdCollection.privacy !== 'private' && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(
                      getCollectionShareUrl(createdCollection.id)
                    );
                    if (ok) {
                      setCopiedNewColLink(true);
                      setTimeout(() => setCopiedNewColLink(false), 2000);
                    }
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-black/[0.1] text-xs font-medium text-[#0A0A0A] hover:bg-black/[0.04] inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedNewColLink ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Copy Collection Link</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setConfirmationMessage(null);
                  setCreatedCollection(null);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-black/[0.1] text-xs font-medium text-[#0A0A0A] hover:bg-black/[0.04] transition-colors"
              >
                {mode === 'photo' ? 'Upload More' : 'Create Another'}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {mode === 'collection' ? (
          <form
            onSubmit={handleCreateCollection}
            className="bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-8 space-y-6"
          >
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0A0A0A]">
                New Collection
              </h1>
              <p className="text-xs text-[#737373] mt-1">
                Choose a name and who can view the collection.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                Collection Name
              </label>
              <input
                type="text"
                value={collectionName}
                onChange={(e) => setCollectionName(e.target.value)}
                placeholder="e.g. Kyoto Autumn 2026"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                Privacy
              </label>
              <CustomDropdown
                value={collectionPrivacy}
                options={COLLECTION_PRIVACY_OPTIONS}
                onChange={(value) =>
                  setCollectionPrivacy(value as CollectionPrivacy)
                }
                ariaLabel="Collection privacy"
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent text-base md:text-sm transition-colors"
              />
            </div>

            {collectionPrivacy === 'limited' && (
              <LimitedUsersPicker
                currentUserId={currentUserId}
                selectedUserIds={collectionAllowedIds}
                onChange={setCollectionAllowedIds}
              />
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#0A0A0A] text-white text-sm font-medium hover:bg-black/85 transition-colors disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Collection'}
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleUploadPhotos}
            className="bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-8 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0A0A0A]">
                  Add Photos
                </h1>
                <p className="text-xs text-[#737373] mt-1 tabular-nums">
                  {items.length} / 10 photos selected
                </p>
              </div>

              {items.length > 1 && (
                <SlidingTabs
                  value={useUnified ? 'unified' : 'per-photo'}
                  onChange={(v) => setUseUnified(v === 'unified')}
                  className="self-start"
                  buttonClassName="min-h-[36px] px-3 py-1.5 text-xs"
                  items={[
                    { id: 'unified', label: 'Unified Settings' },
                    { id: 'per-photo', label: 'Per Photo' },
                  ]}
                />
              )}
            </div>

            {/* File Picker Dropzone */}
            {items.length < 10 && (
              <label className="block border border-dashed border-black/20 hover:border-[#0A0A0A] rounded-2xl p-6 text-center cursor-pointer bg-[#FAFAFA] hover:bg-[#F5F5F7] transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFilesSelected}
                  disabled={validatingFiles}
                  className="hidden"
                />
                <Upload className="w-6 h-6 mx-auto text-[#0A0A0A] mb-2" strokeWidth={1.75} />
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
              </label>
            )}

            {fileLimitNotice && (
              <p className="text-xs text-[#525252] bg-[#F5F5F7] px-3.5 py-2.5 rounded-xl">
                {fileLimitNotice}
              </p>
            )}

            {/* Selected Previews Strip */}
            {items.length > 0 && useUnified && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <PendingPhotoCard
                    key={item.id}
                    imageUrl={item.previewUrl}
                    title={useUnified
                      ? `${unifiedTitle.trim() || item.title}${items.length > 1 ? ` ${items.indexOf(item) + 1}` : ''}`
                      : item.title}
                    number={items.indexOf(item) + 1}
                    onOpen={() => setPreviewItem(item)}
                    onRemove={() => removePendingItem(item.id)}
                    onRetouch={() => setRetouchItem(item)}
                  />
                ))}
              </div>
            )}

            {/* Unified Settings Form */}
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
                    placeholder="e.g. Morning Light @alex"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      Collections
                    </label>
                    <CollectionMultiSelect
                      collections={collections}
                      selectedIds={unifiedCollectionIds}
                      onChange={setUnifiedCollectionIds}
                      ariaLabel="Photo collection"
                      onCreateNew={() => {
                        setCollectionModalTarget({ kind: 'unified' })
                      }}
                    />
                  </div>
                </div>

                {unifiedPrivacy === 'limited' && (
                  <LimitedUsersPicker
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
              /* Individual Settings per Photo */
              <div className="space-y-4 pt-2 border-t border-black/[0.06]">
                {items.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#737373] flex flex-col items-center gap-2">
                    <Layers className="w-5 h-5 opacity-50" />
                    <span>Select photos above to customise each one individually.</span>
                  </div>
                ) : (
                  items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="space-y-3 rounded-2xl border border-black/[0.08] bg-[#FAFAFA] p-4"
                    >
                      <PendingPhotoCard
                        imageUrl={item.previewUrl}
                        title={item.title}
                        number={idx + 1}
                        onOpen={() => setPreviewItem(item)}
                        onRemove={() => removePendingItem(item.id)}
                        onRetouch={() => setRetouchItem(item)}
                        onTitleChange={(title) =>
                          updatePendingItem(item.id, { title })
                        }
                      />

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-[#0A0A0A]">
                            Privacy
                          </label>
                          <CustomDropdown
                            value={item.privacy}
                            options={COMPACT_PHOTO_PRIVACY_OPTIONS}
                            onChange={(value) =>
                              updatePendingItem(item.id, {
                                privacy: value as PhotoPrivacy,
                              })
                            }
                            ariaLabel={`Privacy for ${item.title}`}
                            className="min-h-[40px] w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-[#0A0A0A]">
                            Collections
                          </label>
                          <CollectionMultiSelect
                            collections={collections}
                            selectedIds={item.collectionIds}
                            onChange={(collectionIds) =>
                              updatePendingItem(item.id, { collectionIds })
                            }
                            ariaLabel={`Collection for ${item.title}`}
                            onCreateNew={() => {
                              setCollectionModalTarget({
                                kind: 'photo',
                                photoId: item.id,
                              })
                            }}
                          />
                        </div>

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

            <div className="sticky bottom-2 z-20 -mx-2 rounded-2xl border border-black/[0.08] bg-white/95 p-2 shadow-lg backdrop-blur">
              <button
                type="submit"
                disabled={
                  submitting || validatingFiles || items.length === 0 || cooldownMs > 0
                }
                className="w-full min-h-[46px] rounded-xl bg-[#0A0A0A] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-40"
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
        )}
      </div>

      {previewItem && (
        <PhotoLightbox
          imageUrl={previewItem.previewUrl}
          title={previewItem.title}
          onClose={() => setPreviewItem(null)}
        />
      )}
      {retouchItem && (
        <PhotoEditor
          imageUrl={retouchItem.originalPreviewUrl}
          fileName={retouchItem.originalFile.name}
          initialEdit={retouchItem.retouchState}
          onClose={() => setRetouchItem(null)}
          onSave={(file, editState) =>
            handleRetouchedItem(retouchItem, file, editState)
          }
        />
      )}

      <RulesModal
        isOpen={rulesInfoOpen}
        onClose={() => setRulesInfoOpen(false)}
      />

      <RulesModal
        isOpen={rulesConfirmOpen}
        onClose={() => setRulesConfirmOpen(false)}
        requireAcknowledge
        onAcknowledge={() => {
          acceptUploadRules(currentUserId);
          setRulesConfirmOpen(false);
          performPhotoUpload();
        }}
      />

      <PlayWhileWaitingModal
        isOpen={playWhileWaitingOpen}
        onClose={() => setPlayWhileWaitingOpen(false)}
      />

      <CreateCollectionModal
        isOpen={collectionModalTarget !== null}
        currentUserId={currentUserId}
        onClose={() => setCollectionModalTarget(null)}
        onCreated={handleUploadCollectionCreated}
      />
    </div>
  );
};
