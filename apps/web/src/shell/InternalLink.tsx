import { navigateTo } from './navigation';

import type { AnchorHTMLAttributes, JSX, MouseEvent } from 'react';

interface InternalLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  /** A path on this site, with the base path. The link works without script; with it, the page changes in place. */
  href: string;
}

/** True for a click that should open a new page in the browser, not the site's own navigation. */
function isModified(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    (event.currentTarget.target !== '' && event.currentTarget.target !== '_self')
  );
}

/**
 * A link to a page on the site. A plain click moves to the page without a reload, and the browser's
 * own handling of the address stays in place for everything else.
 */
export function InternalLink({ href, onClick, children, ...rest }: InternalLinkProps): JSX.Element {
  return (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || isModified(event)) {
          return;
        }
        event.preventDefault();
        navigateTo(href);
      }}
    >
      {children}
    </a>
  );
}
