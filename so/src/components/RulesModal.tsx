import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getProfileShareUrl } from '../lib/utils';
import { ModalPortal, useModalPresence } from './ModalPortal';
import { SlidingTabs } from './SlidingTabs';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  requireAcknowledge?: boolean;
  onAcknowledge?: () => void;
}

const RULES = [
  'Respect other users. Harassment, hate speech, threats, and discrimination are prohibited.',
  'Do not upload pornographic, sexually explicit, or otherwise inappropriate content.',
  'Respect privacy. Do not publish personal information or private photographs of others without permission.',
  'Only upload photographs and content that you own or have permission to share.',
  'Do not spam, manipulate likes or followers, impersonate others, or abuse the platform.',
];

const PHOTO_GUIDELINES = [
  {
    title: 'Maximum File Size',
    description: 'Individual files must not exceed 10 MB.',
  },
  {
    title: 'Minimum Quality',
    description:
      'Photos must be clear and sharp. Low-resolution images (360p or lower), heavily pixelated files, or severely blurry shots are not allowed.',
  },
  {
    title: 'No Pornographic Content',
    description:
      'Nudity, sexually explicit material, and adult content are strictly prohibited.',
  },
  {
    title: 'No AI-Generated Images',
    description:
      'Only real photographs are permitted. Images created or heavily altered using AI generation tools are not allowed.',
  },
  {
    title: 'Watermarks',
    description:
      'Watermarks from third-party websites are prohibited. Only personal watermarks or StartOrigin watermarks are permitted.',
  },
  {
    title: 'No Drawings or Internet Pictures',
    description:
      'Only upload original photographs that you took yourself. Drawings, illustrations, and pictures sourced from the internet are not allowed, even if they are publicly available.',
  },
  {
    title: 'Graphic and Sensitive Content',
    description:
      'Photos depicting blood, gore, dangerous activities, or other disturbing material may receive a graphic content warning, be deleted, or result in a ban depending on the severity.',
  },
  {
    title: 'Political Content',
    description:
      'Political propaganda, campaign materials, and partisan memes are not allowed. Documentary or news-style photography of public events is permitted only if it remains neutral and respectful.',
  },
  {
    title: 'Safety and Legality',
    description:
      'Content depicting extreme violence, hate speech, harassment, or illegal acts is strictly forbidden.',
  },
  {
    title: 'Enforcement',
    description:
      'Violating any of these rules may result in a graphic content warning, photo deletion, a temporary suspension, or a permanent upload ban, depending on the severity of the violation.',
  },
];

export const RulesModal: React.FC<RulesModalProps> = ({
  isOpen,
  onClose,
  requireAcknowledge = false,
  onAcknowledge,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'photo'>('general');
  const [guidelinesAuthorId, setGuidelinesAuthorId] = useState<string | null>(null);
  const { shouldRender, isClosing } = useModalPresence(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('general');

    let active = true;
    supabase
      .from('profiles')
      .select('id')
      .ilike('username', 'w1nterxd')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('Failed to load photo guidelines author profile:', error);
          return;
        }
        setGuidelinesAuthorId(data?.id || null);
      })
      .catch((error: unknown) => {
        if (active) {
          console.error('Failed to load photo guidelines author profile:', error);
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!shouldRender) return null;

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 ${
          isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="StartOrigin rules"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 ${
            isClosing ? 'animate-modal-pop-out' : 'animate-modal-pop'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight text-[#0A0A0A]">
              StartOrigin Rules
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close rules"
              className="min-h-[38px] min-w-[38px] -mt-1 -mr-1 rounded-full hover:bg-[#F5F5F7] flex items-center justify-center text-[#0A0A0A] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <SlidingTabs
            value={activeTab}
            onChange={setActiveTab}
            fullWidth
            buttonClassName="min-h-[40px] text-xs"
            items={[
              { id: 'general', label: 'General Rules' },
              { id: 'photo', label: 'Photo Guidelines' },
            ]}
          />

          {activeTab === 'general' ? (
            <>
              <ol className="space-y-3 text-xs sm:text-sm text-[#404040] leading-relaxed list-decimal pl-5">
                {RULES.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ol>

              <div className="p-4 rounded-2xl bg-[#FAFAFA] border border-black/[0.08] space-y-2 text-xs sm:text-sm text-[#0A0A0A] leading-relaxed">
                <p className="font-semibold">
                  Ignorance of these rules does not exempt users from responsibility for violating them.
                </p>
                <p className="text-[#525252]">
                  StartOrigin reserves the right to remove content and suspend or permanently ban accounts that violate these rules.
                </p>
              </div>
            </>
          ) : (
            <section className="space-y-4">
              <div>
                <h3 className="text-base font-semibold tracking-tight text-[#0A0A0A]">
                  StartOrigin Photo Upload Guidelines
                </h3>
                <p className="mt-1 text-xs text-[#737373]">
                  By{' '}
                  {guidelinesAuthorId ? (
                    <a
                      href={getProfileShareUrl(guidelinesAuthorId)}
                      className="font-medium text-[#0A0A0A] underline underline-offset-2"
                    >
                      @w1nterxd
                    </a>
                  ) : (
                    <span>@w1nterxd</span>
                  )}
                </p>
              </div>

              <ul className="space-y-3 text-xs sm:text-sm text-[#404040] leading-relaxed list-disc pl-5">
                {PHOTO_GUIDELINES.map((guideline) => (
                  <li key={guideline.title}>
                    <strong className="font-semibold text-[#0A0A0A]">
                      {guideline.title}:
                    </strong>{' '}
                    {guideline.description}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            {requireAcknowledge ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium text-[#525252] hover:bg-[#F5F5F7] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onAcknowledge?.()}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0A0A0A] text-white text-xs font-medium hover:bg-black/85 transition-colors"
                >
                  I Agree &amp; Upload
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0A0A0A] text-white text-xs font-medium hover:bg-black/85 transition-colors"
              >
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
