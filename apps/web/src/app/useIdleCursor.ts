import { useEffect } from 'react';

const IDLE_ATTRIBUTE = 'data-cursor';

/**
 * Hides the cursor after `idleMs` without movement, for the recording view. The rule that hides
 * it lives in global.css, keyed on the attribute set here, and the cursor returns on any movement.
 */
export function useIdleCursor(enabled: boolean, idleMs = 2000): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const root = document.documentElement;
    let timer = 0;
    const wake = () => {
      root.removeAttribute(IDLE_ATTRIBUTE);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        root.setAttribute(IDLE_ATTRIBUTE, 'idle');
      }, idleMs);
    };
    wake();
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;
    for (const name of events) {
      window.addEventListener(name, wake, { passive: true });
    }
    return () => {
      window.clearTimeout(timer);
      for (const name of events) {
        window.removeEventListener(name, wake);
      }
      root.removeAttribute(IDLE_ATTRIBUTE);
    };
  }, [enabled, idleMs]);
}
