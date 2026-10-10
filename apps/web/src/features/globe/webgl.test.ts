import { afterEach, describe, expect, it, vi } from 'vitest';

import { supportsWebGL } from './webgl';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('supportsWebGL', () => {
  it('is true when a WebGL 2 or WebGL 1 context can be created', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (kind: string) {
      return kind === 'webgl'
        ? ({ getExtension: () => ({ loseContext: vi.fn() }) } as unknown as RenderingContext)
        : null;
    });
    expect(supportsWebGL()).toBe(true);
  });

  it('is false when neither context can be created', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(supportsWebGL()).toBe(false);
  });

  it('is false when context creation throws', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(supportsWebGL()).toBe(false);
  });
});
