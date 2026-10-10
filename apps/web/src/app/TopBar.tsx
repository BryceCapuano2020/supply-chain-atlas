import type { MouseEvent } from 'react';
import { formatDay } from './facts';
import styles from './Page.module.css';

interface TopBarProps {
  researchedAt: string;
  onMethod: () => void;
}

export function TopBar({ researchedAt, onMethod }: TopBarProps): JSX.Element {
  const openMethod = (event: MouseEvent<HTMLAnchorElement>): void => {
    event.preventDefault();
    onMethod();
  };
  return (
    <header className={styles.topbar}>
      <span className={styles.wordmark}>Supply Chain Atlas</span>
      <p className={styles.field}>
        <span className={styles.kicker}>Field note</span>
        <time dateTime={researchedAt}>{formatDay(researchedAt)}</time>
      </p>
      <a className={styles.topLink} href="#method" onClick={openMethod}>
        How this was researched
      </a>
    </header>
  );
}
