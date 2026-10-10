import styles from './Controls.module.css';

import type { JSX, ReactNode } from 'react';

interface EvidenceButtonProps {
  /** What the evidence is for, read out with the button: "Evidence for Frame". */
  label: string;
  disabled?: boolean;
  onClick: () => void;
  /** Overrides the visible text, which is "Evidence" by default. */
  children?: ReactNode;
}

/** The control that opens a set of statements in the evidence drawer. Its name always says what it opens. */
export function EvidenceButton({
  label,
  disabled = false,
  onClick,
  children = 'Evidence',
}: EvidenceButtonProps): JSX.Element {
  return (
    <button
      type="button"
      className={styles['evidence']}
      aria-label={`Evidence for ${label}`}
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
