import { describe, expect, it } from 'vitest';

import { nextRovingId } from './roving';

const IDS = ['frame', 'fork', 'wheelset'];

describe('nextRovingId', () => {
  it('moves forward and back with the arrow keys', () => {
    expect(nextRovingId(IDS, 'frame', 'ArrowRight')).toBe('fork');
    expect(nextRovingId(IDS, 'fork', 'ArrowDown')).toBe('wheelset');
    expect(nextRovingId(IDS, 'wheelset', 'ArrowLeft')).toBe('fork');
    expect(nextRovingId(IDS, 'fork', 'ArrowUp')).toBe('frame');
  });

  it('stops at the ends instead of wrapping', () => {
    expect(nextRovingId(IDS, 'wheelset', 'ArrowRight')).toBe('wheelset');
    expect(nextRovingId(IDS, 'frame', 'ArrowLeft')).toBe('frame');
  });

  it('jumps to the first and last part with Home and End', () => {
    expect(nextRovingId(IDS, 'fork', 'Home')).toBe('frame');
    expect(nextRovingId(IDS, 'fork', 'End')).toBe('wheelset');
  });

  it('starts from the first part when nothing is current', () => {
    expect(nextRovingId(IDS, null, 'ArrowRight')).toBe('frame');
  });

  it('ignores other keys and empty groups', () => {
    expect(nextRovingId(IDS, 'frame', 'a')).toBeNull();
    expect(nextRovingId([], null, 'ArrowRight')).toBeNull();
  });
});
