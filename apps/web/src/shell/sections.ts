/** How long a landmark may take to mount before the link gives up, in ms. */
export const LANDMARK_WAIT_MS = 8000;

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Scrolls a landmark to the top of the view and focuses its first heading, or the landmark itself. */
function reveal(target: HTMLElement): void {
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }
  const focusable = target.querySelector<HTMLElement>('h2') ?? target;
  if (!focusable.hasAttribute('tabindex')) {
    focusable.setAttribute('tabindex', '-1');
  }
  focusable.focus({ preventScroll: true });
}

/**
 * Moves the reader to a landmark of this page: scrolls it into view and focuses it. A landmark that is not on the
 * page yet (a lazy section, or the journey before the study has drawn) is waited for, up to `LANDMARK_WAIT_MS`, and
 * is revealed once it mounts. A fragment link cannot do this: the browser focuses its target only if the target
 * exists when the link is followed. Resolves true when the landmark was revealed.
 */
export function focusLandmark(id: string, timeoutMs = LANDMARK_WAIT_MS): Promise<boolean> {
  const ready = document.getElementById(id);
  if (ready !== null) {
    reveal(ready);
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const target = document.getElementById(id);
      if (target !== null) {
        finish();
        reveal(target);
        resolve(true);
      }
    });
    const timer = window.setTimeout(() => {
      finish();
      resolve(false);
    }, timeoutMs);
    function finish(): void {
      observer.disconnect();
      window.clearTimeout(timer);
    }
    observer.observe(document.body, { childList: true, subtree: true });
  });
}
