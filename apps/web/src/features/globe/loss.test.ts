import { describe, expect, it, vi } from 'vitest';

import { watchContextLoss } from './loss';

describe('watchContextLoss', () => {
  it('reports loss, prevents the default so the context can come back, then reports restore', () => {
    const canvas = document.createElement('canvas');
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const dispose = watchContextLoss(canvas, { onLost, onRestored });

    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(lost.defaultPrevented).toBe(true);

    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);

    dispose();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(onLost).toHaveBeenCalledTimes(1);
  });
});
