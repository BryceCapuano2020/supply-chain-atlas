// Types for check-dist.js, the deploy smoke check, so the Node-side tests in src can import it.
export interface CheckDistOptions {
  readText(path: string): string | null;
  exists(path: string): boolean;
  catalog: unknown;
  base: string;
  origin: string;
  shareImages?: boolean;
}
/** The problems found; an empty list is a pass. */
export function checkDist(options: CheckDistOptions): string[];
/** The command line: returns the exit code (0 pass, 1 problems, 2 arguments). */
export function main(
  argv?: readonly string[],
  write?: (line: string) => void,
  fail?: (line: string) => void,
): number;
