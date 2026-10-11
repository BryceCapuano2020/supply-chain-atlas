import { formatDay } from '../data';

import { InternalLink } from './InternalLink';
import { catalogHref, itemDataHref } from './route';
import { focusLandmark } from './sections';
import styles from './SiteFrame.module.css';

import type { JSX, MouseEvent, ReactNode } from 'react';

export interface SkipLink {
  href: string;
  label: string;
}

/** The facts of the item on show, for the breadcrumb and the footer. */
export interface ItemChrome {
  id: string;
  /** "Field note 001", or null for a study without a catalog number. */
  fieldNote: string | null;
  title: string;
  researchedAt: string;
  revisedAt: string;
}

const DEFAULT_SKIPS: readonly SkipLink[] = [{ href: '#main', label: 'Skip to content' }];

interface SiteFrameProps {
  /** The base path of the deployed site, with a trailing slash. */
  base: string;
  /**
   * The first focus stops, in order. A catalog page skips to its content; an item page skips to its journey
   * controls and then to its parts table.
   */
  skips?: readonly SkipLink[] | undefined;
  /** The item on show. Its breadcrumb and footer facts appear; a catalog page passes nothing. */
  item?: ItemChrome | undefined;
  /** The recording view: no header and no footer. */
  bare?: boolean;
  /** False on a page with no method section, such as not-found. */
  method?: boolean;
  /** False while the page is still loading: the footer waits, so it is not pushed down when the content arrives. */
  footer?: boolean;
  children: ReactNode;
}

/**
 * A skip link or the method link moves focus to its landmark on this page, waiting for it to mount when it is lazy.
 * The method link keeps its plain anchor where the page has no method section.
 */
function landmarkClick(id: string, method: boolean) {
  return (event: MouseEvent<HTMLAnchorElement>): void => {
    if (id === 'method' && !method) {
      return;
    }
    event.preventDefault();
    void focusLandmark(id);
  };
}

/**
 * The chrome every page shares: the skip links, one top bar, the page, and one footer. The page itself
 * is the `main` element that its children render, so each page keeps one main landmark.
 */
export function SiteFrame({
  base,
  skips = DEFAULT_SKIPS,
  item,
  bare = false,
  method = true,
  footer = true,
  children,
}: SiteFrameProps): JSX.Element {
  const home = catalogHref(base);
  return (
    <>
      {!bare &&
        skips.map((skip) => (
          <a
            key={skip.href}
            className={styles['skip']}
            href={skip.href}
            onClick={landmarkClick(skip.href.slice(1), method)}
          >
            {skip.label}
          </a>
        ))}
      {!bare && (
        <header className={styles['header']}>
          <InternalLink className={styles['wordmark']} href={home}>
            Supply Chain Atlas
          </InternalLink>
          {item !== undefined && (
            <nav className={styles['crumbs']} aria-label="Breadcrumb">
              <ol>
                <li>
                  <InternalLink href={home}>Atlas</InternalLink>
                </li>
                <li aria-current="page">
                  {item.fieldNote === null ? item.title : `${item.fieldNote} · ${item.title}`}
                </li>
              </ol>
            </nav>
          )}
          {method && (
            <a
              className={styles['method']}
              href="#method"
              onClick={landmarkClick('method', method)}
            >
              Method
            </a>
          )}
        </header>
      )}

      {children}

      {!bare && footer && (
        <footer className={styles['footer']}>
          <div className={styles['footerInner']}>
            <div className={styles['footerLead']}>
              <InternalLink className={styles['wordmark']} href={home}>
                Supply Chain Atlas
              </InternalLink>
              <p className={styles['colophon']}>
                Set in Newsreader, DM Sans and DM Mono. The site sets no cookies and loads nothing
                from third parties.
              </p>
            </div>
            {item !== undefined && (
              <dl className={styles['dates']}>
                <div>
                  <dt>Researched</dt>
                  <dd>
                    <time dateTime={item.researchedAt}>{formatDay(item.researchedAt)}</time>
                  </dd>
                </div>
                <div>
                  <dt>Revised</dt>
                  <dd>
                    <time dateTime={item.revisedAt}>{formatDay(item.revisedAt)}</time>
                  </dd>
                </div>
              </dl>
            )}
            <nav className={styles['footerLinks']} aria-label="Footer">
              {item === undefined ? (
                // On the catalog the reader is already home, so the link points at the method instead.
                method && (
                  <a href="#method" onClick={landmarkClick('method', method)}>
                    Method
                  </a>
                )
              ) : (
                <InternalLink href={home}>All studies</InternalLink>
              )}
              {item !== undefined && <a href={itemDataHref(base, item.id)}>Data (JSON)</a>}
            </nav>
          </div>
        </footer>
      )}
    </>
  );
}
