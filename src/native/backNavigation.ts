import { useEffect, useRef } from 'react';

type BackHandler = () => boolean;

const overlayHandlers: BackHandler[] = [];
let rootNavigationHandler: BackHandler | null = null;

function dispatchAndroidBack(): boolean {
  // 1. Close top-most registered overlay (dialog, drawer, sheet, lightbox)
  for (let i = overlayHandlers.length - 1; i >= 0; i--) {
    try {
      if (overlayHandlers[i]()) {
        return true;
      }
    } catch {
      // Ignore handler errors and continue walking stack
    }
  }

  // 2. Fallback: close any open MUI Select menu / Popover / unregistered Dialog via Escape
  if (typeof document !== 'undefined') {
    const openModals = document.querySelectorAll('.MuiModal-root:not(.MuiModal-hidden)');
    if (openModals.length > 0) {
      const topModal = openModals[openModals.length - 1];
      const evt = new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        keyCode: 27,
        which: 27,
        bubbles: true,
        cancelable: true,
      });
      topModal.dispatchEvent(evt);
      document.dispatchEvent(evt);
      return true;
    }
  }

  // 3. Walk SPA route history stack / double-back-to-exit at root Overview
  if (rootNavigationHandler) {
    try {
      return Boolean(rootNavigationHandler());
    } catch {
      return false;
    }
  }

  return false;
}

if (typeof window !== 'undefined') {
  (window as unknown as { __maiterialHandleBack?: () => boolean }).__maiterialHandleBack =
    dispatchAndroidBack;
}

export function setRootBackHandler(handler: BackHandler | null): () => void {
  rootNavigationHandler = handler;
  return () => {
    if (rootNavigationHandler === handler) {
      rootNavigationHandler = null;
    }
  };
}

/**
 * Registers an overlay close callback on the LIFO Android Back stack while `active` is true.
 */
export function useBackHandler(active: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const handler: BackHandler = () => {
      onBackRef.current();
      return true;
    };
    overlayHandlers.push(handler);
    return () => {
      const idx = overlayHandlers.lastIndexOf(handler);
      if (idx >= 0) overlayHandlers.splice(idx, 1);
    };
  }, [active]);
}
