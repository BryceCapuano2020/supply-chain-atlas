import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { useJourney } from './useJourney';

const steps = buildJourney(testBikeBundle);

describe('useJourney', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('holds the current finding through idle time and advances on a click action', () => {
    const { result } = renderHook(() => useJourney(steps));
    expect(result.current.state).toEqual({ index: 0 });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.step).toBe(steps[0]);
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      result.current.dispatch({ type: 'next' });
    });
    expect(result.current.state).toEqual({ index: 1 });
    expect(result.current.step).toBe(steps[1]);
  });

  it('supports deliberate part or question selection without starting any timer', () => {
    const { result } = renderHook(() => useJourney(steps));
    act(() => {
      result.current.dispatch({ type: 'goto', index: 3 });
    });
    expect(result.current.step).toBe(steps[3]);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.step).toBe(steps[3]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
