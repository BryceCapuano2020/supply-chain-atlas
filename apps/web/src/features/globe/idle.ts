/**
 * Runs `callback` once the browser is idle, or after `timeoutMs` at the latest. Returns a cancel
 * function. Browsers without requestIdleCallback run it after the same delay on a timer.
 */
export function whenIdle(callback: () => void, timeoutMs: number): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout: timeoutMs });
    return () => {
      window.cancelIdleCallback(id);
    };
  }
  const id = window.setTimeout(callback, timeoutMs);
  return () => {
    window.clearTimeout(id);
  };
}
