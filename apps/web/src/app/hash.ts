const STEP_KEY = 'step';

/** The URL hash that names a journey step, for example `#step=part-frame`. */
export function stepHash(stepId: string): string {
  return `#${STEP_KEY}=${encodeURIComponent(stepId)}`;
}

/** The step id in a hash, or null when the hash names no known step. */
export function readStepHash(hash: string, stepIds: readonly string[]): string | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const id = params.get(STEP_KEY);
  return id !== null && stepIds.includes(id) ? id : null;
}

/** `?record=1` turns on the clean recording view. */
export function isRecordMode(search: string): boolean {
  return new URLSearchParams(search).get('record') === '1';
}
