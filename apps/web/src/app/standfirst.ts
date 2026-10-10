import { completeSentences } from '../features/journey/statements';

/** The masthead has room for about three lines of the serif standfirst, a little over 60 characters each. */
export const STANDFIRST_MAX_CHARS = 200;

/**
 * The masthead standfirst: whole sentences from the product scope, while they fit in about three
 * lines. The full text is printed in the method section, so nothing is cut here.
 */
export function standfirstFor(scope: string, maxChars = STANDFIRST_MAX_CHARS): string | null {
  return completeSentences(scope, maxChars);
}
