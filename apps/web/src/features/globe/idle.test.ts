import { afterEach, describe, expect, it, vi } from 'vitest';

import { whenIdle } from './idle';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('whenIdle', () => {
  it('uses requestIdleCallback with the timeout when the browser has it, and cancels it on request', () => {
    const request = vi.fn(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', request);
    vi.stubGlobal('cancelIdleCallback', cancel);
    const callback = vi.fn();

    const stop = whenIdle(callback, 1200);
    expect(request).toHaveBeenCalledWith(callback, { timeout: 1200 });
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('falls back to a timer when requestIdleCallback is missing, and cancels the timer on request', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const callback = vi.fn();

    const stop = whenIdle(callback, 300);
    vi.advanceTimersByTime(299);
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);

    const late = vi.fn();
    const cancelled = whenIdle(late, 300);
    cancelled();
    vi.advanceTimersByTime(1000);
    expect(late).not.toHaveBeenCalled();
    stop();
  });
});
