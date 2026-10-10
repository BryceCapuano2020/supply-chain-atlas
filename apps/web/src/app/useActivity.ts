import { useEffect, useState, type RefObject } from 'react';

/**
 * Whether work for an element should run: the element is on screen (or close to it) and the tab is
 * visible. Both are needed. A hidden tab or an element scrolled away stops frames and render loops.
 */
export function isLive(inView: boolean, tabVisible: boolean): boolean {
  return inView && tabVisible;
}

function tabIsVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

/** Follows `ref` with an IntersectionObserver and the page visibility. Starts live until told otherwise. */
export function useActivity(ref: RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(true);
  const [visible, setVisible] = useState(tabIsVisible);

  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const latest = entries[entries.length - 1];
        if (latest !== undefined) {
          setInView(latest.isIntersecting);
        }
      },
      { rootMargin: '120px 0px' },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);

  useEffect(() => {
    const onChange = () => {
      setVisible(tabIsVisible());
    };
    document.addEventListener('visibilitychange', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
    };
  }, []);

  return isLive(inView, visible);
}
