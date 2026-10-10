import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isLive, useActivity } from './useActivity';

type Callback = (entries: { isIntersecting: boolean }[]) => void;

let observers: { callback: Callback; disconnect: ReturnType<typeof vi.fn> }[] = [];

class FakeObserver {
  disconnect = vi.fn();
  constructor(callback: Callback) {
    observers.push({ callback, disconnect: this.disconnect });
  }
  observe() {
    // The probe is driven by the callback, so there is nothing to start or stop here.
  }
  unobserve() {
    // See observe.
  }
}

function Probe({ onValue }: { onValue: (live: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useActivity(ref);
  onValue(live);
  return <div ref={ref}>stage</div>;
}

describe('isLive', () => {
  it('is live only when the element is on screen and the tab is visible', () => {
    expect(isLive(true, true)).toBe(true);
    expect(isLive(false, true)).toBe(false);
    expect(isLive(true, false)).toBe(false);
    expect(isLive(false, false)).toBe(false);
  });
});

describe('useActivity', () => {
  beforeEach(() => {
    observers = [];
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns off when the element leaves the screen and back on when it returns', () => {
    const values: boolean[] = [];
    render(<Probe onValue={(live) => values.push(live)} />);
    expect(values.at(-1)).toBe(true);

    act(() => {
      observers[0]?.callback([{ isIntersecting: false }]);
    });
    expect(values.at(-1)).toBe(false);

    act(() => {
      observers[0]?.callback([{ isIntersecting: true }]);
    });
    expect(values.at(-1)).toBe(true);
  });

  it('turns off while the tab is hidden and on again when it is shown', () => {
    const values: boolean[] = [];
    render(<Probe onValue={(live) => values.push(live)} />);

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(values.at(-1)).toBe(false);

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(values.at(-1)).toBe(true);
  });

  it('disconnects the observer on unmount', () => {
    const { unmount } = render(<Probe onValue={vi.fn()} />);
    unmount();
    expect(observers[0]?.disconnect).toHaveBeenCalled();
  });
});
