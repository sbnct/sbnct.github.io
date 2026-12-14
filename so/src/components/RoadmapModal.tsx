import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { ModalPortal, useModalPresence } from './ModalPortal';

export const APP_VERSION = 'v1.4.2';

interface RoadmapRelease {
  version: string;
  date: string;
  latest?: boolean;
  items: string[];
}

const RELEASES: RoadmapRelease[] = [
  {
    version: 'v1.4.2',
    date: '12 Dec 2026',
    latest: true,
    items: ['Winter decorations (beta)'],
  },
  {
    version: 'v1.4.1',
    date: '14 Dec 2026',
    items: [
      'Ability to store a photo in several collections',
      'Retouch fixes',
      'Trial Staff badge added',
      'Minor improvements',
    ],
  },
  {
    version: 'v1.4.0',
    date: '12 Dec 2026',
    items: [
      'UX and UI improvements in photo upload',
      'Basic photo redactor',
      'Minor improvements',
    ],
  },
  {
    version: 'v1.3.1',
    date: '9 Dec 2026',
    items: ['Just a quick fix :)'],
  },
  {
    version: 'v1.3.0',
    date: '2 Dec 2026',
    items: [
      'Settings added (profile privacy and default tab)',
      'Dark mode',
      'Added online status',
      'Fixed restricted possibilities',
      'Minor improvements',
    ],
  },
  {
    version: 'v1.2.1',
    date: '1 Dec 2026',
    items: [
      'Added a new badge (Early tester)',
      'Added bans for violating rules',
      'Minor improvements',
    ],
  },
  {
    version: 'v1.2.0',
    date: '28 Nov 2026',
    items: [
      'Design optimised',
      'Notifications added',
      'Minor improvements',
    ],
  },
  {
    version: 'v1.1.1',
    date: '25 Nov 2026',
    items: [
      'Added new privacy setting for photos and collections',
      "Added following control in 'Edit Profile'",
      'Minor improvements',
    ],
  },
  {
    version: 'v1.1.0',
    date: '22 Nov 2026',
    items: [
      'Landing page improved',
      'Added new privacy option in Gallery',
      'Following restriction: control who follows you',
      'Achievements added',
    ],
  },
  {
    version: 'v1.0.0',
    date: '19 Nov 2026',
    items: ['App released!'],
  },
];

interface RoadmapModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RoadmapModal: React.FC<RoadmapModalProps> = ({ isOpen, onClose }) => {
  const { shouldRender, isClosing } = useModalPresence(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!shouldRender) return null;

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
          isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="StartOrigin Roadmap"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-md max-h-[85vh] flex flex-col bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 ${
            isClosing ? 'animate-modal-pop-out' : 'animate-modal-pop'
          }`}
        >
          <div className="flex items-center justify-between gap-3 shrink-0">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[#0A0A0A]">
                Roadmap
              </h2>
              <p className="text-xs text-[#737373] mt-0.5">
                Release history from latest to oldest
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close roadmap"
              className="min-h-[38px] min-w-[38px] rounded-full hover:bg-[#F5F5F7] flex items-center justify-center text-[#0A0A0A] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4 overflow-y-auto pr-0.5">
            {RELEASES.map((release) => (
              <section
                key={release.version}
                className="p-4 rounded-2xl border border-black/[0.08] bg-[#FAFAFA] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#0A0A0A] tabular-nums">
                      {release.version}
                    </span>
                    {release.latest && (
                      <span className="text-[11px] font-medium text-[#525252]">
                        Latest
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#737373] tabular-nums">
                    {release.date}
                  </span>
                </div>

                <ul className="space-y-1.5 text-xs sm:text-sm text-[#404040]">
                  {release.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#0A0A0A] shrink-0"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
