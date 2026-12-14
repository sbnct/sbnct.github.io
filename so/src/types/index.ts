export type NavTab = 'feed' | 'search' | 'add' | 'gallery' | 'notifications' | 'profile';
export type ProfilePrivacy = 'public' | 'followers' | 'private';

export type VisibilityLevel = 'public' | 'followers' | 'limited' | 'unlisted' | 'private';
export type PhotoPrivacy = VisibilityLevel;
export type CollectionPrivacy = VisibilityLevel;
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

export interface PhotoEditState {
  effect: PhotoEffect;
  rotation: number;
  crop: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export type WinterProfileFont =
  | 'Edu VIC WA NT Hand'
  | 'Bitcount Grid Double'
  | 'Shizuru'
  | 'Do Hyeon'
  | 'Bungee'
  | 'Orbitron'
  | 'Righteous'
  | 'Caveat';

export interface WinterProfileDecorations {
  santaHat: boolean;
  font: WinterProfileFont | null;
}

export interface Profile {
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatar_url: string;
  winter_decorations?: WinterProfileDecorations | null;
  is_verified?: boolean;
  profile_privacy?: ProfilePrivacy;
  banned_until?: string | null;
  ban_reason?: string | null;
  created_at: string;
}

export interface ProfileDirectoryEntry {
  id: string;
  name: string;
  username: string;
  avatar_url: string;
  winter_decorations?: WinterProfileDecorations | null;
  is_verified?: boolean;
  profile_privacy: ProfilePrivacy;
  banned_until?: string | null;
  ban_reason?: string | null;
  created_at: string | null;
}

export interface Collection {
  id: string;
  user_id: string;
  name: string;
  privacy?: CollectionPrivacy;
  allowed_user_ids?: string[] | null;
  created_at: string;
  updated_at: string;
}

export interface Photo {
  id: string;
  user_id: string;
  collection_id: string | null;
  collection_ids?: string[];
  title: string;
  image_url: string;
  storage_path: string | null;
  original_image_url?: string | null;
  original_storage_path?: string | null;
  retouch_state?: PhotoEditState | null;
  privacy: PhotoPrivacy;
  is_pinned?: boolean;
  allowed_user_ids?: string[] | null;
  tags: string[];
  photo_date: string;
  created_at: string;
}

export interface PhotoWithAuthor extends Photo {
  profiles?: Pick<
    Profile,
    | 'id'
    | 'name'
    | 'username'
    | 'avatar_url'
    | 'winter_decorations'
    | 'is_verified'
    | 'banned_until'
    | 'ban_reason'
  > | null;
  collections?: Pick<Collection, 'id' | 'name' | 'privacy' | 'allowed_user_ids'> | null;
  likes_count?: number;
  liked_by_me?: boolean;
}

export interface ActivityLog {
  id: string;
  user_id: string;
  actor_id: string | null;
  action_type: 'upload' | 'collection' | 'like' | 'subscribe' | 'save_collection' | 'save_photo' | 'achievement';
  target_id: string | null;
  description: string;
  is_public: boolean;
  created_at: string;
}

export type NotificationType = 'follow' | 'follow_request' | 'new_post' | 'like' | 'ban';

export interface AppNotification {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: NotificationType;
  photo_id: string | null;
  follow_request_id?: string | null;
  ban_until?: string | null;
  ban_reason?: string | null;
  is_read: boolean;
  created_at: string;
  actor?: Pick<
    Profile,
    | 'id'
    | 'name'
    | 'username'
    | 'avatar_url'
    | 'winter_decorations'
    | 'is_verified'
    | 'profile_privacy'
    | 'banned_until'
    | 'ban_reason'
  > | null;
  photo?: Pick<Photo, 'id' | 'title' | 'image_url'> | null;
}

export interface SavedPhotoItem {
  id: string;
  user_id: string;
  photo_id: string;
  created_at: string;
  photos?: PhotoWithAuthor | null;
}

export interface SavedCollectionItem {
  id: string;
  user_id: string;
  collection_id: string;
  created_at: string;
  collections?: (Collection & {
    profiles?: Pick<Profile, 'id' | 'name' | 'username' | 'avatar_url'> | null;
    preview_photos?: Photo[];
    photo_count?: number;
  }) | null;
}

export interface CinemaPhoto {
  id: string;
  title: string;
  image_url: string;
  subtitle?: string;
  subtitleProfile?: Pick<Profile, 'name' | 'username' | 'winter_decorations'>;
}
