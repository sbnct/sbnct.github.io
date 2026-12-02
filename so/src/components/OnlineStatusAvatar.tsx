import React, { createContext, useContext } from 'react';

export const OnlineStatusContext = createContext<ReadonlySet<string>>(new Set<string>());

interface OnlineStatusAvatarProps {
  userId: string;
  children: React.ReactNode;
  className?: string;
  indicatorPosition?: 'bottom-right' | 'top-right';
  indicatorSize?: 'tiny' | 'small' | 'regular';
}

export const OnlineStatusAvatar: React.FC<OnlineStatusAvatarProps> = ({
  userId,
  children,
  className = '',
  indicatorPosition = 'bottom-right',
  indicatorSize = 'regular',
}) => {
  const onlineUserIds = useContext(OnlineStatusContext);
  const position =
    indicatorPosition === 'top-right'
      ? 'top-[5%] right-[5%]'
      : 'bottom-[5%] right-[5%]';
  const size =
    indicatorSize === 'tiny'
      ? 'h-1.5 w-1.5 border'
      : indicatorSize === 'small'
        ? 'h-2.5 w-2.5 border-2'
        : 'h-4 w-4 border-2';

  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      {children}
      {onlineUserIds.has(userId) && (
        <span
          aria-label="Online"
          title="Online"
          className={`online-status-indicator absolute ${position} z-10 ${size} rounded-full border-white bg-emerald-500 shadow-sm`}
        />
      )}
    </span>
  );
};
