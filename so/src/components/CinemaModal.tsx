import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Link2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { CinemaPhoto } from '../types';
import { supabase } from '../lib/supabase';
import { copyTextToClipboard, getPhotoShareUrl } from '../lib/utils';
import { fetchPhotoLikesMap, togglePhotoLike } from '../lib/likes';
import { ModalPortal } from './ModalPortal';
import { WinterProfileName } from './WinterDecorations';

interface CinemaModalProps {
  items: CinemaPhoto[];
  initialIndex: number;
  currentUserId: string | null;
  onRequireAuth: () => void;
  onShowToast?: (msg: string) => void;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export const CinemaModal: React.FC<CinemaModalProps> = ({
  items,
  initialIndex,
  currentUserId,
  onRequireAuth,
  onShowToast,
  onClose,
}) => {
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [swipeX, setSwipeX] = useState(0);
  const [closeDragY, setCloseDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isSwipeClosing, setIsSwipeClosing] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(
    null
  );
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const gestureAxisRef = useRef<'x' | 'y' | null>(null);
  const didDragRef = useRef(false);
  const closeStartedRef = useRef(false);
  const closeDragYRef = useRef(0);

  useEffect(() => {
    setActiveIndex(
      Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)))
    );
  }, [items, initialIndex]);

  const photo = items[activeIndex] || null;
  const hasMultiple = items.length > 1;
  const hasPrev = hasMultiple && activeIndex > 0;
  const hasNext = hasMultiple && activeIndex < items.length - 1;

  useEffect(() => {
    let active = true;
    setCopied(false);
    setLikeCount(0);
    setLiked(false);
    setSaved(false);

    if (!photo) {
      return;
    }

    fetchPhotoLikesMap([photo.id], currentUserId).then((result) => {
      if (!active) return;
      setLikeCount(result.counts[photo.id] || 0);
      setLiked(result.likedIds.has(photo.id));
    });

    if (!currentUserId) {
      setSaved(false);
      return () => {
        active = false;
      };
    }

    supabase
      .from('saved_photos')
      .select('id')
      .eq('user_id', currentUserId)
      .eq('photo_id', photo.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          onShowToast?.('Could not load saved photo status');
          return;
        }
        setSaved(Boolean(data));
      });

    return () => {
      active = false;
    };
  }, [photo?.id, currentUserId, onShowToast]);

  const resetView = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSwipeX(0);
    setCloseDragY(0);
    closeDragYRef.current = 0;
  }, []);

  const requestClose = useCallback((swipeDismiss = false) => {
    if (closeStartedRef.current) return;
    closeStartedRef.current = true;
    setIsSwipeClosing(swipeDismiss);
    setIsClosing(true);
    window.setTimeout(onClose, 240);
  }, [onClose]);

  useEffect(() => {
    resetView();
  }, [photo?.id, resetView]);

  const goPrev = useCallback(() => {
    if (!hasPrev) return;
    setActiveIndex((idx) => Math.max(0, idx - 1));
  }, [hasPrev]);

  const goNext = useCallback(() => {
    if (!hasNext) return;
    setActiveIndex((idx) => Math.min(items.length - 1, idx + 1));
  }, [hasNext, items.length]);

  const zoomBy = useCallback((delta: number) => {
    setScale((prev) => {
      const next = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, Number((prev + delta).toFixed(2)))
      );
      if (next <= 1) {
        setOffset({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!photo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === '+' || e.key === '=') zoomBy(0.5);
      if (e.key === '-') zoomBy(-0.5);
      if (e.key === '0') resetView();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [photo, requestClose, goPrev, goNext, zoomBy, resetView]);

  if (!photo) return null;

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    zoomBy(delta);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    didDragRef.current = false;
    gestureAxisRef.current = null;

    if (scale > 1) {
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        origX: offset.x,
        origY: offset.y,
      };
      swipeStartRef.current = null;
    } else {
      swipeStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
      };
      panStartRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;

    if (scale > 1 && panStartRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) didDragRef.current = true;
      setOffset({
        x: panStartRef.current.origX + dx,
        y: panStartRef.current.origY + dy,
      });
      return;
    }

    if (scale <= 1 && swipeStartRef.current) {
      const dx = e.clientX - swipeStartRef.current.x;
      const dy = e.clientY - swipeStartRef.current.y;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) didDragRef.current = true;
      if (!gestureAxisRef.current && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
        gestureAxisRef.current = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
      }

      if (gestureAxisRef.current === 'y') {
        closeDragYRef.current = Math.max(0, dy);
        setCloseDragY(closeDragYRef.current);
        setSwipeX(0);
      } else if (gestureAxisRef.current === 'x' && hasMultiple) {
        // Gentle resistance at the ends of the photo list.
        if ((dx > 0 && !hasPrev) || (dx < 0 && !hasNext)) {
          setSwipeX(dx * 0.28);
        } else {
          setSwipeX(dx);
        }
      }
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    panStartRef.current = null;

    if (scale <= 1 && swipeStartRef.current) {
      const elapsed = Date.now() - swipeStartRef.current.time;
      if (gestureAxisRef.current === 'y') {
        const dragDistance = closeDragYRef.current;
        const velocity = dragDistance / Math.max(1, elapsed);
        if (dragDistance > 110 || (velocity > 0.55 && dragDistance > 36)) {
          requestClose(true);
        } else {
          setCloseDragY(0);
          closeDragYRef.current = 0;
        }
      } else if (gestureAxisRef.current === 'x' && hasMultiple) {
        const velocity = Math.abs(swipeX) / Math.max(1, elapsed);
        const passedThreshold =
          Math.abs(swipeX) > 56 || (velocity > 0.35 && Math.abs(swipeX) > 20);

        if (passedThreshold) {
          if (swipeX < 0 && hasNext) {
            goNext();
          } else if (swipeX > 0 && hasPrev) {
            goPrev();
          }
        }
        setSwipeX(0);
      }
    }

    swipeStartRef.current = null;
    gestureAxisRef.current = null;
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 0);
  };

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (didDragRef.current || (event.target as HTMLElement).closest('button')) return;
    requestClose();
  };

  const handleDoubleClick = () => {
    if (scale > 1) {
      resetView();
    } else {
      setScale(2);
    }
  };

  const handleToggleLike = async () => {
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    if (likeBusy) return;

    const wasLiked = liked;
    setLikeBusy(true);
    setLiked(!wasLiked);
    setLikeCount((count) => Math.max(0, count + (wasLiked ? -1 : 1)));
    try {
      const ok = await togglePhotoLike(photo.id, photo.title, currentUserId, wasLiked);
      if (!ok) {
        setLiked(wasLiked);
        setLikeCount((count) => Math.max(0, count + (wasLiked ? 1 : -1)));
        onShowToast?.('Could not update like');
      }
    } finally {
      setLikeBusy(false);
    }
  };

  const handleToggleSave = async () => {
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    if (saveBusy) return;

    setSaveBusy(true);
    try {
      const result = saved
        ? await supabase
            .from('saved_photos')
            .delete()
            .eq('user_id', currentUserId)
            .eq('photo_id', photo.id)
        : await supabase.from('saved_photos').insert({
            user_id: currentUserId,
            photo_id: photo.id,
          });

      if (result.error) {
        onShowToast?.(saved ? 'Could not remove saved photo' : 'Could not save photo');
      } else {
        setSaved(!saved);
        if (!saved) {
          await supabase.from('activity_logs').insert({
            user_id: currentUserId,
            actor_id: currentUserId,
            action_type: 'save_photo',
            target_id: photo.id,
            description: `Saved photo "${photo.title}"`,
            is_public: true,
          });
        }
        onShowToast?.(saved ? 'Photo removed from saved photos' : 'Photo saved');
      }
    } finally {
      setSaveBusy(false);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(getPhotoShareUrl(photo.id));
    if (!ok) {
      onShowToast?.('Could not copy photo link');
      return;
    }
    setCopied(true);
    onShowToast?.('Photo link copied');
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ModalPortal>
    <div
      className={`cinema-modal fixed inset-0 z-50 bg-[#050505]/95 backdrop-blur-2xl flex flex-col justify-between select-none ${
        isClosing ? '' : 'animate-cinema-in'
      } ${
        isDragging ? 'is-dragging' : ''
      }`}
      style={{
        transform: `translate3d(0, ${
          isClosing ? (isSwipeClosing ? '100vh' : '28px') : `${closeDragY}px`
        }, 0)`,
        opacity: isClosing ? 0 : Math.max(0.35, 1 - closeDragY / 600),
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Cinema view for ${photo.title}`}
      onClick={handleClick}
    >
      {/* Top Cinema Bar */}
      <div className="flex items-center justify-between px-4 sm:px-8 py-4 z-10 bg-gradient-to-b from-black/70 to-transparent">
        <div className="min-w-0 pr-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm sm:text-base font-medium text-white truncate">
              {photo.title}
            </h2>
            {hasMultiple && (
              <span className="text-xs text-white/60 tabular-nums shrink-0">
                {activeIndex + 1} / {items.length}
              </span>
            )}
          </div>
          {photo.subtitleProfile ? (
            <p className="text-xs text-white/60 truncate mt-0.5">
              <WinterProfileName
                name={photo.subtitleProfile.name}
                decorations={photo.subtitleProfile.winter_decorations}
              />{' '}
              · @{photo.subtitleProfile.username}
            </p>
          ) : photo.subtitle ? (
            <p className="text-xs text-white/60 truncate mt-0.5">{photo.subtitle}</p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => requestClose()}
          aria-label="Close cinema view"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
        >
          <X className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Main Zoomable & Swipeable Stage */}
      <div
        className={`relative flex-1 flex items-center justify-center overflow-hidden px-4 touch-none ${
          scale > 1
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : hasMultiple
            ? 'cursor-grab'
            : 'cursor-zoom-in'
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {hasPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Previous photo"
            className="hidden sm:flex absolute left-5 z-20 min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/12 hover:bg-white/25 text-white backdrop-blur-md transition-colors"
          >
            <ChevronLeft className="w-5 h-5" strokeWidth={1.85} />
          </button>
        )}

        <img
          src={photo.image_url}
          alt={photo.title}
          referrerPolicy="no-referrer"
          draggable={false}
          style={{
            transform:
              scale > 1
                ? `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`
                : `translate3d(${swipeX}px, 0, 0) scale(1)`,
            transition: isDragging
              ? 'none'
              : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="max-h-[76vh] max-w-[92vw] object-contain rounded-lg shadow-2xl"
        />

        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Next photo"
            className="hidden sm:flex absolute right-5 z-20 min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/12 hover:bg-white/25 text-white backdrop-blur-md transition-colors"
          >
            <ChevronRight className="w-5 h-5" strokeWidth={1.85} />
          </button>
        )}
      </div>

      {/* Bottom Zoom & Collection Step Controls */}
      <div className="flex flex-col items-center gap-2.5 px-4 py-5 z-10 bg-gradient-to-t from-black/70 to-transparent">
        <div className="flex items-center gap-1 bg-white/10 backdrop-blur-xl border border-white/15 rounded-2xl p-1.5 text-white">
          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={goPrev}
                disabled={!hasPrev}
                aria-label="Previous photo"
                className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/15 disabled:opacity-35 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={!hasNext}
                aria-label="Next photo"
                className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/15 disabled:opacity-35 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="sm:hidden w-px h-5 bg-white/15 mx-1" />
            </>
          )}

          <button
            type="button"
            onClick={() => zoomBy(-0.5)}
            disabled={scale <= MIN_SCALE}
            aria-label="Zoom out"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/15 disabled:opacity-35 transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>

          <span className="px-3 text-xs font-medium tabular-nums min-w-[54px] text-center">
            {Math.round(scale * 100)}%
          </span>

          <button
            type="button"
            onClick={() => zoomBy(0.5)}
            disabled={scale >= MAX_SCALE}
            aria-label="Zoom in"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/15 disabled:opacity-35 transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-white/15 mx-1" />

          <button
            type="button"
            onClick={resetView}
            disabled={scale === 1 && offset.x === 0 && offset.y === 0}
            aria-label="Reset zoom"
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl text-xs font-medium hover:bg-white/15 disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleLike}
            disabled={likeBusy}
            aria-pressed={liked}
            aria-label={liked ? `Unlike photo (${likeCount} likes)` : `Like photo (${likeCount} likes)`}
            title={liked ? 'Unlike photo' : 'Like photo'}
            className={`min-h-[36px] px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-medium transition-colors disabled:opacity-50 ${
              liked
                ? 'border-white bg-white text-[#0A0A0A]'
                : 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            <span>{likeCount}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            aria-label={copied ? 'Photo link copied' : 'Copy photo link'}
            title={copied ? 'Copied' : 'Copy link'}
            className="min-h-[36px] px-3 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-2 text-xs font-medium transition-colors"
          >
            {copied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleSave}
            disabled={saveBusy}
            aria-label={saved ? 'Remove photo from saved photos' : 'Save photo'}
            aria-pressed={saved}
            title={saved ? 'Saved' : 'Save photo'}
            className={`min-h-[36px] px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-medium transition-colors disabled:opacity-50 ${
              saved
                ? 'border-white bg-white text-[#0A0A0A]'
                : 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
            <span>{saved ? 'Saved' : 'Save'}</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
