import React, { useEffect, useState } from 'react';
import { Snowflake, Sparkles, X } from 'lucide-react';
import type { Profile, WinterProfileDecorations, WinterProfileFont } from '../types';
import {
  normalizeWinterProfileDecorations,
  WINTER_DECORATIONS_LIMIT_LABEL,
  WINTER_PROFILE_FONTS,
} from '../lib/winterDecorations';
import { getInitials } from '../lib/utils';
import { ModalPortal, useModalPresence } from './ModalPortal';
import santaHatImage from '../assets/winter-santa-hat.svg';

interface WinterWelcomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWhere: () => void;
}

export const WinterWelcomeModal: React.FC<WinterWelcomeModalProps> = ({
  isOpen,
  onClose,
  onWhere,
}) => {
  const modal = useModalPresence(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!modal.shouldRender) return null;

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm ${
          modal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Winter decorations announcement"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/70 bg-white p-6 shadow-2xl animate-modal-pop"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-rose-400 via-amber-300 to-sky-400" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close winter decorations announcement"
            className="absolute right-3 top-4 flex h-9 w-9 items-center justify-center rounded-full text-[#737373] hover:bg-[#F5F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-100 via-amber-50 to-sky-100 text-[#525252]">
            <Sparkles className="h-5 w-5" />
          </div>
          <h2 className="pr-8 text-lg font-semibold tracking-tight text-[#0A0A0A]">
            Merry Christmas!
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#525252]">
            You can choose winter decorations for your profile.
          </p>
          <p className="mt-3 text-xs font-medium text-[#737373]">
            {WINTER_DECORATIONS_LIMIT_LABEL}
          </p>
          <button
            type="button"
            onClick={onWhere}
            className="mt-5 min-h-11 w-full rounded-xl bg-[#0A0A0A] px-4 text-sm font-medium text-white transition-colors hover:bg-black/80"
          >
            Where?!
          </button>
        </div>
      </div>
    </ModalPortal>
  );
};

interface WinterAvatarProps {
  avatarUrl: string;
  name: string;
  santaHat: boolean;
  size?: 'profile' | 'preview';
}

export const WinterAvatar: React.FC<WinterAvatarProps> = ({
  avatarUrl,
  name,
  santaHat,
  size = 'profile',
}) => {
  const sizeClass = size === 'profile' ? 'h-20 w-20' : 'h-16 w-16';
  const hatClass =
    size === 'profile'
      ? 'absolute -right-2 -top-5 w-[4.75rem]'
      : 'absolute -right-1.5 -top-4 w-[3.75rem]';

  return (
    <span className={`relative inline-flex shrink-0 ${sizeClass}`}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full rounded-full border border-black/[0.08] object-cover"
        />
      ) : (
        <span
          className={`flex h-full w-full items-center justify-center rounded-full bg-[#0A0A0A] text-white ${
            size === 'profile' ? 'text-xl font-medium' : 'text-base font-medium'
          }`}
        >
          {getInitials(name)}
        </span>
      )}
      {santaHat && (
        <img
          src={santaHatImage}
          alt=""
          aria-hidden="true"
          className={`${hatClass} pointer-events-none z-10 h-auto drop-shadow-sm`}
        />
      )}
    </span>
  );
};

interface WinterSnowfallProps {
  opacity: number;
  enabled?: boolean;
}

export const WinterSnowfall: React.FC<WinterSnowfallProps> = ({
  opacity,
  enabled = true,
}) => {
  if (!enabled) return null;

  return (
    <span
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      aria-hidden="true"
      style={{ opacity: Math.min(100, Math.max(0, opacity)) / 100 }}
    >
      {Array.from({ length: 28 }, (_, index) => {
        const diameter = 2 + (index % 4);
        return (
          <span
            key={index}
            className="winter-snowflake"
            style={{
              left: `${(index * 37 + 5) % 100}%`,
              width: `${diameter}px`,
              height: `${diameter}px`,
              animationDelay: `-${(index * 1.7) % 12}s`,
              animationDuration: `${8 + (index % 7)}s`,
            }}
          />
        );
      })}
    </span>
  );
};

interface WinterDecorationsModalProps {
  isOpen: boolean;
  profile: Pick<Profile, 'name' | 'username' | 'avatar_url' | 'bio'>;
  value: WinterProfileDecorations;
  onClose: () => void;
  onSave: (decorations: WinterProfileDecorations) => Promise<void>;
}

export const WinterDecorationsModal: React.FC<WinterDecorationsModalProps> = ({
  isOpen,
  profile,
  value,
  onClose,
  onSave,
}) => {
  const modal = useModalPresence(isOpen);
  const [draft, setDraft] = useState<WinterProfileDecorations>(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(normalizeWinterProfileDecorations(value));
    setError(null);
  }, [isOpen, value.santaHat, value.snow, value.snowOpacity, value.font]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, saving]);

  if (!modal.shouldRender) return null;

  const updateDraft = (patch: Partial<WinterProfileDecorations>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Could not save your winter decorations.'
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedFont: WinterProfileFont | null = draft.font;
  const previewStyle = selectedFont
    ? { fontFamily: `"${selectedFont}", sans-serif` }
    : undefined;

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm sm:p-4 ${
          modal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Profile decorations"
        onClick={onClose}
      >
        <div
          className={`flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white shadow-2xl ${
            modal.isClosing ? 'animate-modal-pop-out' : 'animate-modal-pop'
          }`}
          onClick={(event) => event.stopPropagation()}
        >
          <header className="flex items-start justify-between gap-3 border-b border-black/[0.08] px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#0A0A0A]">
                Winter decorations
              </h2>
              <p className="mt-1 text-xs text-[#737373]">
                {WINTER_DECORATIONS_LIMIT_LABEL}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Close decorations"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#737373] hover:bg-[#F5F5F7] disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
            <section
              className="winter-decoration-preview relative isolate overflow-hidden rounded-2xl border border-sky-200 bg-gradient-to-br from-slate-100 via-slate-50 to-sky-100 p-4"
              aria-label="Profile preview"
            >
              {draft.snow && (
                <WinterSnowfall opacity={draft.snowOpacity} />
              )}
              <div className="relative z-10 flex items-center gap-3">
                <WinterAvatar
                  avatarUrl={profile.avatar_url}
                  name={profile.name}
                  santaHat={draft.santaHat}
                  size="preview"
                />
                <div className="min-w-0">
                  <p
                    className="truncate text-sm font-semibold text-[#0A0A0A]"
                    style={previewStyle}
                  >
                    {profile.name}
                  </p>
                  <p className="truncate text-xs text-[#737373]">@{profile.username}</p>
                  {profile.bio && (
                    <p className="mt-1 line-clamp-2 text-xs text-[#404040]">
                      {profile.bio}
                    </p>
                  )}
                </div>
              </div>
              <p className="relative z-10 mt-3 text-[10px] font-medium uppercase tracking-wide text-[#737373]">
                Preview
              </p>
            </section>

            <div className="space-y-2">
              <button
                type="button"
                aria-pressed={draft.santaHat}
                onClick={() => updateDraft({ santaHat: !draft.santaHat })}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-black/[0.08] px-3.5 text-left hover:bg-[#FAFAFA]"
              >
                <span className="text-sm font-medium text-[#0A0A0A]">
                  Santa hat on avatar
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    draft.santaHat
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-[#F5F5F7] text-[#737373]'
                  }`}
                >
                  {draft.santaHat ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={draft.snow}
                onClick={() => updateDraft({ snow: !draft.snow })}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-black/[0.08] px-3.5 text-left hover:bg-[#FAFAFA]"
              >
                <span className="flex items-center gap-2 text-sm font-medium text-[#0A0A0A]">
                  <Snowflake className="h-4 w-4 text-sky-600" />
                  Snowfall on profile
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    draft.snow
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-[#F5F5F7] text-[#737373]'
                  }`}
                >
                  {draft.snow ? 'On' : 'Off'}
                </span>
              </button>

              <label className="block rounded-xl border border-black/[0.08] px-3.5 py-3">
                <span className="mb-2 flex items-center justify-between gap-3 text-xs font-medium text-[#404040]">
                  <span>Snow opacity</span>
                  <span className="tabular-nums">{draft.snowOpacity}%</span>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={draft.snowOpacity}
                  disabled={!draft.snow}
                  onChange={(event) =>
                    updateDraft({ snowOpacity: Number(event.target.value) })
                  }
                  aria-label="Snow opacity"
                  className="min-h-8 w-full accent-sky-600 disabled:opacity-40"
                />
              </label>

              <label className="block rounded-xl border border-black/[0.08] px-3.5 py-3">
                <span className="mb-2 block text-xs font-medium text-[#404040]">
                  Profile font
                </span>
                <select
                  value={draft.font || ''}
                  onChange={(event) => {
                    const font =
                      WINTER_PROFILE_FONTS.find(
                        (candidate) => candidate === event.target.value
                      ) || null;
                    updateDraft({ font });
                  }}
                  className="min-h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm text-[#0A0A0A]"
                >
                  <option value="">Default</option>
                  {WINTER_PROFILE_FONTS.map((font) => (
                    <option key={font} value={font}>
                      {font}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {error && (
              <p role="alert" className="text-xs text-red-600">
                {error}
              </p>
            )}
          </div>

          <footer className="flex justify-end gap-2 border-t border-black/[0.08] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-10 rounded-xl px-4 text-xs font-medium text-[#525252] hover:bg-[#F5F5F7] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-h-10 rounded-xl bg-[#0A0A0A] px-4 text-xs font-semibold text-white hover:bg-black/85 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save decorations'}
            </button>
          </footer>
        </div>
      </div>
    </ModalPortal>
  );
};
