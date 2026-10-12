import { useCallback, useEffect, useId, useMemo, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';

import {
  indexBundle,
  partitionByTier,
  resolve,
  TIER_LABEL,
  unique,
  unverifiedCitationCount,
  unverifiedCountSentence,
} from '../../data';

import { ClaimCard } from './ClaimCard';
import styles from './EvidenceDrawer.module.css';
import shared from './shared.module.css';

import type { Bundle, Claim, Tier } from '../../contract/types';

interface EvidenceDrawerProps {
  bundle: Bundle;
  claimIds: string[] | null;
  /** Broader current-part evidence, offered as a secondary reader-controlled view. */
  allClaimIds?: string[] | undefined;
  title?: string | undefined;
  onClose: () => void;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    for (
      let ancestor: HTMLElement | null = element;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      if (
        ancestor.hidden ||
        ancestor.hasAttribute('inert') ||
        ancestor.getAttribute('aria-hidden') === 'true'
      ) {
        return false;
      }
      if (
        ancestor.tagName === 'DETAILS' &&
        !(ancestor as HTMLDetailsElement).open &&
        !(ancestor.querySelector(':scope > summary')?.contains(element) ?? false)
      ) {
        return false;
      }
      if (ancestor === root) break;
    }
    return true;
  });
}

export function EvidenceDrawer({
  bundle,
  claimIds,
  allClaimIds,
  title,
  onClose,
}: EvidenceDrawerProps): JSX.Element | null {
  if (claimIds === null) return null;
  const focusedIds = unique(claimIds);
  const availableAllIds = unique(allClaimIds ?? []);
  const requestKey = JSON.stringify([focusedIds, availableAllIds, title]);
  return (
    <EvidenceSession
      key={requestKey}
      bundle={bundle}
      claimIds={focusedIds}
      allClaimIds={availableAllIds}
      title={title}
      onClose={onClose}
    />
  );
}

interface EvidenceSessionProps extends Omit<EvidenceDrawerProps, 'claimIds'> {
  claimIds: string[];
  allClaimIds: string[];
}

function EvidenceSession({
  bundle,
  claimIds: focusedIds,
  allClaimIds: availableAllIds,
  title,
  onClose,
}: EvidenceSessionProps): JSX.Element {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [showAll, setShowAll] = useState(false);
  const displayedIds = showAll && availableAllIds.length > 0 ? availableAllIds : focusedIds;
  const groups = useMemo(
    () => partitionByTier(resolve(displayedIds, indexBundle(bundle).claims)),
    [displayedIds, bundle],
  );
  const allClaims = useMemo(() => [...groups.cited, ...groups.probable], [groups]);
  const listed = useMemo(() => new Set(allClaims.map((claim) => claim.id)), [allClaims]);

  /** Scrolls the drawer to a listed statement and moves focus to it, so a reader hears where it is. */
  const jumpTo = useCallback((claimId: string) => {
    const dialog = dialogRef.current;
    const target = Array.from(dialog?.querySelectorAll<HTMLElement>('[data-claim-id]') ?? []).find(
      (element) => element.dataset['claimId'] === claimId,
    );
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  }, []);

  const closeDrawer = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // The rest of the page is inert while the dialog is open: no reading, no focus, no clicks.
    const inerted = Array.from(document.body.children).filter(
      (element) =>
        !element.contains(dialog) &&
        element !== backdropRef.current &&
        !element.hasAttribute('inert'),
    );
    for (const element of inerted) {
      element.setAttribute('inert', '');
    }
    (titleRef.current ?? dialog).focus();

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const items = focusableWithin(dialog);
      const first = items[0];
      const last = items[items.length - 1];
      if (first === undefined || last === undefined) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const onFocusIn = (event: FocusEvent): void => {
      if (event.target instanceof Node && !dialog.contains(event.target)) {
        (focusableWithin(dialog)[0] ?? dialog).focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      document.body.style.overflow = bodyOverflow;
      for (const element of inerted) {
        element.removeAttribute('inert');
      }
      previous?.focus();
    };
  }, [closeDrawer]);

  const total = groups.cited.length + groups.probable.length;

  return createPortal(
    <>
      <div
        ref={backdropRef}
        className={styles['backdrop']}
        aria-hidden="true"
        data-testid="evidence-backdrop"
        onClick={() => {
          closeDrawer();
        }}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles['dialog']}
      >
        <div className={styles['header']}>
          <div className={styles['heading']}>
            <p className={shared['kicker']}>Evidence for</p>
            <h2 id={titleId} ref={titleRef} tabIndex={-1} className={styles['title']}>
              {title ?? 'Selected evidence'}
            </h2>
          </div>
          <button
            type="button"
            className={styles['close']}
            onClick={() => {
              closeDrawer();
            }}
          >
            Close
          </button>
        </div>

        <div className={styles['body']}>
          {availableAllIds.length > 0 && availableAllIds.some((id) => !focusedIds.includes(id)) && (
            <button
              type="button"
              className={styles['allEvidence']}
              aria-pressed={showAll}
              onClick={() => {
                setShowAll((current) => !current);
              }}
            >
              {showAll
                ? 'Back to this finding'
                : `All evidence for this part · ${availableAllIds.length}`}
            </button>
          )}
          {total === 0 ? (
            <p className={styles['empty']}>No source establishes this yet.</p>
          ) : (
            <>
              {total >= 10 && <EvidenceContents claims={allClaims} onJump={jumpTo} />}
              {groups.cited.length > 0 && (
                <ClaimGroup
                  bundle={bundle}
                  tier="cited"
                  claims={groups.cited}
                  listed={listed}
                  onJump={jumpTo}
                />
              )}
              {groups.probable.length > 0 && (
                <ClaimGroup
                  bundle={bundle}
                  tier="probable"
                  claims={groups.probable}
                  listed={listed}
                  onJump={jumpTo}
                />
              )}
            </>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

function EvidenceContents({
  claims,
  onJump,
}: {
  claims: readonly Claim[];
  onJump: (claimId: string) => void;
}): JSX.Element {
  return (
    <details className={styles['contents']}>
      <summary className={styles['contentsSummary']}>Contents · {claims.length} statements</summary>
      <ol className={styles['contentsList']}>
        {claims.map((claim, index) => (
          <li key={claim.id}>
            <button
              type="button"
              className={styles['contentsButton']}
              onClick={() => {
                onJump(claim.id);
              }}
            >
              {index + 1}. {claim.statement}
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}

interface ClaimGroupProps {
  bundle: Bundle;
  tier: Tier;
  claims: readonly Claim[];
  listed: ReadonlySet<string>;
  onJump: (claimId: string) => void;
}

function ClaimGroup({ bundle, tier, claims, listed, onJump }: ClaimGroupProps): JSX.Element {
  const headingId = useId();
  const unverified = unverifiedCitationCount(claims, indexBundle(bundle).snapshots);
  return (
    <section className={styles['group']} aria-labelledby={headingId}>
      <div className={styles['groupHeader']}>
        <h3 id={headingId} className={styles['groupTitle']}>
          {TIER_LABEL[tier]}
        </h3>
        {unverified > 0 && <p className={shared['muted']}>{unverifiedCountSentence(unverified)}</p>}
      </div>
      {claims.map((claim) => (
        <ClaimCard key={claim.id} bundle={bundle} claim={claim} listed={listed} onJump={onJump} />
      ))}
    </section>
  );
}
