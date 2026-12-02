import React, { createContext, useContext } from 'react';

export const OnlineStatusContext = createContext<ReadonlySet<string>>(new Set<string>());

interface OnlineStatusAvatarProps {
  userId: string;
  children: React.ReactNode;
  className?: string;
  indicatorPosition?: 'bottom-right' | 'top-right';
  indicatorSize?: 'small' | 'regular';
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
      ? '-top-0.5 -right-0.5'
      : '-bottom-0.5 -right-0.5';
  const size = indicatorSize === 'small' ? 'h-2 w-2 border' : 'h-3 w-3 border-2';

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
