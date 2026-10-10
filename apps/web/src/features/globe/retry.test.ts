import { describe, expect, it, vi } from 'vitest';

import { retryLoad } from './retry';

describe('retryLoad', () => {
  it('returns the first success without waiting', async () => {
    const load = vi.fn(() => Promise.resolve('chunk'));
    const wait = vi.fn(() => Promise.resolve());
    await expect(retryLoad(load, 2, 400, wait)).resolves.toBe('chunk');
    expect(load).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it('retries once after a failure, after the base wait, and returns the retry', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce('chunk');
    const wait = vi.fn(() => Promise.resolve());
    await expect(retryLoad(load, 2, 400, wait)).resolves.toBe('chunk');
    expect(load).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledWith(400);
  });

  it('doubles the wait between attempts, and throws the last failure when all fail', async () => {
    const last = new Error('still down');
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('first'))
      .mockRejectedValueOnce(new Error('second'))
      .mockRejectedValueOnce(last);
    const wait = vi.fn<(ms: number) => Promise<void>>(() => Promise.resolve());
    await expect(retryLoad(load, 3, 250, wait)).rejects.toBe(last);
    expect(load).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls.map((call) => call[0])).toEqual([250, 500]);
  });
});
