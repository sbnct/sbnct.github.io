import { Photo } from '../types';

export function getPhotoCollectionIds(
  photo: Pick<Photo, 'collection_id' | 'collection_ids'>
): string[] {
  const collectionIds = [...new Set(photo.collection_ids || [])];
  if (photo.collection_id && !collectionIds.includes(photo.collection_id)) {
    collectionIds.unshift(photo.collection_id);
  }
  return collectionIds;
}
