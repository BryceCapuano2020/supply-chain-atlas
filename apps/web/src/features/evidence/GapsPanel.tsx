import { useId, useMemo } from 'react';
import type { Bundle } from '../../contract/types';
import shared from './shared.module.css';
import styles from './GapsPanel.module.css';

interface GapsPanelProps {
  bundle: Bundle;
  nodeId?: string | null;
}

export function GapsPanel({ bundle, nodeId }: GapsPanelProps): JSX.Element {
  const headingId = useId();
  const scopeId = nodeId ?? null;
  const labels = useMemo(
    () => new Map(bundle.nodes.map((node) => [node.id, node.label])),
    [bundle],
  );
  const gaps =
    scopeId === null ? bundle.gaps : bundle.gaps.filter((gap) => gap.node_ids.includes(scopeId));

  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.title}>
        What we could not find out
      </h2>
      <p className={shared.kicker}>
        {gaps.length} open {gaps.length === 1 ? 'question' : 'questions'}
      </p>

      {gaps.length === 0 ? (
        <p className={styles.empty}>
          {scopeId === null
            ? 'No open questions recorded.'
            : 'No open questions recorded for this part.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {gaps.map((gap) => {
            const parts = gap.node_ids
              .map((id) => labels.get(id))
              .filter((label): label is string => label !== undefined);
            return (
              <li key={gap.id} className={styles.item}>
                <h3 className={styles.itemTitle}>{gap.title}</h3>
                <p className={styles.description}>{gap.description}</p>
                {scopeId === null && parts.length > 0 && (
                  <p className={shared.kicker}>Parts: {parts.join(', ')}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
