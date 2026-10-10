import { BundleLoadError } from '../contract/load';

export interface LoadMessage {
  title: string;
  detail: string;
}

/**
 * The public text for a failed load. The technical detail goes to the console, never to the page.
 * `subject` names what did not load, for example "the catalog" or "the study".
 */
export function describeLoadError(error: unknown, subject: string): LoadMessage {
  if (error instanceof BundleLoadError) {
    const copy: Record<BundleLoadError['kind'], LoadMessage> = {
      network: {
        title: `${capitalise(subject)} could not be reached.`,
        detail: 'Check the connection, then reload the page.',
      },
      not_found: {
        title: `${capitalise(subject)} was not found.`,
        detail: 'The address may be wrong, or the data has moved.',
      },
      invalid: {
        title: `${capitalise(subject)} did not pass validation.`,
        detail: 'The data needs a fix before it can be shown.',
      },
      server: {
        title: `${capitalise(subject)} is temporarily unavailable.`,
        detail: 'Try again in a few minutes.',
      },
    };
    return copy[error.kind];
  }
  return {
    title: `Something went wrong while loading ${subject}.`,
    detail: 'Reload the page to try again.',
  };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
