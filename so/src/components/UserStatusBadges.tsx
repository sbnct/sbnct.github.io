import React, { useEffect, useState } from 'react';
import { Ban, Bot, X } from 'lucide-react';
import { ModalPortal } from './ModalPortal';

const BOT_USERNAMES = new Set(['lee', 'chak', 'odek']);

export function isBotUsername(username?: string | null): boolean {
  return BOT_USERNAMES.has((username || '').trim().toLowerCase());
}

interface UserStatusBadgesProps {
  username?: string | null;
  bannedUntil?: string | null;
  banReason?: string | null;
}

export const UserStatusBadges: React.FC<UserStatusBadgesProps> = ({
  username,
  bannedUntil,
  banReason,
}) => {
  const [showBanDetails, setShowBanDetails] = useState(false);
  const bannedUntilDate = bannedUntil ? new Date(bannedUntil) : null;
  const isBanned =
    bannedUntilDate !== null &&
    Number.isFinite(bannedUntilDate.getTime()) &&
    bannedUntilDate.getTime() > Date.now();
  const isBot = isBotUsername(username);

  useEffect(() => {
    if (!showBanDetails) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowBanDetails(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showBanDetails]);

  if (!isBanned && !isBot) return null;

  const reason = banReason?.trim() || 'No reason provided';
  const formattedUntil = bannedUntilDate?.toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <>
      {isBanned && (
        <span
          role="button"
          tabIndex={0}
          aria-label="Banned user. Click for details."
          aria-haspopup="dialog"
          onClick={(event) => {
            event.stopPropagation();
            event.preventDefault();
            setShowBanDetails(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              setShowBanDetails(true);
            }
          }}
          className="inline-flex min-h-[20px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 text-[10px] font-semibold leading-none text-red-700 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-600"
        >
          <Ban className="h-3 w-3" />
          Banned
        </span>
      )}
      {isBot && (
        <span className="inline-flex min-h-[20px] shrink-0 items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 text-[10px] font-semibold leading-none text-violet-700">
          <Bot className="h-3 w-3" />
          Bot
        </span>
      )}
      {showBanDetails && isBanned && formattedUntil && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm animate-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Ban details"
            onClick={() => setShowBanDetails(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-red-100 bg-white p-5 shadow-2xl animate-modal-pop"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <h2 className="text-sm font-semibold text-red-700">
                  Account temporarily banned
                </h2>
                <button
                  type="button"
                  onClick={() => setShowBanDetails(false)}
                  aria-label="Close ban details"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#737373] hover:bg-[#F5F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#404040]">
                This user is banned until {formattedUntil} for {reason}.
              </p>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
};
