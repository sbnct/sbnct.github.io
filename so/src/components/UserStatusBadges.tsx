import React, { useEffect, useState } from 'react';
import { Ban, Bot, Handshake, X } from 'lucide-react';
import { ModalPortal, useModalPresence } from './ModalPortal';

const BOT_USERNAMES = new Set(['lee', 'chak', 'odek']);
const EARLY_TESTER_USERNAMES = new Set([
  'rolee',
  'julestine',
  'wonten.memory',
  'alexis',
]);

export function isBotUsername(username?: string | null): boolean {
  return BOT_USERNAMES.has((username || '').trim().toLowerCase());
}

export function isEarlyTesterUsername(username?: string | null): boolean {
  return EARLY_TESTER_USERNAMES.has((username || '').trim().toLowerCase());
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
  const [showEarlyTesterDetails, setShowEarlyTesterDetails] = useState(false);
  const banDetailsModal = useModalPresence(showBanDetails);
  const earlyTesterModal = useModalPresence(showEarlyTesterDetails);
  const bannedUntilDate = bannedUntil ? new Date(bannedUntil) : null;
  const isBanned =
    bannedUntilDate !== null &&
    Number.isFinite(bannedUntilDate.getTime()) &&
    bannedUntilDate.getTime() > Date.now();
  const isBot = isBotUsername(username);
  const isEarlyTester = isEarlyTesterUsername(username);

  useEffect(() => {
    if (!showBanDetails && !showEarlyTesterDetails) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowBanDetails(false);
        setShowEarlyTesterDetails(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showBanDetails, showEarlyTesterDetails]);

  if (!isBanned && !isBot && !isEarlyTester) return null;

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
      {isEarlyTester && (
        <span
          role="button"
          tabIndex={0}
          aria-label="Early tester badge. Click for details."
          aria-haspopup="dialog"
          onClick={(event) => {
            event.stopPropagation();
            event.preventDefault();
            setShowEarlyTesterDetails(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              setShowEarlyTesterDetails(true);
            }
          }}
          className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-amber-600"
        >
          <Handshake className="h-3 w-3" strokeWidth={2.2} />
        </span>
      )}
      {earlyTesterModal.shouldRender && isEarlyTester && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm ${
              earlyTesterModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Early tester badge details"
            onClick={() => setShowEarlyTesterDetails(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-amber-100 bg-white p-5 shadow-2xl animate-modal-pop"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
                    <Handshake className="h-4 w-4" strokeWidth={2.2} />
                  </span>
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">Early tester</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEarlyTesterDetails(false)}
                  aria-label="Close early tester details"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#737373] hover:bg-[#F5F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#404040]">
                This user tested the app and gave some useful feedback on the start of the project.
              </p>
            </div>
          </div>
        </ModalPortal>
      )}
      {banDetailsModal.shouldRender && isBanned && formattedUntil && (
        <ModalPortal>
          <div
            className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm ${
              banDetailsModal.isClosing ? 'modal-closing' : 'animate-modal-backdrop'
            }`}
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
