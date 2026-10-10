import styles from './Controls.module.css';

import type { JSX, ReactNode } from 'react';

interface EvidenceButtonProps {
  /**
   * The button's full accessible name, which says what the evidence is for: "View evidence: the frame's maker".
   * Callers pass a name for their own context, so no two controls on the page read the same.
   */
  name: string;
  disabled?: boolean;
  onClick: () => void;
  /** The visible text. It stays short; the name carries the context. */
  children?: ReactNode;
}

/** The control that opens a set of statements in the evidence drawer. Its visible text is short; its name says what it opens. */
export function EvidenceButton({
  name,
  disabled = false,
  onClick,
  children = 'View evidence',
}: EvidenceButtonProps): JSX.Element {
  return (
    <button
      type="button"
      className={styles['evidence']}
      aria-label={name}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Text that only a screen reader announces: the value's meaning, or a control's full name. */
export function SrOnly({ children }: { children: ReactNode }): JSX.Element {
  return <span className={styles['srOnly']}>{children}</span>;
}

/** A line of mono text in the section's label style. */
export function Kicker({ children }: { children: ReactNode }): JSX.Element {
  return <p className={styles['kicker']}>{children}</p>;
}
