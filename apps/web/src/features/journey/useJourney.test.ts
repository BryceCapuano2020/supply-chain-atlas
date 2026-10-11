import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { useJourney } from './useJourney';

const steps = buildJourney(testBikeBundle);
const last = steps.length - 1;

type Change = (event: MediaQueryListEvent) => void;

/** A controllable prefers-reduced-motion query. `emit` simulates the user changing the setting. */
function stubReducedMotion(initial: boolean) {
  const listeners = new Set<Change>();
  const query = {
    matches: initial,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn((_type: string, listener: Change) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: Change) => {
      listeners.delete(listener);
    }),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return {
    query,
    emit(matches: boolean) {
      query.matches = matches;
      for (const listener of listeners) {
        listener({ matches } as MediaQueryListEvent);
      }
    },
  };
}

function indexOf(result: { current: { state: { index: number } } }): number {
  return result.current.state.index;
}

/**
 * Advances fake time in chunks, each inside its own act(), so every timer that fires can
 * re-render and schedule the next one. Use `chunk` = the whole span for idle checks.
 */
function advance(ms: number, chunk = 10): void {
  let left = ms;
  while (left > 0) {
    const step = Math.min(chunk, left);
    act(() => {
      vi.advanceTimersByTime(step);
    });
    left -= step;
  }
}

describe('useJourney', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for the reader, then advances every 6 seconds', () => {
    const { result } = renderHook(() => useJourney(steps));

    expect(result.current.state).toEqual({ index: 0, playing: false });
    expect(result.current.step).toBe(steps[0]);
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      result.current.dispatch({ type: 'play' });
    });

    advance(5999);
    expect(indexOf(result)).toBe(0);

    advance(1);
    expect(indexOf(result)).toBe(1);
    expect(result.current.step).toBe(steps[1]);
  });

  it('honours a custom interval', () => {
    const { result } = renderHook(() => useJourney(steps, { intervalMs: 1000 }));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });

    advance(2000);
    expect(indexOf(result)).toBe(2);
  });

  it('stops at the last step', () => {
    const { result } = renderHook(() => useJourney(steps, { intervalMs: 100 }));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });

    advance(100 * last, 100);
    expect(indexOf(result)).toBe(last);
    expect(result.current.state.playing).toBe(true);

    advance(100);
    expect(result.current.state).toEqual({ index: last, playing: false });

    advance(10_000, 10_000);
    expect(result.current.state).toEqual({ index: last, playing: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('restarts the countdown after a manual step', () => {
    const { result } = renderHook(() => useJourney(steps));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });

    advance(4000);
    act(() => {
      result.current.dispatch({ type: 'next' });
    });
    expect(indexOf(result)).toBe(1);

    advance(5999);
    expect(indexOf(result)).toBe(1);

    advance(1);
    expect(indexOf(result)).toBe(2);
  });

  it('pause cancels the pending advance', () => {
    const { result } = renderHook(() => useJourney(steps));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });

    advance(2000);
    act(() => {
      result.current.dispatch({ type: 'pause' });
    });
    expect(vi.getTimerCount()).toBe(0);

    advance(60_000, 60_000);
    expect(result.current.state).toEqual({ index: 0, playing: false });
  });

  it('clears its timer on unmount', () => {
    const { result, unmount } = renderHook(() => useJourney(steps));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses when the stage leaves view and waits for Play when it returns', () => {
    const { result, rerender } = renderHook(({ active }) => useJourney(steps, { active }), {
      initialProps: { active: true },
    });
    act(() => {
      result.current.dispatch({ type: 'play' });
    });
    advance(2000);
    rerender({ active: false });
    expect(result.current.state.playing).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    advance(60_000, 60_000);
    expect(indexOf(result)).toBe(0);
    rerender({ active: true });
    expect(result.current.state.playing).toBe(false);
  });

  it('exposes the step for the current index', () => {
    const { result } = renderHook(() => useJourney(steps, { intervalMs: 50 }));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });

    advance(150);
    expect(result.current.step).toBe(steps[3]);
  });

  it('throws when there are no steps', () => {
    // React and jsdom both report the throw. Silence exactly that message, and assert it was raised.
    const message = 'useJourney needs at least one step';
    const logged: unknown[][] = [];
    const reported: string[] = [];
    const original = console.error.bind(console);
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      if (args.some((arg) => String(arg).includes(message))) {
        logged.push(args);
        return;
      }
      original(...args);
    });
    const onError = (event: ErrorEvent): void => {
      if (event.error instanceof Error && event.error.message === message) {
        reported.push(event.error.message);
        event.preventDefault();
      }
    };
    window.addEventListener('error', onError);
    try {
      expect(() => renderHook(() => useJourney([]))).toThrow(RangeError);
      expect(logged.length, 'console.error calls for the intentional error').toBeGreaterThan(0);
      expect(reported.length, 'window errors for the intentional error').toBeGreaterThan(0);
    } finally {
      window.removeEventListener('error', onError);
      spy.mockRestore();
    }
  });
});

describe('useJourney with reduced motion', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not autoplay under reduced motion, but play still starts playback', () => {
    stubReducedMotion(true);
    const { result } = renderHook(() => useJourney(steps));

    expect(result.current.state).toEqual({ index: 0, playing: false });
    advance(60_000, 60_000);
    expect(indexOf(result)).toBe(0);

    act(() => {
      result.current.dispatch({ type: 'play' });
    });
    advance(6000);
    expect(indexOf(result)).toBe(1);
  });

  it('pauses when reduced motion is switched on during playback', () => {
    const media = stubReducedMotion(false);
    const { result } = renderHook(() => useJourney(steps));
    act(() => {
      result.current.dispatch({ type: 'play' });
    });
    expect(result.current.state.playing).toBe(true);

    act(() => {
      media.emit(false);
    });
    expect(result.current.state.playing).toBe(true);

    act(() => {
      media.emit(true);
    });
    expect(result.current.state.playing).toBe(false);

    advance(60_000, 60_000);
    expect(indexOf(result)).toBe(0);
  });

  it('stops listening to the query when unmounted', () => {
    const media = stubReducedMotion(false);
    const { unmount } = renderHook(() => useJourney(steps));

    unmount();
    expect(media.query.removeEventListener).toHaveBeenCalledTimes(1);
  });
});

describe('useJourney without matchMedia', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('still waits for the reader when matchMedia is missing', () => {
    const { result } = renderHook(() => useJourney(steps));

    expect(result.current.state.playing).toBe(false);
    act(() => {
      result.current.dispatch({ type: 'play' });
    });
    advance(6000);
    expect(indexOf(result)).toBe(1);
  });
});
