/**
 * Runs `load`, and when it fails runs it again, up to `attempts` times in all. Each retry waits twice as
 * long as the one before, from `baseMs`. The last failure is the one thrown. `wait` is injected, so tests
 * do not wait in real time.
 */
export function retryLoad<T>(
  load: () => Promise<T>,
  attempts: number,
  baseMs: number,
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    }),
): Promise<T> {
  const attempt = (count: number): Promise<T> =>
    load().catch((error: unknown) => {
      if (count >= attempts) {
        throw error;
      }
      return wait(baseMs * 2 ** (count - 1)).then(() => attempt(count + 1));
    });
  return attempt(1);
}
