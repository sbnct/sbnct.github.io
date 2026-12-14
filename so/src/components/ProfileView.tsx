import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  Ban,
  Bookmark,
  Camera,
  Check,
  ExternalLink,
  Flag,
  Folder,
  FolderInput,
  Globe2,
  LockKeyhole,
  Link2,
  LogOut,
  MoreHorizontal,
  Pin,
  Pencil,
  Search,
  Settings,
  Sparkles,
  SunMoon,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  WandSparkles,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  ActivityLog,
  CinemaPhoto,
  Collection,
  NavTab,
  Photo,
  PhotoEditState,
  Profile,
  ProfileDirectoryEntry,
  ProfilePrivacy,
  SavedPhotoItem,
  WinterProfileDecorations,
} from '../types';
import {
  canAccessLimited,
  copyTextToClipboard,
  formatDate,
  formatRelativeTime,
  getCollectionShareUrl,
  getInitials,
  getPhotoShareUrl,
  getProfileShareUrl,
  sanitizeFilename,
} from '../lib/utils';
import { AuthView } from './AuthView';
import { ResilientImage } from './ResilientImage';
import { VerifiedBadge } from './VerifiedBadge';
import { UserStatusBadges } from './UserStatusBadges';
import { PWAInstallButton } from './PWAInstallButton';
import { LikeButton } from './LikeButton';
import { LimitedUsersPicker } from './LimitedUsersPicker';
import { SlidingTabs } from './SlidingTabs';
import { useTypingPlaceholder } from '../hooks/useTypingPlaceholder';
import { PhotoEditor } from './PhotoEditor';
import {
  getPhotoAssetStoragePaths,
  saveRetouchedPhoto,
} from '../lib/photoStorage';
import {
  areWinterDecorationsAvailable,
  DEFAULT_WINTER_PROFILE_DECORATIONS,
  normalizeWinterProfileDecorations,
  WINTER_DECORATIONS_LIMIT_LABEL,
} from '../lib/winterDecorations';
import {
  WinterAvatar,
  WinterDecorationsModal,
  WinterProfileName,
} from './WinterDecorations';

const PROFILE_SEARCH_PLACEHOLDERS = ['alex', 'morgan', 'jordan'];
type ProfilePhotoAction =
  | 'rename'
  | 'privacy'
  | 'collections'
  | 'delete'
  | null;
const PROFILE_PRIVACY_OPTIONS: {
  value: ProfilePrivacy;
  title: string;
  description: string;
}[] = [
  {
    value: 'public',
    title: 'Public',
    description: 'Anyone can view your profile and public content.',
  },
  {
    value: 'followers',
    title: 'Followers',
    description:
      'People must request to follow you. You can approve or reject requests; rejected users are restricted.',
  },
  {
    value: 'private',
    title: 'Private',
    description:
      'Only you can view your profile and content, including current followers.',
  },
];
const DEFAULT_TAB_OPTIONS: { value: NavTab; label: string }[] = [
  { value: 'add', label: 'Add' },
  { value: 'feed', label: 'Feed' },
  { value: 'search', label: 'Search' },
  { value: 'gallery', label: 'Gallery' },
  { value: 'profile', label: 'Profile' },
];
import {
  ModalPortal,
  useModalPresence,
  useModalPresenceValue,
} from './ModalPortal';
import { fetchPhotoLikesMap, togglePhotoLike } from '../lib/likes';
import {
  AchievementStatus,
  evaluateAchievements,
  fetchUserAchievementMetrics,
  syncAndNotifyAchievements,
} from '../lib/achievements';
import {
  AchievementBadgeIcon,
  AchievementDetailModal,
} from './AchievementBadge';
import { LandingView } from './LandingView';
import { OnlineStatusAvatar } from './OnlineStatusAvatar';
import { CollectionMultiSelect } from './CollectionMultiSelect';
import { getPhotoCollectionIds } from '../lib/photoCollections';

interface ProfileViewProps {
  targetUserId: string | null;
  currentUserId: string | null;
  showBackButton?: boolean;
  onBack?: () => void;
  onAuthSuccess: () => void;
  onOpenCinema: (photo: CinemaPhoto, collectionItems?: CinemaPhoto[]) => void;
  onOpenPost: (photoId: string) => void;
  onOpenCollection: (collectionId: string) => void;
  onOpenProfile?: (userId: string) => void;
  defaultTab: NavTab;
  onDefaultTabChange: (tab: NavTab) => void;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  onNavigateTab: (tab: NavTab) => void;
  onProfileUpdated: () => void;
  onRequireAuth: () => void;
  onSignOut?: () => void;
  onShowToast?: (msg: string) => void;
  refreshKey: number;
  openWinterDecorationsRequest: boolean;
  onWinterDecorationsRequestHandled: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  targetUserId,
  currentUserId,
  showBackButton = false,
  onBack,
  onAuthSuccess,
  onOpenCinema,
  onOpenPost,
  onOpenCollection,
  onOpenProfile,
  defaultTab,
  onDefaultTabChange,
  theme,
  onThemeChange,
  onNavigateTab,
  onProfileUpdated,
  onRequireAuth,
  onSignOut,
  onShowToast,
  refreshKey,
  openWinterDecorationsRequest,
  onWinterDecorationsRequestHandled,
}) => {
  const effectiveUserId = targetUserId || currentUserId;
  const isOwnProfile = Boolean(
    currentUserId && effectiveUserId && currentUserId === effectiveUserId
  );

  const [profile, setProfile] = useState<Profile | null>(null);
  const [publicPhotos, setPublicPhotos] = useState<Photo[]>([]);
  const [publicCollections, setPublicCollections] = useState<Collection[]>([]);
  const [ownedCollections, setOwnedCollections] = useState<Collection[]>([]);
  const [savedPhotos, setSavedPhotos] = useState<SavedPhotoItem[]>([]);
  const [copiedColId, setCopiedColId] = useState<string | null>(null);
  const [copiedProfileLink, setCopiedProfileLink] = useState(false);
  const [photoMenuOpenId, setPhotoMenuOpenId] = useState<string | null>(null);
  const photoMenuPresence = useModalPresenceValue(photoMenuOpenId, 160);
  const [photoMenuPosition, setPhotoMenuPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const photoMenuAnchorRef = useRef<HTMLButtonElement | null>(null);
  const photoMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const [retouchTarget, setRetouchTarget] = useState<Photo | null>(null);
  const [photoActionBusyId, setPhotoActionBusyId] = useState<string | null>(null);
  const [photoActionTarget, setPhotoActionTarget] = useState<Photo | null>(null);
  const [photoAction, setPhotoAction] = useState<ProfilePhotoAction>(null);
  const [photoActionValue, setPhotoActionValue] = useState('');
  const [photoActionPrivacy, setPhotoActionPrivacy] =
    useState<Photo['privacy']>('public');
  const [photoActionAllowedIds, setPhotoActionAllowedIds] = useState<string[]>([]);
  const [photoActionCollectionIds, setPhotoActionCollectionIds] = useState<
    string[]
  >([]);
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [likeBusyIds, setLikeBusyIds] = useState<Set<string>>(new Set());
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [subscribersCount, setSubscribersCount] = useState(0);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isFollowRequested, setIsFollowRequested] = useState(false);
  const [isRestrictedByOwner, setIsRestrictedByOwner] = useState(false);
  const [achievements, setAchievements] = useState<AchievementStatus[]>([]);
  const [selectedBadge, setSelectedBadge] = useState<AchievementStatus | null>(null);
  const [activeTab, setActiveTab] = useState<
    'photos' | 'collections' | 'achievements' | 'saved' | 'activity'
  >('photos');
  const [loading, setLoading] = useState(true);
  const [subBusy, setSubBusy] = useState(false);

  // Connections modal (Followers | Following | Restricted) on own profile
  const [subscribersModalOpen, setSubscribersModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [privacySettingsOpen, setPrivacySettingsOpen] = useState(false);
  const [defaultTabSettingsOpen, setDefaultTabSettingsOpen] = useState(false);
  const [interfaceSettingsOpen, setInterfaceSettingsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [landingPageOpen, setLandingPageOpen] = useState(false);
  const [winterDecorationsOpen, setWinterDecorationsOpen] = useState(false);
  const [winterDecorationsAvailable, setWinterDecorationsAvailable] = useState(
    areWinterDecorationsAvailable
  );
  const [profilePrivacyDraft, setProfilePrivacyDraft] =
    useState<ProfilePrivacy>('public');
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [subscribersModalTab, setSubscribersModalTab] = useState<
    'followers' | 'following' | 'restricted'
  >('followers');
  const [subscribersList, setSubscribersList] = useState<
    Array<{
      id: string;
      name: string;
      username: string;
      avatar_url: string;
      winter_decorations?: Profile['winter_decorations'];
      banned_until?: string | null;
      ban_reason?: string | null;
    }>
  >([]);
  const [restrictedList, setRestrictedList] = useState<
    Array<{
      id: string;
      name: string;
      username: string;
      avatar_url: string;
      winter_decorations?: Profile['winter_decorations'];
      banned_until?: string | null;
      ban_reason?: string | null;
    }>
  >([]);
  const [subscribersLoading, setSubscribersLoading] = useState(false);
  const [subscriberActionId, setSubscriberActionId] = useState<string | null>(null);
  const [subscribersError, setSubscribersError] = useState<string | null>(null);

  // Edit profile modal state (General only)
  const [editOpen, setEditOpen] = useState(false);
  const subscribersModal = useModalPresence(subscribersModalOpen);
  const privacySettingsModal = useModalPresence(privacySettingsOpen);
  const defaultTabSettingsModal = useModalPresence(defaultTabSettingsOpen);
  const interfaceSettingsModal = useModalPresence(interfaceSettingsOpen);
  const moreModal = useModalPresence(moreOpen);
  const landingPageModal = useModalPresence(landingPageOpen);
  const winterDecorations = winterDecorationsAvailable
    ? normalizeWinterProfileDecorations(profile?.winter_decorations)
    : DEFAULT_WINTER_PROFILE_DECORATIONS;
  const showWinterHat = winterDecorations.santaHat;
  const hasWinterDecoration =
    showWinterHat || Boolean(winterDecorations.font);
  const editModal = useModalPresence(editOpen);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatarFile, setEditAvatarFile] = useState<File | null>(null);
  const [editAvatarPreview, setEditAvatarPreview] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  // Following list state (shown inside Connections modal)
  const [followingList, setFollowingList] = useState<
    Array<{
      id: string;
      name: string;
      username: string;
      avatar_url: string;
      winter_decorations?: Profile['winter_decorations'];
      is_verified?: boolean;
      banned_until?: string | null;
      ban_reason?: string | null;
    }>
  >([]);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [followingActionId, setFollowingActionId] = useState<string | null>(null);
  const [followingError, setFollowingError] = useState<string | null>(null);
  const [followingQuery, setFollowingQuery] = useState('');
  const followingPlaceholder = useTypingPlaceholder(
    followingQuery,
    PROFILE_SEARCH_PLACEHOLDERS
  );

  const loadProfileData = useCallback(async () => {
    if (!effectiveUserId) {
      setProfile(null);
      setPublicPhotos([]);
      setPublicCollections([]);
      setOwnedCollections([]);
      setSavedPhotos([]);
      setActivities([]);
      setAchievements([]);
      setSubscribersCount(0);
      setIsSubscribed(false);
      setIsFollowRequested(false);
      setIsRestrictedByOwner(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let viewerIsSubscriber = false;
      let viewerIsRestricted = false;
      const myFollowingIds = new Set<string>();

      if (currentUserId) {
        const { data: myFollowingRows } = await supabase
          .from('subscriptions')
          .select('target_user_id')
          .eq('subscriber_id', currentUserId);
        for (const r of myFollowingRows || []) {
          myFollowingIds.add(String(r.target_user_id));
        }
        if (currentUserId !== effectiveUserId) {
          viewerIsSubscriber = myFollowingIds.has(effectiveUserId);
          try {
            const { data: restrRow } = await supabase
              .from('subscription_restrictions')
              .select('id')
              .eq('owner_id', effectiveUserId)
              .eq('restricted_user_id', currentUserId)
              .maybeSingle();
            viewerIsRestricted = Boolean(restrRow);
          } catch {
            viewerIsRestricted = false;
          }
        }
      }

      const canSeeFollowersContent =
        (Boolean(currentUserId) && currentUserId === effectiveUserId) || viewerIsSubscriber;

      const [
        { data: profData },
        { data: directoryData },
        { data: photosData },
        { data: collectionsData },
        { count: subCount },
        { data: actData },
        { data: savedData },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', effectiveUserId).maybeSingle(),
        supabase
          .from('profile_directory')
          .select('*')
          .eq('id', effectiveUserId)
          .maybeSingle(),
        supabase
          .from('photos')
          .select('*')
          .eq('user_id', effectiveUserId)
          .in('privacy', currentUserId ? ['public', 'followers', 'limited'] : ['public'])
          .order('created_at', { ascending: false }),
        supabase
          .from('collections')
          .select('*')
          .eq('user_id', effectiveUserId)
          .order('updated_at', { ascending: false }),
        supabase
          .from('subscriptions')
          .select('*', { count: 'exact', head: true })
          .eq('target_user_id', effectiveUserId),
        supabase
          .from('activity_logs')
          .select('*')
          .eq('user_id', effectiveUserId)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('saved_photos')
          .select(
            `
            *,
            photos:photo_id (
              *,
              profiles:user_id (id, name, username, avatar_url, winter_decorations, is_verified, banned_until, ban_reason)
            )
          `
          )
          .eq('user_id', effectiveUserId)
          .order('created_at', { ascending: false }),
      ]);

      const directoryProfile = directoryData as ProfileDirectoryEntry | null;
      const typedProfile =
        (profData as Profile) ||
        (directoryProfile
          ? {
              ...directoryProfile,
              email: '',
              bio: '',
              created_at: directoryProfile.created_at || '',
            }
          : null);
      let viewerHasRequested = false;
      if (
        currentUserId &&
        currentUserId !== effectiveUserId &&
        !viewerIsSubscriber &&
        typedProfile?.profile_privacy === 'followers'
      ) {
        const { data: requestRow } = await supabase
          .from('follow_requests')
          .select('id')
          .eq('requester_id', currentUserId)
          .eq('target_user_id', effectiveUserId)
          .maybeSingle();
        viewerHasRequested = Boolean(requestRow);
      }

      setProfile(typedProfile);
      setOwnedCollections(
        isOwnProfile ? (collectionsData as Collection[]) || [] : []
      );
      setPublicPhotos(
        ((photosData as Photo[]) || []).filter((p) => {
          if (p.privacy === 'public') return true;
          if (p.privacy === 'followers') return canSeeFollowersContent;
          if (p.privacy === 'limited') {
            return canAccessLimited(effectiveUserId, p.allowed_user_ids, currentUserId);
          }
          return false;
        }).sort(
          (a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned))
        )
      );
      setPublicCollections(
        ((collectionsData as Collection[]) || []).filter((c) => {
          const priv = c.privacy || 'public';
          if (priv === 'public') return true;
          if (priv === 'followers') return canSeeFollowersContent;
          if (priv === 'limited') {
            return canAccessLimited(effectiveUserId, c.allowed_user_ids, currentUserId);
          }
          return false;
        })
      );
      setSubscribersCount(subCount || 0);
      setActivities((actData as ActivityLog[]) || []);
      setIsSubscribed(viewerIsSubscriber);
      setIsFollowRequested(viewerHasRequested);
      setIsRestrictedByOwner(viewerIsRestricted);

      const rawSaved = (savedData as SavedPhotoItem[]) || [];
      setSavedPhotos(
        rawSaved.filter((item) => {
          const ph = item.photos;
          if (!ph) return false;
          if (ph.privacy === 'public') return true;
          if (currentUserId && ph.user_id === currentUserId) return true;
          if (ph.privacy === 'followers' && myFollowingIds.has(ph.user_id)) return true;
          if (
            ph.privacy === 'limited' &&
            canAccessLimited(ph.user_id, ph.allowed_user_ids, currentUserId)
          ) {
            return true;
          }
          return false;
        })
      );

      if (currentUserId && currentUserId === effectiveUserId) {
        const { statuses, newlyLogged } = await syncAndNotifyAchievements(
          effectiveUserId,
          typedProfile,
          onShowToast
        );
        setAchievements(statuses);
        if (newlyLogged.length > 0) {
          const { data: refreshedActs } = await supabase
            .from('activity_logs')
            .select('*')
            .eq('user_id', effectiveUserId)
            .order('created_at', { ascending: false })
            .limit(30);
          setActivities((refreshedActs as ActivityLog[]) || []);
        }
      } else {
        const metrics = await fetchUserAchievementMetrics(
          effectiveUserId,
          typedProfile
        );
        setAchievements(evaluateAchievements(metrics));
      }
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId, currentUserId, isOwnProfile, onShowToast]);

  useEffect(() => {
    if (!winterDecorationsAvailable) return;
    const intervalId = window.setInterval(() => {
      if (!areWinterDecorationsAvailable()) {
        setWinterDecorationsAvailable(false);
        setWinterDecorationsOpen(false);
      }
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [winterDecorationsAvailable]);

  useEffect(() => {
    setActiveTab('photos');
  }, [effectiveUserId]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData, refreshKey]);

  useLayoutEffect(() => {
    const visiblePhotoMenuId = photoMenuPresence.value;
    if (!visiblePhotoMenuId) {
      setPhotoMenuPosition(null);
      return;
    }

    const placeMenu = () => {
      const anchor = photoMenuAnchorRef.current;
      const popover = photoMenuPopoverRef.current;
      if (!anchor || !popover) return;

      const anchorRect = anchor.getBoundingClientRect();
      const popoverRect = popover.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const photoIndex = publicPhotos.findIndex(
        (photo) => photo.id === visiblePhotoMenuId
      );
      const mobile = viewportWidth < 640;
      const preferRight = mobile
        ? photoIndex % 2 === 0
        : anchorRect.left + anchorRect.width / 2 < viewportWidth / 2;
      const rightPosition = anchorRect.right + 8;
      const leftPosition = anchorRect.left - popoverRect.width - 8;
      const maxLeft = Math.max(8, viewportWidth - popoverRect.width - 8);
      const left = Math.min(
        Math.max(preferRight ? rightPosition : leftPosition, 8),
        maxLeft
      );
      const spaceBelow = viewportHeight - anchorRect.bottom - 8;
      const spaceAbove = anchorRect.top - 8;
      const openAbove =
        popoverRect.height > spaceBelow && spaceAbove > spaceBelow;
      const top = openAbove
        ? Math.max(8, anchorRect.top - popoverRect.height - 8)
        : Math.min(
            anchorRect.bottom + 8,
            Math.max(8, viewportHeight - popoverRect.height - 8)
          );

      setPhotoMenuPosition({ left, top });
    };

    placeMenu();
    window.addEventListener('resize', placeMenu);
    window.addEventListener('scroll', placeMenu, true);
    return () => {
      window.removeEventListener('resize', placeMenu);
      window.removeEventListener('scroll', placeMenu, true);
    };
  }, [photoMenuPresence.value, publicPhotos]);

  useEffect(() => {
    if (
      !editOpen &&
      !subscribersModalOpen &&
      !settingsOpen &&
      !privacySettingsOpen &&
      !defaultTabSettingsOpen &&
      !interfaceSettingsOpen &&
      !moreOpen &&
      !landingPageOpen
    ) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (landingPageOpen) setLandingPageOpen(false);
        else if (moreOpen) setMoreOpen(false);
        else if (editOpen) setEditOpen(false);
        else if (privacySettingsOpen) setPrivacySettingsOpen(false);
        else if (interfaceSettingsOpen) setInterfaceSettingsOpen(false);
        else if (defaultTabSettingsOpen) setDefaultTabSettingsOpen(false);
        else if (subscribersModalOpen) setSubscribersModalOpen(false);
        else setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editOpen,
    subscribersModalOpen,
    settingsOpen,
    privacySettingsOpen,
    defaultTabSettingsOpen,
    interfaceSettingsOpen,
    moreOpen,
    landingPageOpen,
  ]);

  useEffect(() => {
    if (!openWinterDecorationsRequest || !isOwnProfile) return;
    if (!areWinterDecorationsAvailable()) {
      onShowToast?.('Winter decorations are no longer available.');
      onWinterDecorationsRequestHandled();
      return;
    }
    setSettingsOpen(true);
    setWinterDecorationsOpen(true);
    onWinterDecorationsRequestHandled();
  }, [
    isOwnProfile,
    onShowToast,
    onWinterDecorationsRequestHandled,
    openWinterDecorationsRequest,
  ]);

  useEffect(() => {
    setProfilePrivacyDraft(profile?.profile_privacy || 'public');
    setPrivacyError(null);
  }, [profile?.id, profile?.profile_privacy]);

  const unlockedAchievements = achievements.filter((a) => a.unlocked);
  const showCollectionsTab = isOwnProfile || publicCollections.length > 0;
  const showAchievementsTab = isOwnProfile || unlockedAchievements.length > 0;
  const showSavedTab = isOwnProfile || savedPhotos.length > 0;

  useEffect(() => {
    if (loading) return;
    if (activeTab === 'collections' && !showCollectionsTab) setActiveTab('photos');
    if (activeTab === 'achievements' && !showAchievementsTab) setActiveTab('photos');
    if (activeTab === 'saved' && !showSavedTab) setActiveTab('photos');
  }, [loading, activeTab, showCollectionsTab, showAchievementsTab, showSavedTab]);

  useEffect(() => {
    let active = true;
    const ids = Array.from(
      new Set([
        ...publicPhotos.map((p) => p.id),
        ...savedPhotos.map((s) => s.photos?.id).filter((id): id is string => Boolean(id)),
      ])
    );
    if (ids.length === 0) {
      setLikeCounts({});
      setLikedIds(new Set());
      return;
    }
    fetchPhotoLikesMap(ids, currentUserId).then((res) => {
      if (!active) return;
      setLikeCounts(res.counts);
      setLikedIds(res.likedIds);
    });
    return () => {
      active = false;
    };
  }, [publicPhotos, savedPhotos, currentUserId]);

  const handleToggleLike = async (photo: { id: string; title: string }) => {
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    if (likeBusyIds.has(photo.id)) return;

    const currentlyLiked = likedIds.has(photo.id);
    setLikeBusyIds((prev) => new Set(prev).add(photo.id));
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (currentlyLiked) next.delete(photo.id);
      else next.add(photo.id);
      return next;
    });
    setLikeCounts((prev) => ({
      ...prev,
      [photo.id]: Math.max(0, (prev[photo.id] || 0) + (currentlyLiked ? -1 : 1)),
    }));

    try {
      const ok = await togglePhotoLike(
        photo.id,
        photo.title,
        currentUserId,
        currentlyLiked
      );
      if (!ok) {
        setLikedIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.add(photo.id);
          else next.delete(photo.id);
          return next;
        });
        setLikeCounts((prev) => ({
          ...prev,
          [photo.id]: Math.max(0, (prev[photo.id] || 0) + (currentlyLiked ? 1 : -1)),
        }));
      }
    } finally {
      setLikeBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(photo.id);
        return next;
      });
    }
  };

  const loadSubscribersModal = useCallback(async () => {
    if (!currentUserId || !isOwnProfile) return;
    setSubscribersLoading(true);
    setSubscribersError(null);
    try {
      const [{ data: subRows, error: subErr }, restrRes] = await Promise.all([
        supabase
          .from('subscriptions')
          .select('subscriber_id, profiles:subscriber_id (id, name, username, avatar_url, winter_decorations, is_verified, banned_until, ban_reason)')
          .eq('target_user_id', currentUserId)
          .order('created_at', { ascending: false }),
        supabase
          .from('subscription_restrictions')
          .select('restricted_user_id, profiles:restricted_user_id (id, name, username, avatar_url, winter_decorations, is_verified, banned_until, ban_reason)')
          .eq('owner_id', currentUserId)
          .order('created_at', { ascending: false }),
      ]);

      if (subErr) {
        setSubscribersError(subErr.message);
      } else {
        const parsedSubs = (subRows || [])
          .map((row: any) => row.profiles)
          .filter(Boolean);
        setSubscribersList(parsedSubs);
      }

      if (!restrRes.error) {
        const parsedRestr = (restrRes.data || [])
          .map((row: any) => row.profiles)
          .filter(Boolean);
        setRestrictedList(parsedRestr);
      }
    } finally {
      setSubscribersLoading(false);
    }
  }, [currentUserId, isOwnProfile]);

  const loadFollowingModal = useCallback(async () => {
    if (!currentUserId || !isOwnProfile) return;
    setFollowingLoading(true);
    setFollowingError(null);
    try {
      const { data: followRows, error: followErr } = await supabase
        .from('subscriptions')
        .select('target_user_id, profiles:target_user_id (id, name, username, avatar_url, winter_decorations, is_verified, banned_until, ban_reason)')
        .eq('subscriber_id', currentUserId)
        .order('created_at', { ascending: false });

      if (followErr) {
        setFollowingError(followErr.message);
      } else {
        const parsed = (followRows || [])
          .map((row: any) => row.profiles)
          .filter(Boolean);
        setFollowingList(parsed);
      }
    } finally {
      setFollowingLoading(false);
    }
  }, [currentUserId, isOwnProfile]);

  if (!effectiveUserId) {
    return (
      <AuthView
        embedded
        onSuccess={onAuthSuccess}
        subtitle="Sign in to view and manage your StartOrigin profile."
      />
    );
  }

  const openSubscribersModal = () => {
    if (!isOwnProfile) return;
    setSubscribersModalTab('followers');
    setFollowingQuery('');
    setFollowingError(null);
    setSubscribersError(null);
    setSubscribersModalOpen(true);
    loadSubscribersModal();
    loadFollowingModal();
  };

  const handleRemoveSubscriber = async (subUser: {
    id: string;
    name: string;
    username: string;
    avatar_url: string;
    winter_decorations?: Profile['winter_decorations'];
  }) => {
    if (!currentUserId || subscriberActionId) return;
    setSubscriberActionId(subUser.id);
    setSubscribersError(null);
    try {
      const { error } = await supabase
        .from('subscriptions')
        .delete()
        .eq('subscriber_id', subUser.id)
        .eq('target_user_id', currentUserId);
      if (error) {
        setSubscribersError(error.message);
        return;
      }
      setSubscribersList((prev) => prev.filter((u) => u.id !== subUser.id));
      setSubscribersCount((c) => Math.max(0, c - 1));
      onShowToast?.(`Removed @${subUser.username} from followers`);
    } finally {
      setSubscriberActionId(null);
    }
  };

  const handleRestrictSubscriber = async (subUser: {
    id: string;
    name: string;
    username: string;
    avatar_url: string;
    winter_decorations?: Profile['winter_decorations'];
  }) => {
    if (!currentUserId || subscriberActionId) return;
    setSubscriberActionId(subUser.id);
    setSubscribersError(null);
    try {
      const { error: delErr } = await supabase
        .from('subscriptions')
        .delete()
        .eq('subscriber_id', subUser.id)
        .eq('target_user_id', currentUserId);
      if (delErr) {
        setSubscribersError(delErr.message);
        return;
      }

      const { error: restrErr } = await supabase
        .from('subscription_restrictions')
        .upsert(
          {
            owner_id: currentUserId,
            restricted_user_id: subUser.id,
          },
          { onConflict: 'owner_id,restricted_user_id' }
        );

      if (restrErr) {
        setSubscribersError(restrErr.message);
        return;
      }

      setSubscribersList((prev) => prev.filter((u) => u.id !== subUser.id));
      setRestrictedList((prev) =>
        prev.some((u) => u.id === subUser.id) ? prev : [subUser, ...prev]
      );
      setSubscribersCount((c) => Math.max(0, c - 1));
      onShowToast?.(`Restricted @${subUser.username} from following`);
    } finally {
      setSubscriberActionId(null);
    }
  };

  const handleAllowUser = async (user: {
    id: string;
    name: string;
    username: string;
    avatar_url: string;
  }) => {
    if (!currentUserId || subscriberActionId) return;
    setSubscriberActionId(user.id);
    setSubscribersError(null);
    try {
      const { error } = await supabase
        .from('subscription_restrictions')
        .delete()
        .eq('owner_id', currentUserId)
        .eq('restricted_user_id', user.id);

      if (error) {
        setSubscribersError(error.message);
        return;
      }
      setRestrictedList((prev) => prev.filter((u) => u.id !== user.id));
      onShowToast?.(`Allowed @${user.username} to follow again`);
    } finally {
      setSubscriberActionId(null);
    }
  };

  const handleToggleSubscribe = async () => {
    if (!currentUserId || !profile || isOwnProfile || subBusy) return;
    if (!isSubscribed && isRestrictedByOwner) {
      onShowToast?.('You are restricted from viewing or following this user.');
      return;
    }
    if (!isSubscribed && isFollowRequested) return;

    setSubBusy(true);
    try {
      if (isSubscribed) {
        const { error } = await supabase
          .from('subscriptions')
          .delete()
          .eq('subscriber_id', currentUserId)
          .eq('target_user_id', profile.id);
        if (!error) {
          setIsSubscribed(false);
          setSubscribersCount((c) => Math.max(0, c - 1));
        }
      } else if (profile.profile_privacy === 'followers') {
        const { error } = await supabase.rpc('request_profile_follow', {
          p_target_id: profile.id,
        });
        if (error) {
          onShowToast?.(`Could not send follow request: ${error.message}`);
          return;
        }
        setIsFollowRequested(true);
        onShowToast?.(`Follow request sent to @${profile.username}`);
      } else {
        const { error } = await supabase.from('subscriptions').insert({
          subscriber_id: currentUserId,
          target_user_id: profile.id,
        });
        if (error) {
          onShowToast?.(`Could not follow this user: ${error.message}`);
          return;
        }
        setIsSubscribed(true);
        setSubscribersCount((c) => c + 1);
        await supabase.from('activity_logs').insert({
          user_id: currentUserId,
          actor_id: currentUserId,
          action_type: 'subscribe',
          target_id: profile.id,
          description: `Followed @${profile.username}`,
          is_public: true,
        });
        syncAndNotifyAchievements(currentUserId, undefined, onShowToast);
      }
    } finally {
      setSubBusy(false);
    }
  };

  const openEditModal = () => {
    if (!profile) return;
    setEditName(profile.name);
    setEditUsername(profile.username);
    setEditBio(profile.bio || '');
    setEditAvatarPreview(profile.avatar_url || '');
    setEditAvatarFile(null);
    setEditError(null);
    setEditOpen(true);
  };

  const handleCopyProfilePhotoLink = async (photo: Photo) => {
    const copied = await copyTextToClipboard(getPhotoShareUrl(photo.id));
    setPhotoMenuOpenId(null);
    onShowToast?.(copied ? 'Photo link copied' : 'Could not copy photo link');
  };

  const handleTogglePhotoPin = async (photo: Photo) => {
    if (!currentUserId || photoActionBusyId) return;
    if (!photo.is_pinned && photo.privacy !== 'public') {
      onShowToast?.('Only public photos can be pinned to your profile.');
      return;
    }

    setPhotoActionBusyId(photo.id);
    try {
      const nextPinned = !photo.is_pinned;
      const { error } = await supabase
        .from('photos')
        .update({ is_pinned: nextPinned })
        .eq('id', photo.id)
        .eq('user_id', currentUserId);
      if (error) {
        onShowToast?.(
          `Could not update pinned photo. Run supabase/pin_profile_photos.sql first. ${error.message}`
        );
        return;
      }

      setPublicPhotos((previous) =>
        previous
          .map((item) =>
            item.id === photo.id ? { ...item, is_pinned: nextPinned } : item
          )
          .sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)))
      );
      setPhotoMenuOpenId(null);
      onShowToast?.(nextPinned ? 'Photo pinned to your profile' : 'Photo unpinned');
      onProfileUpdated();
    } finally {
      setPhotoActionBusyId(null);
    }
  };

  const closeProfilePhotoAction = () => {
    setPhotoActionTarget(null);
    setPhotoAction(null);
    setPhotoActionValue('');
    setPhotoActionCollectionIds([]);
  };

  const handleProfilePhotoAction = async () => {
    if (!currentUserId || !photoActionTarget || !photoAction || photoActionBusyId) {
      return;
    }

    const photo = photoActionTarget;
    setPhotoActionBusyId(photo.id);
    try {
      if (photoAction === 'delete') {
        const storagePaths = getPhotoAssetStoragePaths(photo);
        if (storagePaths.length > 0) {
          const { error: storageError } = await supabase.storage
            .from('photos')
            .remove(storagePaths);
          if (storageError) {
            onShowToast?.(`Could not remove photo files: ${storageError.message}`);
            return;
          }
        }
        const { error } = await supabase
          .from('photos')
          .delete()
          .eq('id', photo.id)
          .eq('user_id', currentUserId);
        if (error) {
          onShowToast?.(`Could not delete photo: ${error.message}`);
          return;
        }
        onShowToast?.('Photo deleted');
      } else {
        const updates =
          photoAction === 'rename'
            ? { title: photoActionValue.trim() }
            : photoAction === 'privacy'
              ? {
                  privacy: photoActionPrivacy,
                  allowed_user_ids:
                    photoActionPrivacy === 'limited' ? photoActionAllowedIds : [],
                  is_pinned:
                    photoActionPrivacy === 'public' ? Boolean(photo.is_pinned) : false,
                }
              : {
                  collection_ids: photoActionCollectionIds,
                  collection_id: photoActionCollectionIds[0] || null,
                };
        if (photoAction === 'rename' && !photoActionValue.trim()) {
          onShowToast?.('Photo name cannot be empty');
          return;
        }
        const { error } = await supabase
          .from('photos')
          .update(updates)
          .eq('id', photo.id)
          .eq('user_id', currentUserId);
        if (error) {
          onShowToast?.(`Could not update photo: ${error.message}`);
          return;
        }
        onShowToast?.(
          photoAction === 'rename'
            ? 'Photo renamed'
            : photoAction === 'privacy'
              ? 'Photo privacy updated'
              : 'Photo collections updated'
        );
      }

      closeProfilePhotoAction();
      await loadProfileData();
      onProfileUpdated();
    } finally {
      setPhotoActionBusyId(null);
    }
  };

  const handleSaveProfilePhotoRetouch = async (
    photo: Photo,
    file: File,
    editState: PhotoEditState
  ) => {
    if (!currentUserId) return;
    const {
      imageUrl,
      storagePath,
      originalImageUrl,
      originalStoragePath,
      cleanupError,
    } = await saveRetouchedPhoto(
      currentUserId,
      photo,
      file,
      editState
    );
    setPublicPhotos((previous) =>
      previous.map((item) =>
        item.id === photo.id
          ? {
              ...item,
              image_url: imageUrl,
              storage_path: storagePath,
              original_image_url: originalImageUrl,
              original_storage_path: originalStoragePath,
              retouch_state: editState,
            }
          : item
      )
    );
    setRetouchTarget(null);
    onProfileUpdated();
    onShowToast?.(
      cleanupError
        ? `Retouch saved, but old image cleanup failed: ${cleanupError}`
        : 'Photo retouched'
    );
  };

  const handleSaveWinterDecorations = async (
    decorations: WinterProfileDecorations
  ) => {
    if (!currentUserId || !profile || !isOwnProfile) {
      throw new Error('You must be signed in to change profile decorations.');
    }
    if (!areWinterDecorationsAvailable()) {
      throw new Error('Winter decorations are no longer available.');
    }

    const savedDecorations = normalizeWinterProfileDecorations(decorations);
    const { error } = await supabase
      .from('profiles')
      .update({ winter_decorations: savedDecorations })
      .eq('id', currentUserId);
    if (error) {
      throw new Error(`Could not save your profile decorations: ${error.message}`);
    }

    setProfile((current) =>
      current ? { ...current, winter_decorations: savedDecorations } : current
    );
    setWinterDecorationsOpen(false);
    onProfileUpdated();
    onShowToast?.('Winter decorations saved.');
  };

  const handleSaveProfilePrivacy = async () => {
    if (!currentUserId || !profile || privacySaving) return;
    setPrivacySaving(true);
    setPrivacyError(null);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ profile_privacy: profilePrivacyDraft })
        .eq('id', currentUserId);
      if (error) {
        setPrivacyError(error.message);
        return;
      }

      setProfile({ ...profile, profile_privacy: profilePrivacyDraft });
      setPrivacySettingsOpen(false);
      onShowToast?.('Profile privacy updated');
      onProfileUpdated();
    } finally {
      setPrivacySaving(false);
    }
  };

  const handleUnfollowUser = async (targetUser: {
    id: string;
    name: string;
    username: string;
  }) => {
    if (!currentUserId || followingActionId) return;
    setFollowingActionId(targetUser.id);
    setFollowingError(null);
    try {
      const { error } = await supabase
        .from('subscriptions')
        .delete()
        .eq('subscriber_id', currentUserId)
        .eq('target_user_id', targetUser.id);
      if (error) {
        setFollowingError(error.message);
        return;
      }
      setFollowingList((prev) => prev.filter((u) => u.id !== targetUser.id));
      onShowToast?.(`Unfollowed @${targetUser.username}`);
      onProfileUpdated();
    } finally {
      setFollowingActionId(null);
    }
  };

  const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditAvatarFile(file);
    setEditAvatarPreview(URL.createObjectURL(file));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !currentUserId) return;
    setEditError(null);

    const nextName = editName.trim();
    const nextUsername = editUsername.trim();
    const nextBio = editBio.trim();
    if (!nextName || !nextUsername) {
      setEditError('Name and username are required.');
      return;
    }

    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(nextUsername)) {
      setEditError('Username must be 3–24 characters (letters, numbers, _, ., -).');
      return;
    }

    setEditSaving(true);
    try {
      // Check case-insensitive username availability if username changed
      if (nextUsername.toLowerCase() !== profile.username.toLowerCase()) {
        const { data: existing } = await supabase
          .from('profiles')
          .select('id')
          .ilike('username', nextUsername)
          .neq('id', currentUserId)
          .maybeSingle();

        if (existing) {
          setEditError('That username is already taken.');
          setEditSaving(false);
          return;
        }
      }

      let nextAvatarUrl = profile.avatar_url;
      if (editAvatarFile) {
        const safeName = sanitizeFilename(editAvatarFile.name || 'avatar.jpg');
        const path = `${currentUserId}/${Date.now()}-${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('avatars')
          .upload(path, editAvatarFile, { upsert: true });

        if (uploadErr) {
          setEditError(`Avatar upload failed: ${uploadErr.message}`);
          setEditSaving(false);
          return;
        }

        const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
        nextAvatarUrl = urlData.publicUrl;
      }

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          name: nextName,
          username: nextUsername,
          bio: nextBio,
          avatar_url: nextAvatarUrl,
        })
        .eq('id', currentUserId);

      if (updateErr) {
        setEditError(updateErr.message);
        return;
      }

      setEditOpen(false);
      setSettingsOpen(false);
      setActiveTab('photos');
      await loadProfileData();
      onProfileUpdated();
    } finally {
      setEditSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 animate-pulse space-y-8">
        <div className="flex items-center gap-6">
          <div className="w-24 h-24 rounded-full bg-[#F5F5F7]" />
          <div className="space-y-2.5">
            <div className="h-5 w-44 rounded bg-[#F5F5F7]" />
            <div className="h-3 w-28 rounded bg-[#F5F5F7]" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="aspect-square rounded-2xl bg-[#F5F5F7]" />
          ))}
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-4">
        {showBackButton && onBack && (
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F5F5F7] text-xs font-medium inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go Back</span>
          </button>
        )}
        <p className="text-sm text-[#737373]">Profile not found.</p>
      </div>
    );
  }

  const canViewProfileDetails =
    isOwnProfile ||
    (profile.profile_privacy !== 'followers' && profile.profile_privacy !== 'private') ||
    isSubscribed;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      {settingsOpen && isOwnProfile ? (
        <section className="max-w-2xl mx-auto space-y-6 animate-tab-panel">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Back to profile"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-black/[0.1] bg-white hover:bg-[#F5F5F7] inline-flex items-center justify-center"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl font-semibold text-[#0A0A0A]">Settings</h1>
              <p className="text-xs text-[#737373]">Manage your profile and app preferences.</p>
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={openEditModal}
              className="w-full min-h-[64px] px-4 rounded-2xl border border-black/[0.08] bg-white hover:bg-[#FAFAFA] text-left inline-flex items-center justify-between gap-4 transition-colors"
            >
              <span className="flex items-center gap-3">
                <Pencil className="w-4 h-4 text-[#525252]" />
                <span>
                  <span className="block text-sm font-medium text-[#0A0A0A]">Edit profile</span>
                </span>
              </span>
              <span aria-hidden="true" className="text-lg text-[#737373]">›</span>
            </button>

            <button
              type="button"
              onClick={() => setPrivacySettingsOpen(true)}
              className="w-full min-h-[64px] px-4 rounded-2xl border border-black/[0.08] bg-white hover:bg-[#FAFAFA] text-left inline-flex items-center justify-between gap-4 transition-colors"
            >
              <span className="flex items-center gap-3">
                <LockKeyhole className="w-4 h-4 text-[#525252]" />
                <span>
                  <span className="block text-sm font-medium text-[#0A0A0A]">Privacy</span>
                  <span className="block mt-0.5 text-xs text-[#737373]">
                    {PROFILE_PRIVACY_OPTIONS.find(
                      (option) => option.value === (profile.profile_privacy || 'public')
                    )?.title || 'Public'}
                  </span>
                </span>
              </span>
              <span aria-hidden="true" className="text-lg text-[#737373]">›</span>
            </button>

            <button
              type="button"
              onClick={() => setDefaultTabSettingsOpen(true)}
              className="w-full min-h-[64px] px-4 rounded-2xl border border-black/[0.08] bg-white hover:bg-[#FAFAFA] text-left inline-flex items-center justify-between gap-4 transition-colors"
            >
              <span className="flex items-center gap-3">
                <Settings className="w-4 h-4 text-[#525252]" />
                <span>
                  <span className="block text-sm font-medium text-[#0A0A0A]">Default tab</span>
                  <span className="block mt-0.5 text-xs text-[#737373]">
                    {DEFAULT_TAB_OPTIONS.find((option) => option.value === defaultTab)?.label || 'Add'}
                  </span>
                </span>
              </span>
              <span aria-hidden="true" className="text-lg text-[#737373]">›</span>
            </button>

            <button
              type="button"
              onClick={() => setInterfaceSettingsOpen(true)}
              className="w-full min-h-[64px] px-4 rounded-2xl border border-black/[0.08] bg-white hover:bg-[#FAFAFA] text-left inline-flex items-center justify-between gap-4 transition-colors"
            >
              <span className="flex items-center gap-3">
                <SunMoon className="w-4 h-4 text-[#525252]" />
                <span>
                  <span className="block text-sm font-medium text-[#0A0A0A]">Interface</span>
                  <span className="block mt-0.5 text-xs text-[#737373]">
                    {theme === 'dark' ? 'Dark mode' : 'Light mode'}
                  </span>
                </span>
              </span>
              <span aria-hidden="true" className="text-lg text-[#737373]">›</span>
            </button>

            {winterDecorationsAvailable && (
              <button
                type="button"
                onClick={() => setWinterDecorationsOpen(true)}
                className="w-full min-h-[64px] rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 via-amber-50 to-sky-50 px-4 text-left transition-colors hover:from-rose-100 hover:via-amber-100 hover:to-sky-100 inline-flex items-center justify-between gap-4"
              >
                <span className="flex items-center gap-3">
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-700" />
                  <span>
                    <span className="winter-decoration-title block text-sm font-medium text-[#0A0A0A]">
                      Decorations
                    </span>
                    <span className="winter-decoration-subtitle mt-0.5 block text-xs text-[#737373]">
                      {WINTER_DECORATIONS_LIMIT_LABEL}
                    </span>
                  </span>
                </span>
                <span aria-hidden="true" className="text-lg text-[#737373]">›</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="w-full min-h-[64px] px-4 rounded-2xl border border-black/[0.08] bg-white hover:bg-[#FAFAFA] text-left inline-flex items-center justify-between gap-4 transition-colors"
            >
              <span>
                <span className="block text-sm font-medium text-[#0A0A0A]">More</span>
                <span className="block mt-0.5 text-xs text-[#737373]">Discord server and more pages.</span>
              </span>
              <span aria-hidden="true" className="text-lg text-[#737373]">›</span>
            </button>
          </div>

          {onSignOut && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="min-h-[44px] px-5 rounded-xl border border-black/[0.12] bg-white hover:bg-[#F5F5F7] text-[#525252] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span className="text-sm font-medium">Log out</span>
              </button>
            </div>
          )}
        </section>
      ) : (
      <>
      {showBackButton && onBack && (
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 py-2 mb-6 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.08] text-xs font-medium text-[#0A0A0A] inline-flex items-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
          <span>Go Back</span>
        </button>
      )}

      {/* Profile Header */}
      <div
        className={`relative isolate flex flex-col justify-between gap-6 border-b border-black/[0.08] pb-8 sm:flex-row sm:items-start ${
          hasWinterDecoration
            ? 'winter-profile-header rounded-3xl bg-gradient-to-br from-slate-100 via-slate-50 to-sky-100 p-3 sm:p-4'
            : ''
        }`}
      >
        <div className="relative z-10 flex items-start gap-5">
          <OnlineStatusAvatar userId={profile.id}>
            <WinterAvatar
              avatarUrl={profile.avatar_url}
              name={profile.name}
              santaHat={showWinterHat}
            />
          </OnlineStatusAvatar>

          <div className="space-y-2 min-w-0">
            <div>
              <div className="flex items-center gap-1.5">
                <h1
                  className="text-xl sm:text-2xl font-semibold text-[#0A0A0A] tracking-tight"
                >
                  <WinterProfileName
                    name={profile.name}
                    decorations={winterDecorations}
                  />
                </h1>
                <VerifiedBadge
                  username={profile.username}
                  isVerified={profile.is_verified}
                  size="md"
                />
                <UserStatusBadges
                  username={profile.username}
                  bannedUntil={profile.banned_until}
                  banReason={profile.ban_reason}
                />
              </div>
              <p className="text-xs text-[#737373]">@{profile.username}</p>
            </div>

            {canViewProfileDetails && profile.bio && (
              <p className="text-xs sm:text-sm text-[#404040] leading-relaxed max-w-lg">
                {profile.bio}
              </p>
            )}

            {canViewProfileDetails && (
              <div className="flex items-center gap-2 text-xs text-[#525252] pt-1 tabular-nums">
                {isOwnProfile ? (
                  <button
                    type="button"
                    onClick={openSubscribersModal}
                    className="hover:text-[#0A0A0A] hover:underline transition-colors focus-visible:outline-2 focus-visible:outline-black rounded"
                  >
                    <strong className="font-semibold text-[#0A0A0A]">
                      {subscribersCount}
                    </strong>{' '}
                    {subscribersCount === 1 ? 'follower' : 'followers'}
                  </button>
                ) : (
                  <span>
                    <strong className="font-semibold text-[#0A0A0A]">
                      {subscribersCount}
                    </strong>{' '}
                    {subscribersCount === 1 ? 'follower' : 'followers'}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-semibold text-[#0A0A0A]">
                    {publicPhotos.length}
                  </strong>{' '}
                  {publicPhotos.length === 1 ? 'photo' : 'photos'}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
          {isOwnProfile ? (
            <>
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Open settings"
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-black/[0.12] bg-white hover:bg-[#F5F5F7] text-xs font-medium text-[#0A0A0A] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(getProfileShareUrl(profile.id));
                  if (ok) {
                    setCopiedProfileLink(true);
                    onShowToast?.('Profile link copied');
                    setTimeout(() => setCopiedProfileLink(false), 2000);
                  }
                }}
                aria-label="Copy profile link"
                title="Copy profile link"
                className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl border border-black/[0.12] bg-white hover:bg-[#F5F5F7] text-[#525252] hover:text-[#0A0A0A] inline-flex items-center justify-center transition-colors shrink-0"
              >
                {copiedProfileLink ? (
                  <Check className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <Link2 className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Sign out"
                  title="Sign out"
                  className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl border border-black/[0.12] bg-white hover:bg-[#F5F5F7] text-[#525252] hover:text-[#0A0A0A] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} />
                </button>
              )}
            </>
          ) : (
            <>
              {currentUserId &&
                (isRestrictedByOwner ? (
                  <span className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F5F5F7] border border-black/[0.08] text-xs font-medium text-[#737373] inline-flex items-center gap-2 whitespace-nowrap">
                    <Ban className="w-3.5 h-3.5" />
                    <span>Restricted</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleSubscribe}
                    disabled={subBusy || isFollowRequested}
                    className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                      isSubscribed || isFollowRequested
                        ? 'bg-[#F5F5F7] text-[#0A0A0A] border border-black/[0.1]'
                        : 'bg-[#0A0A0A] text-white hover:bg-black/85'
                    }`}
                  >
                    {isSubscribed ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : isFollowRequested ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Requested</span>
                      </>
                    ) : profile.profile_privacy === 'followers' ? (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Request to Follow</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                ))}

              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(getProfileShareUrl(profile.id));
                  if (ok) {
                    setCopiedProfileLink(true);
                    onShowToast?.('Profile link copied');
                    setTimeout(() => setCopiedProfileLink(false), 2000);
                  }
                }}
                aria-label="Copy profile link"
                title="Copy profile link"
                className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl border border-black/[0.12] bg-white hover:bg-[#F5F5F7] text-[#525252] hover:text-[#0A0A0A] inline-flex items-center justify-center transition-colors shrink-0"
              >
                {copiedProfileLink ? (
                  <Check className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <Link2 className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>

              <a
                href="https://forms.gle/HgAKvJoMa3mBU3Bd6"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Report user"
                title="Report"
                className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl border border-black/[0.12] bg-white hover:bg-[#F5F5F7] text-[#525252] hover:text-[#0A0A0A] inline-flex items-center justify-center transition-colors shrink-0"
              >
                <Flag className="w-4 h-4" strokeWidth={1.75} />
              </a>
            </>
          )}
        </div>
      </div>

      {!canViewProfileDetails ? (
        <div className="mt-8 rounded-3xl border border-black/[0.08] bg-[#FAFAFA] p-6 text-center">
          <LockKeyhole className="w-5 h-5 mx-auto mb-2 text-[#737373]" strokeWidth={1.75} />
          <p className="text-sm font-medium text-[#0A0A0A]">
            This profile is visible to approved followers
          </p>
          <p className="mt-1 text-xs text-[#737373]">
            {isFollowRequested
              ? 'Your follow request is waiting for approval.'
              : 'Send a follow request to see profile details and content.'}
          </p>
        </div>
      ) : (
        <>
          {/* Segmented Tabs with sliding focus pill */}
          <div className="my-6 w-full sm:w-fit overflow-x-auto">
            <SlidingTabs
              value={activeTab}
              onChange={setActiveTab}
              className="w-max min-w-full sm:min-w-0"
              buttonClassName="min-h-[38px] px-4 py-1.5 text-xs"
              items={[
                { id: 'photos', label: 'Photos' },
                ...(showCollectionsTab
                  ? [{ id: 'collections' as const, label: 'Collections' }]
                  : []),
                ...(showAchievementsTab
                  ? [{ id: 'achievements' as const, label: 'Achievements' }]
                  : []),
                ...(showSavedTab ? [{ id: 'saved' as const, label: 'Saved Photos' }] : []),
                { id: 'activity', label: 'Recent Activity' },
              ]}
            />
          </div>

      <div key={activeTab} className="animate-tab-panel">

      {/* Tab 1: Public Photos Grid (Photo -> Cinema, Name -> Post Page) */}
      {activeTab === 'photos' && (
        <div>
          {publicPhotos.length === 0 ? (
            <div className="py-16 text-center rounded-3xl border border-black/[0.06] bg-[#FAFAFA]">
              <Camera className="w-6 h-6 mx-auto text-[#737373] mb-2" strokeWidth={1.5} />
              <p className="text-xs text-[#737373]">No public photos published yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
              {(() => {
                const cinemaList: CinemaPhoto[] = publicPhotos.map((p) => ({
                  id: p.id,
                  title: p.title,
                  image_url: p.image_url,
                  subtitleProfile: {
                    name: profile.name,
                    username: profile.username,
                    winter_decorations: profile.winter_decorations,
                  },
                }));
                return publicPhotos.map((photo, idx) => (
                  <div key={photo.id} className="group relative flex flex-col">
                    <button
                      type="button"
                      onClick={() => onOpenCinema(cinemaList[idx], cinemaList)}
                      className="block w-full text-left focus-visible:outline-2 focus-visible:outline-black rounded-2xl"
                    >
                    <ResilientImage
                      src={photo.image_url}
                      alt={photo.title}
                      containerClassName="aspect-square rounded-2xl border border-black/[0.06]"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                  {photo.is_pinned && (
                    <span
                      title="Pinned to profile"
                      aria-label="Pinned to profile"
                      className="absolute left-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#0A0A0A] shadow-sm"
                    >
                      <Pin className="h-4 w-4 fill-current" />
                    </span>
                  )}
                  {isOwnProfile && (
                    <>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          const isOpen = photoMenuOpenId === photo.id;
                          setPhotoMenuPosition(null);
                          setPhotoMenuOpenId(isOpen ? null : photo.id);
                        }}
                        ref={
                          photoMenuPresence.value === photo.id
                            ? photoMenuAnchorRef
                            : null
                        }
                        aria-label={`Photo options for ${photo.title}`}
                        className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.08] bg-white/90 text-[#0A0A0A] shadow-sm backdrop-blur hover:bg-white"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      {photoMenuPresence.value === photo.id && (
                        <ModalPortal>
                          <>
                            <div
                              aria-hidden="true"
                              onPointerDown={() => setPhotoMenuOpenId(null)}
                              className="fixed inset-0 z-[99] bg-transparent"
                            />
                            <div
                              ref={photoMenuPopoverRef}
                              onPointerDown={(event) => event.stopPropagation()}
                              onClick={(event) => event.stopPropagation()}
                              role="group"
                              aria-label={`Photo options for ${photo.title}`}
                              style={{
                                position: 'fixed',
                                left: photoMenuPosition?.left ?? 8,
                                top: photoMenuPosition?.top ?? 8,
                                maxHeight: 'calc(100dvh - 16px)',
                                visibility: photoMenuPosition
                                  ? 'visible'
                                  : 'hidden',
                              }}
                              className={`z-[100] w-52 overflow-y-auto rounded-2xl border border-black/[0.1] bg-white p-1.5 shadow-xl ${
                                photoMenuPresence.isClosing
                                  ? 'pointer-events-none animate-popover-out'
                                  : 'animate-popover-in'
                              }`}
                            >
                          <button
                            type="button"
                            onClick={() => handleCopyProfilePhotoLink(photo)}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Copy Link
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoMenuOpenId(null);
                              setRetouchTarget(photo);
                            }}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
                          >
                            <WandSparkles className="h-3.5 w-3.5" />
                            Retouch
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePhotoPin(photo)}
                            disabled={photoActionBusyId === photo.id || (!photo.is_pinned && photo.privacy !== 'public')}
                            title={!photo.is_pinned && photo.privacy !== 'public' ? 'Only public photos can be pinned' : undefined}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <Pin className={`h-3.5 w-3.5 ${photo.is_pinned ? 'fill-current' : ''}`} />
                            {photo.is_pinned ? 'Unpin from Profile' : 'Pin to Profile'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoMenuOpenId(null);
                              setPhotoActionTarget(photo);
                              setPhotoAction('privacy');
                              setPhotoActionPrivacy(photo.privacy);
                              setPhotoActionAllowedIds(photo.allowed_user_ids || []);
                            }}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
                          >
                            <LockKeyhole className="h-3.5 w-3.5" />
                            Change Privacy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoMenuOpenId(null);
                              setPhotoActionTarget(photo);
                              setPhotoAction('rename');
                              setPhotoActionValue(photo.title);
                            }}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoMenuOpenId(null);
                              setPhotoActionTarget(photo);
                              setPhotoAction('collections');
                              setPhotoActionCollectionIds(
                                getPhotoCollectionIds(photo)
                              );
                            }}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
                          >
                            <FolderInput className="h-3.5 w-3.5" />
                            Manage collections
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoMenuOpenId(null);
                              setPhotoActionTarget(photo);
                              setPhotoAction('delete');
                            }}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoMenuOpenId(null);
                              setSettingsOpen(false);
                              onNavigateTab('gallery');
                            }}
                            className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Manage in Gallery
                          </button>
                            </div>
                          </>
                        </ModalPortal>
                      )}
                    </>
                  )}
                  <div className="flex items-start justify-between gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => onOpenPost(photo.id)}
                      className="text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-black rounded-lg"
                    >
                      <p className="text-xs font-medium text-[#0A0A0A] truncate hover:underline">
                        {photo.title}
                      </p>
                      <p className="text-[11px] text-[#737373] tabular-nums">
                        {formatDate(photo.photo_date || photo.created_at)}
                      </p>
                    </button>
                    <LikeButton
                      compact
                      liked={likedIds.has(photo.id)}
                      count={likeCounts[photo.id] || 0}
                      busy={likeBusyIds.has(photo.id)}
                      onToggle={() => handleToggleLike(photo)}
                    />
                  </div>
                </div>
                ));
              })()}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Public Collections Grid */}
      {activeTab === 'collections' && (
        <div>
          {publicCollections.length === 0 ? (
            <div className="py-16 text-center rounded-3xl border border-black/[0.06] bg-[#FAFAFA]">
              <Folder className="w-6 h-6 mx-auto text-[#737373] mb-2" strokeWidth={1.5} />
              <p className="text-xs text-[#737373]">No public collections yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {publicCollections.map((col) => {
                const colPhotos = publicPhotos.filter((photo) =>
                  getPhotoCollectionIds(photo).includes(col.id)
                );
                const previews = colPhotos.slice(0, 4);
                const isCopied = copiedColId === col.id;
                return (
                  <div
                    key={col.id}
                    className="group p-3.5 rounded-3xl border border-black/[0.08] bg-white hover:bg-[#F5F5F7] transition-colors flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenCollection(col.id)}
                      className="block w-full text-left focus-visible:outline-2 focus-visible:outline-black rounded-2xl"
                    >
                      <div className="grid grid-cols-2 gap-1.5 aspect-[4/3] rounded-2xl overflow-hidden bg-[#F5F5F7] mb-3">
                        {previews.length === 0 ? (
                          <div className="col-span-2 flex flex-col items-center justify-center text-[#737373]">
                            <Folder className="w-6 h-6 opacity-40" strokeWidth={1.5} />
                          </div>
                        ) : (
                          previews.map((p) => (
                            <ResilientImage
                              key={p.id}
                              src={p.image_url}
                              alt={p.title}
                              containerClassName="w-full h-full"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                          ))
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => onOpenCollection(col.id)}
                        className="text-left min-w-0 flex-1"
                      >
                        <h3 className="text-sm font-semibold text-[#0A0A0A] truncate">
                          {col.name}
                        </h3>
                        <p className="text-xs text-[#737373] tabular-nums">
                          {colPhotos.length}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const ok = await copyTextToClipboard(
                            getCollectionShareUrl(col.id)
                          );
                          if (ok) {
                            setCopiedColId(col.id);
                            onShowToast?.('Collection link copied');
                            setTimeout(() => {
                              setCopiedColId((prev) => (prev === col.id ? null : prev));
                            }, 2000);
                          }
                        }}
                        aria-label={`Copy link to ${col.name}`}
                        className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl border border-black/[0.08] bg-white hover:bg-black/[0.05] text-[#0A0A0A] inline-flex items-center justify-center gap-1 text-xs font-medium shrink-0 transition-colors"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5" strokeWidth={2} />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Achievements */}
      {activeTab === 'achievements' && showAchievementsTab && (
        <div className="space-y-6">
          {(() => {
            const unlockedCount = unlockedAchievements.length;
            const totalCount = achievements.length || 10;
            const overallPct = Math.round((unlockedCount / totalCount) * 100);
            const visibleAchievements = isOwnProfile
              ? achievements
              : unlockedAchievements;
            return (
              <>
                <div className="p-5 rounded-3xl border border-black/[0.08] bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0A0A0A]">
                      Achievements
                    </h2>
                    <p className="text-xs text-[#737373] mt-0.5 tabular-nums">
                      {unlockedCount} of {totalCount} unlocked
                    </p>
                  </div>
                  <div className="w-full sm:w-48 space-y-1.5">
                    <div className="h-2 w-full rounded-full bg-black/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0A0A0A] transition-all duration-300"
                        style={{ width: `${overallPct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#737373] sm:text-right tabular-nums">
                      {overallPct}% complete
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {visibleAchievements.map((status) => {
                    const { definition, unlocked, progressPct, progressText } = status;
                    return (
                      <button
                        key={definition.id}
                        type="button"
                        onClick={() => setSelectedBadge(status)}
                        className={`p-4 rounded-3xl border text-left transition-all flex items-start gap-3.5 group ${
                          unlocked
                            ? 'border-black/[0.1] bg-white hover:bg-[#F5F5F7]'
                            : 'border-black/[0.06] bg-[#FAFAFA] hover:bg-white'
                        }`}
                      >
                        <AchievementBadgeIcon status={status} size="md" />

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[#0A0A0A] truncate group-hover:underline min-w-0">
                              {definition.name}
                            </h3>
                            {unlocked && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] shrink-0">
                                <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                                <span>Unlocked</span>
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#525252] line-clamp-2">
                            {definition.howToGet}
                          </p>

                          <div className="space-y-1 pt-0.5">
                            <div className="h-1.5 w-full rounded-full bg-black/[0.06] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${progressPct}%`,
                                  backgroundColor: unlocked
                                    ? definition.accentHex
                                    : '#0A0A0A',
                                }}
                              />
                            </div>
                            <p className="text-[11px] text-[#737373] tabular-nums">
                              {progressText}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Tab 4: Saved Photos */}
      {activeTab === 'saved' && (
        <div>
          {savedPhotos.length === 0 ? (
            <div className="py-16 text-center rounded-3xl border border-black/[0.06] bg-[#FAFAFA]">
              <Bookmark className="w-6 h-6 mx-auto text-[#737373] mb-2" strokeWidth={1.5} />
              <p className="text-xs text-[#737373]">
                No saved photos yet. Save a photo from any post page.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
              {(() => {
                const validSaved = savedPhotos.filter((it) => Boolean(it.photos));
                const savedCinemaList: CinemaPhoto[] = validSaved.map((it) => {
                  const p = it.photos!;
                  return {
                    id: p.id,
                    title: p.title,
                    image_url: p.image_url,
                    subtitleProfile: p.profiles
                      ? {
                          name: p.profiles.name,
                          username: p.profiles.username,
                          winter_decorations: p.profiles.winter_decorations,
                        }
                      : undefined,
                  };
                });
                return validSaved.map((item, idx) => {
                  const photo = item.photos!;
                  return (
                    <div key={item.id} className="group flex flex-col">
                      <button
                        type="button"
                        onClick={() => onOpenCinema(savedCinemaList[idx], savedCinemaList)}
                        className="block w-full text-left focus-visible:outline-2 focus-visible:outline-black rounded-2xl"
                      >
                      <ResilientImage
                        src={photo.image_url}
                        alt={photo.title}
                        containerClassName="aspect-square rounded-2xl border border-black/[0.06]"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>
                    <div className="flex items-start justify-between gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => onOpenPost(photo.id)}
                        className="text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-black rounded-lg"
                      >
                        <p className="text-xs font-medium text-[#0A0A0A] truncate hover:underline">
                          {photo.title}
                        </p>
                        <p className="text-[11px] text-[#737373] truncate tabular-nums">
                          {photo.profiles ? `@${photo.profiles.username} · ` : ''}
                          {formatDate(photo.photo_date || photo.created_at)}
                        </p>
                      </button>
                      <LikeButton
                        compact
                        liked={likedIds.has(photo.id)}
                        count={likeCounts[photo.id] || 0}
                        busy={likeBusyIds.has(photo.id)}
                        onToggle={() => handleToggleLike(photo)}
                      />
                    </div>
                  </div>
                  );
                });
              })()}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Recent Activity */}
      {activeTab === 'activity' && (
        <div>
          {activities.length === 0 ? (
            <div className="py-16 text-center rounded-3xl border border-black/[0.06] bg-[#FAFAFA]">
              <p className="text-xs text-[#737373]">No recent activity recorded yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-3xl bg-white overflow-hidden">
              {activities.map((act) => (
                <div
                  key={act.id}
                  className="px-5 py-4 flex items-center justify-between gap-4"
                >
                  <p className="text-xs sm:text-sm text-[#0A0A0A]">{act.description}</p>
                  <span className="text-[11px] text-[#737373] tabular-nums shrink-0">
                    {formatRelativeTime(act.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      </div>
        </>
      )}

      </>
      )}

      {privacySettingsModal.shouldRender && isOwnProfile && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
              privacySettingsModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Privacy settings"
            onClick={() => setPrivacySettingsOpen(false)}
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#0A0A0A] border border-black/[0.08] rounded-3xl p-5 sm:p-7 space-y-5 shadow-2xl animate-modal-pop"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Privacy</h2>
                  <p className="mt-1 text-xs text-[#737373]">
                    Choose who can access your profile and content.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPrivacySettingsOpen(false)}
                  aria-label="Close privacy settings"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-[#F5F5F7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div role="radiogroup" aria-label="Profile privacy" className="space-y-2">
                {PROFILE_PRIVACY_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={profilePrivacyDraft === option.value}
                    onClick={() => setProfilePrivacyDraft(option.value)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                      profilePrivacyDraft === option.value
                        ? 'border-[#0A0A0A] bg-[#F5F5F7]'
                        : 'border-black/[0.08] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{option.title}</span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-[#737373]">
                      {option.description}
                    </span>
                  </button>
                ))}
              </div>
              {privacyError && (
                <p role="alert" className="text-xs text-red-700">
                  {privacyError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPrivacySettingsOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-black/[0.1] bg-white text-xs font-medium hover:bg-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfilePrivacy}
                  disabled={
                    privacySaving ||
                    profilePrivacyDraft === (profile.profile_privacy || 'public')
                  }
                  className="min-h-[40px] px-4 rounded-xl bg-[#0A0A0A] text-white text-xs font-medium hover:bg-black/85 disabled:opacity-40"
                >
                  {privacySaving ? 'Saving...' : 'Save privacy'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {defaultTabSettingsModal.shouldRender && isOwnProfile && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
              defaultTabSettingsModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Default tab settings"
            onClick={() => setDefaultTabSettingsOpen(false)}
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-md bg-white text-[#0A0A0A] border border-black/[0.08] rounded-3xl p-5 sm:p-7 space-y-4 shadow-2xl animate-modal-pop"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Default tab</h2>
                  <p className="mt-1 text-xs text-[#737373]">
                    Choose which app section opens when you sign in.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDefaultTabSettingsOpen(false)}
                  aria-label="Close default tab settings"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-[#F5F5F7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2">
                {DEFAULT_TAB_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={defaultTab === option.value}
                    onClick={() => {
                      onDefaultTabChange(option.value);
                      setDefaultTabSettingsOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-4 rounded-xl border text-left text-sm inline-flex items-center justify-between transition-colors ${
                      defaultTab === option.value
                        ? 'border-[#0A0A0A] bg-[#F5F5F7] font-medium'
                        : 'border-black/[0.08] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    <span>{option.label}</span>
                    {defaultTab === option.value && (
                      <Check className="w-4 h-4" strokeWidth={2} />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {interfaceSettingsModal.shouldRender && isOwnProfile && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
              interfaceSettingsModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Interface settings"
            onClick={() => setInterfaceSettingsOpen(false)}
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-md bg-white text-[#0A0A0A] border border-black/[0.08] rounded-3xl p-5 sm:p-7 space-y-4 shadow-2xl animate-modal-pop"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Interface</h2>
                  <p className="mt-1 text-xs text-[#737373]">
                    Choose the light or dark appearance.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInterfaceSettingsOpen(false)}
                  aria-label="Close interface settings"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-[#F5F5F7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2">
                {(['light', 'dark'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={theme === option}
                    onClick={() => onThemeChange(option)}
                    className={`w-full min-h-[44px] px-4 rounded-xl border text-left text-sm inline-flex items-center justify-between transition-colors ${
                      theme === option
                        ? 'border-[#0A0A0A] bg-[#F5F5F7] font-medium'
                        : 'border-black/[0.08] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    <span>{option === 'dark' ? 'Dark mode' : 'Light mode'}</span>
                    {theme === option && <Check className="w-4 h-4" strokeWidth={2} />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {moreModal.shouldRender && isOwnProfile && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm ${
              moreModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="More"
            onClick={() => setMoreOpen(false)}
          >
            <div
              className={`w-full max-w-sm space-y-4 rounded-3xl border border-black/[0.08] bg-white p-5 shadow-2xl ${
                moreModal.isClosing ? 'animate-modal-pop-out' : 'animate-modal-pop'
              }`}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#0A0A0A]">More</h2>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close more options"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#737373] hover:bg-[#F5F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <a
                href="https://discord.gg/S79atsDBf"
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-black/[0.08] px-4 text-sm font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
              >
                <span className="flex items-center gap-3">
                  <ExternalLink className="h-4 w-4 text-[#525252]" />
                  Discord server
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[#737373]" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setLandingPageOpen(true);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-black/[0.08] px-4 text-left text-sm font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
              >
                <Globe2 className="h-4 w-4 text-[#525252]" />
                Landing
              </button>
            </div>
          </div>
        </ModalPortal>
      )}
      {landingPageModal.shouldRender && isOwnProfile && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-[60] overflow-y-auto bg-white ${
              landingPageModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Landing page"
          >
            <button
              type="button"
              onClick={() => setLandingPageOpen(false)}
              className="fixed left-4 top-4 z-[61] min-h-[42px] px-4 rounded-xl border border-black/[0.1] bg-white/95 text-xs font-medium text-[#0A0A0A] shadow-sm inline-flex items-center gap-2 hover:bg-[#F5F5F7]"
            >
              <ArrowLeft className="w-4 h-4" />
              Go back
            </button>
            <LandingView
              onGetStarted={() => {
                setLandingPageOpen(false);
                onRequireAuth();
              }}
              onSignIn={() => {
                setLandingPageOpen(false);
                onRequireAuth();
              }}
              onExploreFeed={() => {
                setLandingPageOpen(false);
                setSettingsOpen(false);
                onNavigateTab('feed');
              }}
            />
          </div>
        </ModalPortal>
      )}

      {/* Edit Profile Modal (General Only) */}
      {editModal.shouldRender && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
              editModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Edit Profile"
            onClick={() => setEditOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white text-[#0A0A0A] border border-black/[0.08] rounded-3xl p-5 sm:p-7 space-y-5 shadow-2xl animate-modal-pop"
            >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#0A0A0A]">
                Edit Profile
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close edit profile"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-[#F5F5F7] text-[#0A0A0A] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {editError}
                </div>
              )}

              <div className="flex items-center gap-4">
                {editAvatarPreview ? (
                  <img
                    src={editAvatarPreview}
                    alt={editName}
                    className="w-16 h-16 rounded-full object-cover border border-black/[0.08]"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-[#0A0A0A] text-white text-base font-medium flex items-center justify-center">
                    {getInitials(editName)}
                  </div>
                )}

                <label className="min-h-[40px] px-4 py-2 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.08] text-xs font-medium text-[#0A0A0A] cursor-pointer inline-flex items-center">
                  <span>Change Avatar</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarSelected}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                  Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0A0A0A] mb-1.5">
                  Bio
                </label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Tell others about your photography..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-sm resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium text-[#525252] hover:bg-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0A0A0A] text-white text-xs font-medium hover:bg-black/85 disabled:opacity-50"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
          </div>
        </ModalPortal>
      )}

      {/* Connections Modal: Followers | Following | Restricted (Own Profile) */}
      {subscribersModal.shouldRender && isOwnProfile && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
              subscribersModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Manage followers and following"
            onClick={() => setSubscribersModalOpen(false)}
          >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[85vh] flex flex-col bg-white border border-black/[0.08] rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl animate-modal-pop"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#0A0A0A]">
                Connections
              </h2>
              <button
                type="button"
                onClick={() => setSubscribersModalOpen(false)}
                aria-label="Close connections"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-black/[0.08] text-[#0A0A0A] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <SlidingTabs
                value={subscribersModalTab}
                onChange={setSubscribersModalTab}
                className="w-max min-w-full sm:min-w-0"
                buttonClassName="min-h-[36px] px-3 py-1.5 text-xs tabular-nums"
                items={[
                  { id: 'followers', label: `Followers (${subscribersList.length})` },
                  { id: 'following', label: `Following (${followingList.length})` },
                  { id: 'restricted', label: `Restricted (${restrictedList.length})` },
                ]}
              />
            </div>

            {(subscribersError || followingError) && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700">
                {subscribersError || followingError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto pr-1">
              <div key={subscribersModalTab} className="space-y-2.5 animate-tab-panel">
                {subscribersModalTab === 'followers' ? (
                  subscribersLoading ? (
                    <div className="py-10 text-center text-xs text-[#737373]">
                      Loading...
                    </div>
                  ) : subscribersList.length === 0 ? (
                    <div className="py-12 text-center rounded-2xl border border-black/[0.06] bg-[#FAFAFA]">
                      <Users className="w-6 h-6 mx-auto text-[#737373] mb-2" strokeWidth={1.5} />
                      <p className="text-xs text-[#737373]">No followers yet.</p>
                    </div>
                  ) : (
                    subscribersList.map((subUser) => {
                      const busy = subscriberActionId === subUser.id;
                      return (
                        <div
                          key={subUser.id}
                          className="p-3 rounded-2xl border border-black/[0.08] bg-white flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSubscribersModalOpen(false);
                              onOpenProfile?.(subUser.id);
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                          >
                            <OnlineStatusAvatar userId={subUser.id} indicatorSize="small">
                              {subUser.avatar_url ? (
                                <img
                                  src={subUser.avatar_url}
                                  alt={subUser.name}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover border border-black/[0.08] shrink-0"
                                />
                              ) : (
                                <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-white text-xs font-medium flex items-center justify-center shrink-0">
                                  {getInitials(subUser.name)}
                                </span>
                              )}
                            </OnlineStatusAvatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <p className="text-xs font-semibold text-[#0A0A0A] truncate group-hover:underline">
                                  <WinterProfileName
                                    name={subUser.name}
                                    decorations={subUser.winter_decorations}
                                  />
                                </p>
                                <VerifiedBadge username={subUser.username} />
                                <UserStatusBadges
                                  username={subUser.username}
                                  bannedUntil={subUser.banned_until}
                                  banReason={subUser.ban_reason}
                                />
                              </div>
                              <p className="text-[11px] text-[#737373] truncate">
                                @{subUser.username}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRemoveSubscriber(subUser)}
                              aria-label={`Remove @${subUser.username} from followers`}
                              title="Remove from followers"
                              className="min-h-[34px] min-w-[34px] rounded-xl bg-[#F5F5F7] hover:bg-black/[0.08] text-[#0A0A0A] inline-flex items-center justify-center transition-colors disabled:opacity-40"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRestrictSubscriber(subUser)}
                              aria-label={`Restrict @${subUser.username} from following`}
                              title="Restrict from following"
                              className="min-h-[34px] min-w-[34px] rounded-xl border border-red-200 text-red-600 hover:bg-red-50 inline-flex items-center justify-center transition-colors disabled:opacity-40"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )
                ) : subscribersModalTab === 'following' ? (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        strokeWidth={1.75}
                      />
                      <input
                        type="text"
                        value={followingQuery}
                        onChange={(e) => setFollowingQuery(e.target.value)}
                        placeholder={followingPlaceholder}
                        className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-[#F5F5F7] border border-transparent focus:bg-white focus:border-[#0A0A0A] outline-none text-base md:text-xs"
                      />
                    </div>

                    {followingLoading ? (
                      <div className="py-10 text-center text-xs text-[#737373]">
                        Loading...
                      </div>
                    ) : (
                      (() => {
                        const q = followingQuery.trim().toLowerCase().replace(/^@/, '');
                        const filtered = followingList.filter(
                          (u) =>
                            !q ||
                            u.name.toLowerCase().includes(q) ||
                            u.username.toLowerCase().includes(q)
                        );
                        if (filtered.length === 0) {
                          return (
                            <div className="py-10 text-center rounded-2xl border border-black/[0.06] bg-[#FAFAFA]">
                              <Users
                                className="w-6 h-6 mx-auto text-[#737373] mb-2"
                                strokeWidth={1.5}
                              />
                              <p className="text-xs text-[#737373]">
                                {followingList.length === 0
                                  ? 'You are not following anyone yet.'
                                  : 'No matching users found.'}
                              </p>
                            </div>
                          );
                        }
                        return filtered.map((u) => {
                          const busy = followingActionId === u.id;
                          return (
                            <div
                              key={u.id}
                              className="p-3 rounded-2xl border border-black/[0.08] bg-white flex items-center justify-between gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSubscribersModalOpen(false);
                                  onOpenProfile?.(u.id);
                                }}
                                className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                              >
                                <OnlineStatusAvatar userId={u.id} indicatorSize="small">
                                  {u.avatar_url ? (
                                    <img
                                      src={u.avatar_url}
                                      alt={u.name}
                                      referrerPolicy="no-referrer"
                                      className="w-9 h-9 rounded-full object-cover border border-black/[0.08] shrink-0"
                                    />
                                  ) : (
                                    <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-white text-xs font-medium flex items-center justify-center shrink-0">
                                      {getInitials(u.name)}
                                    </span>
                                  )}
                                </OnlineStatusAvatar>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1">
                                    <p className="text-xs font-semibold text-[#0A0A0A] truncate group-hover:underline">
                                      <WinterProfileName
                                        name={u.name}
                                        decorations={u.winter_decorations}
                                      />
                                    </p>
                                    <VerifiedBadge
                                      username={u.username}
                                      isVerified={u.is_verified}
                                    />
                                    <UserStatusBadges
                                      username={u.username}
                                      bannedUntil={u.banned_until}
                                      banReason={u.ban_reason}
                                    />
                                  </div>
                                  <p className="text-[11px] text-[#737373] truncate">
                                    @{u.username}
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleUnfollowUser(u)}
                                className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.08] text-[11px] font-medium text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 shrink-0"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                <span>Unfollow</span>
                              </button>
                            </div>
                          );
                        });
                      })()
                    )}
                  </div>
                ) : subscribersLoading ? (
                  <div className="py-10 text-center text-xs text-[#737373]">
                    Loading...
                  </div>
                ) : restrictedList.length === 0 ? (
                  <div className="py-12 text-center rounded-2xl border border-black/[0.06] bg-[#FAFAFA]">
                    <Ban className="w-6 h-6 mx-auto text-[#737373] mb-2" strokeWidth={1.5} />
                    <p className="text-xs text-[#737373]">No restricted users.</p>
                  </div>
                ) : (
                  restrictedList.map((user) => {
                    const busy = subscriberActionId === user.id;
                    return (
                      <div
                        key={user.id}
                        className="p-3 rounded-2xl border border-black/[0.08] bg-white flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSubscribersModalOpen(false);
                            onOpenProfile?.(user.id);
                          }}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                        >
                          <OnlineStatusAvatar userId={user.id} indicatorSize="small">
                            {user.avatar_url ? (
                              <img
                                src={user.avatar_url}
                                alt={user.name}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-full object-cover border border-black/[0.08] shrink-0"
                              />
                            ) : (
                              <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-white text-xs font-medium flex items-center justify-center shrink-0">
                                {getInitials(user.name)}
                              </span>
                            )}
                          </OnlineStatusAvatar>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <p className="text-xs font-semibold text-[#0A0A0A] truncate group-hover:underline">
                                <WinterProfileName
                                  name={user.name}
                                  decorations={user.winter_decorations}
                                />
                              </p>
                              <VerifiedBadge username={user.username} />
                              <UserStatusBadges
                                username={user.username}
                                bannedUntil={user.banned_until}
                                banReason={user.ban_reason}
                              />
                            </div>
                            <p className="text-[11px] text-[#737373] truncate">
                              @{user.username}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAllowUser(user)}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#0A0A0A] hover:bg-black/85 text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Allow</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}

      {/* Achievement Detail Modal */}
      {photoActionTarget && photoAction && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm animate-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`${photoAction} photo`}
            onClick={closeProfilePhotoAction}
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-sm space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xl animate-modal-pop"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[#0A0A0A]">
                  {photoAction === 'rename'
                    ? 'Rename Photo'
                    : photoAction === 'privacy'
                      ? 'Change Privacy'
                      : photoAction === 'collections'
                        ? 'Manage Collections'
                        : 'Delete Photo'}
                </h2>
                <button
                  type="button"
                  onClick={closeProfilePhotoAction}
                  aria-label="Close photo action"
                  className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#F5F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {photoAction === 'rename' && (
                <input
                  type="text"
                  value={photoActionValue}
                  onChange={(event) => setPhotoActionValue(event.target.value)}
                  aria-label="Photo name"
                  className="min-h-11 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 text-sm outline-none focus:border-[#0A0A0A]"
                  autoFocus
                />
              )}
              {photoAction === 'privacy' && (
                <>
                  <label className="block space-y-1.5 text-xs font-medium text-[#525252]">
                    Photo visibility
                    <select
                      value={photoActionPrivacy}
                      onChange={(event) =>
                        setPhotoActionPrivacy(event.target.value as Photo['privacy'])
                      }
                      className="min-h-11 w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 text-sm text-[#0A0A0A] outline-none focus:border-[#0A0A0A]"
                    >
                      <option value="public">Public</option>
                      <option value="followers">Followers</option>
                      <option value="limited">Limited</option>
                      <option value="unlisted">By Link</option>
                      <option value="private">Private</option>
                    </select>
                  </label>
                  {photoActionPrivacy === 'limited' && currentUserId && (
                    <LimitedUsersPicker
                      compact
                      currentUserId={currentUserId}
                      selectedUserIds={photoActionAllowedIds}
                      onChange={setPhotoActionAllowedIds}
                    />
                  )}
                </>
              )}
              {photoAction === 'collections' && (
                <CollectionMultiSelect
                  collections={ownedCollections}
                  selectedIds={photoActionCollectionIds}
                  onChange={setPhotoActionCollectionIds}
                  ariaLabel="Photo collections"
                />
              )}
              {photoAction === 'delete' && (
                <p className="text-sm leading-relaxed text-[#525252]">
                  Delete “{photoActionTarget.title}”? This cannot be undone.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeProfilePhotoAction}
                  disabled={photoActionBusyId === photoActionTarget.id}
                  className="min-h-10 rounded-xl px-4 text-xs font-medium text-[#525252] hover:bg-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleProfilePhotoAction}
                  disabled={photoActionBusyId === photoActionTarget.id}
                  className={`min-h-10 rounded-xl px-4 text-xs font-medium text-white disabled:opacity-50 ${
                    photoAction === 'delete'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#0A0A0A] hover:bg-black/85'
                  }`}
                >
                  {photoActionBusyId === photoActionTarget.id
                    ? 'Saving...'
                    : photoAction === 'delete'
                      ? 'Delete Photo'
                      : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
      {retouchTarget && (
        <PhotoEditor
          imageUrl={retouchTarget.original_image_url || retouchTarget.image_url}
          fileName={retouchTarget.title}
          initialEdit={retouchTarget.retouch_state}
          onClose={() => setRetouchTarget(null)}
          onSave={(file, editState) =>
            handleSaveProfilePhotoRetouch(retouchTarget, file, editState)
          }
        />
      )}
      <WinterDecorationsModal
        isOpen={winterDecorationsOpen && isOwnProfile && winterDecorationsAvailable}
        profile={profile}
        value={winterDecorations}
        onClose={() => setWinterDecorationsOpen(false)}
        onSave={handleSaveWinterDecorations}
      />
      <AchievementDetailModal
        status={selectedBadge}
        onClose={() => setSelectedBadge(null)}
      />
    </div>
  );
};
