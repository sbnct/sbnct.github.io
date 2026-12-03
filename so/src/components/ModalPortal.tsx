import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: React.ReactNode;
}

export const useModalPresence = (isOpen: boolean, duration = 240) => {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      setIsClosing(false);
      return;
    }

    if (!shouldRender) return;
    setIsClosing(true);
    const timeout = window.setTimeout(() => {
      setShouldRender(false);
      setIsClosing(false);
    }, duration);
    return () => window.clearTimeout(timeout);
  }, [duration, isOpen, shouldRender]);

  return { shouldRender, isClosing };
};

export const useModalPresenceValue = <T,>(value: T | null, duration = 240) => {
  const [presentValue, setPresentValue] = useState(value);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (value !== null) {
      setPresentValue(value);
      setIsClosing(false);
      return;
    }

    if (presentValue === null) return;
    setIsClosing(true);
    const timeout = window.setTimeout(() => {
      setPresentValue(null);
      setIsClosing(false);
    }, duration);
    return () => window.clearTimeout(timeout);
  }, [duration, presentValue, value]);

  return { value: presentValue, shouldRender: presentValue !== null, isClosing };
};

export const useAnimatedModalClose = (onClose: () => void, duration = 240) => {
  const [isClosing, setIsClosing] = useState(false);
  const closeStarted = useRef(false);
  const close = useCallback(() => {
    if (closeStarted.current) return;
    closeStarted.current = true;
    setIsClosing(true);
    window.setTimeout(onClose, duration);
  }, [duration, onClose]);

  return { close, isClosing };
};

export const ModalPortal: React.FC<ModalPortalProps> = ({ children }) => {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
};
