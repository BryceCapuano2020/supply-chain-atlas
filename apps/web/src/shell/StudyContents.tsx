import { useRef, type JSX, type KeyboardEvent } from 'react';

import { focusLandmark } from './sections';
import styles from './StudyContents.module.css';

const SECTIONS = [
  ['explore', 'Explore'],
  ['dossier', 'Part details'],
  ['disagreements', 'Build differences'],
  ['parts', 'Parts'],
  ['sources', 'Sources'],
  ['method', 'Research method and data'],
] as const;

/** Secondary navigation keeps its ordinary fragments usable without scripting. */
export function StudyContents(): JSX.Element {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || disclosure.current === null) return;
    event.preventDefault();
    disclosure.current.open = false;
    disclosure.current.querySelector('summary')?.focus();
  };
  return (
    <details ref={disclosure} className={styles['contents']} aria-label="Contents">
      <summary onKeyDown={closeOnEscape}>Contents</summary>
      <nav aria-label="Study sections">
        {SECTIONS.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            onKeyDown={closeOnEscape}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              if (disclosure.current !== null) disclosure.current.open = false;
              void focusLandmark(id);
            }}
          >
            {label}
          </a>
        ))}
      </nav>
    </details>
  );
}
