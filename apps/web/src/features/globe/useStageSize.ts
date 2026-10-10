import { useEffect, useRef, useState, type RefObject } from 'react';

import type { StageSize } from './projection';

/**
 * The measured size of the element, in whole px, following its resizes. Zero-sized measurements
 * are ignored. The ref mirrors the state for the frame loop, which reads it without re-rendering.
 */
export function useStageSize(ref: RefObject<HTMLElement | null>): {
  size: StageSize | null;
  sizeRef: RefObject<StageSize | null>;
} {
  const [size, setSize] = useState<StageSize | null>(null);
  const sizeRef = useRef<StageSize | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (element === null) {
      return;
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const next = { width: Math.round(width), height: Math.round(height) };
      if (next.width <= 0 || next.height <= 0) {
        return;
      }
      const current = sizeRef.current;
      if (current?.width === next.width && current.height === next.height) {
        return;
      }
      sizeRef.current = next;
      setSize(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);

  return { size, sizeRef };
}
