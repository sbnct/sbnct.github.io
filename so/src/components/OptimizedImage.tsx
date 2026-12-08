import React, { useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { getPhotoImageSources } from '../lib/photoImageDelivery';

interface OptimizedImageProps {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  quality?: number;
  className?: string;
  containerClassName?: string;
  onClick?: () => void;
}

export const OptimizedImage: React.FC<OptimizedImageProps> = ({
  src,
  alt,
  width = 480,
  height,
  quality = 70,
  className = 'w-full h-full object-cover',
  containerClassName = '',
  onClick,
}) => {
  const sources = useMemo(
    () => getPhotoImageSources(src, { width, height, quality }),
    [height, quality, src, width]
  );
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setUsingFallback(false);
  }, [sources.fallback, sources.primary]);

  if (failed || !src) {
    return (
      <div
        onClick={onClick}
        className={`flex flex-col items-center justify-center bg-[#F5F5F7] text-[#737373] select-none ${containerClassName}`}
      >
        <ImageIcon className="w-6 h-6 mb-2 opacity-50" strokeWidth={1.5} />
        <span className="text-xs font-medium px-3 text-center truncate max-w-full">
          {alt || 'Photo unavailable'}
        </span>
      </div>
    );
  }

  const imageSrc = usingFallback ? sources.fallback : sources.primary;

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden bg-[#F5F5F7] ${containerClassName}`}
      aria-busy={!loaded}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-0 bg-[#EAEAEF] transition-opacity duration-150 ${
          loaded ? 'opacity-0' : 'animate-pulse opacity-100'
        }`}
      />
      <img
        src={imageSrc}
        alt={alt}
        width={width}
        height={height}
        referrerPolicy="no-referrer"
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!usingFallback && sources.fallback !== sources.primary) {
            setUsingFallback(true);
            setLoaded(false);
            return;
          }
          setFailed(true);
        }}
        className={`${className} transition-opacity duration-150 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
