import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import { stepClock } from './motion';

/**
 * The explode clock. It moves from where it is toward `target`, one frame at a time, and hands each
 * frame to `paint`, which writes the DOM directly. No React state changes during the travel, so the
 * component does not re-render 60 times a second (C9). Under reduced motion the clock jumps to the
 * target. The clock never runs backwards on the first frame (C10).
 *
 * Returns `repaint`, which paints the clock where it is now. A commit that mounts elements the frame
 * loop has not painted yet calls it.
 */
export function useExplodeClock(
  target: number,
  reduced: boolean,
  paint: (clock: number) => void,
): () => void {
  const clockRef = useRef(target);
  const paintRef = useRef(paint);

  // Whenever the painter or the motion setting changes, the current frame is painted again, so a
  // resize or a new mount never shows a stale position.
  useLayoutEffect(() => {
    paintRef.current = paint;
    if (reduced) {
      clockRef.current = target;
    }
    paint(clockRef.current);
  }, [paint, reduced, target]);

  const repaint = useCallback(() => {
    paintRef.current(clockRef.current);
  }, []);

  useEffect(() => {
    if (reduced || clockRef.current === target) {
      return;
    }
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const elapsed = last === null ? 0 : Math.max(0, now - last);
      last = now;
      const next = stepClock(clockRef.current, target, elapsed);
      clockRef.current = next;
      paintRef.current(next);
      if (next !== target) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [target, reduced]);

  return repaint;
}
