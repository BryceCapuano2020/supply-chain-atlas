import { useId } from 'react';
import type { Bundle } from '../contract/types';
import { GapsPanel, ProcessStrip, TierBadge } from '../features/evidence';
import type { ChapterModel, ChapterRow } from './chapterModel';
import styles from './Chapter.module.css';

interface ChapterProps {
  bundle: Bundle;
  chapter: ChapterModel;
  onOpenEvidence: (claimIds: string[], title: string) => void;
}

function RowList({
  rows,
  empty,
  onOpenEvidence,
}: {
  rows: readonly ChapterRow[];
  empty: string;
  onOpenEvidence: ChapterProps['onOpenEvidence'];
}): JSX.Element {
  if (rows.length === 0) {
    return <p className={styles.empty}>{empty}</p>;
  }
  return (
    <ul className={styles.rows}>
      {rows.map((row) => (
        <li key={row.node.id} className={styles.row}>
          <div className={styles.rowBody}>
            <span className={styles.rowName}>{row.node.label}</span>
            <TierBadge tier={row.tier} />
          </div>
          <button
            type="button"
            className={styles.evidence}
            aria-label={`Open evidence for ${row.node.label}`}
            onClick={() => onOpenEvidence(row.claimIds, row.node.label)}
          >
            Evidence
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Chapter({ bundle, chapter, onOpenEvidence }: ChapterProps): JSX.Element {
  const headingId = useId();
  const { node, headline } = chapter;
  const hero = bundle.hero_node_ids.includes(node.id);

  return (
    <section className={styles.chapter} aria-labelledby={headingId}>
      <div className={styles.head}>
        <p className={styles.kicker}>{hero ? 'Hero part' : 'Component'}</p>
        <h2 id={headingId} className={styles.title}>
          {node.label}
        </h2>
        {headline !== undefined && (
          <p className={styles.headline}>
            <span>{headline.statement}</span>
            <TierBadge tier={headline.tier} />
          </p>
        )}
        <button
          type="button"
          className={styles.allEvidence}
          disabled={chapter.claimIds.length === 0}
          onClick={() => onOpenEvidence(chapter.claimIds, node.label)}
        >
          See all evidence for {node.label}
        </button>
      </div>

      <div className={styles.columns}>
        <section className={styles.column} aria-labelledby={`${headingId}-makers`}>
          <h3 id={`${headingId}-makers`} className={styles.kicker}>
            Who makes it
          </h3>
          <RowList
            rows={chapter.makers}
            empty="No maker is recorded upstream of this part."
            onOpenEvidence={onOpenEvidence}
          />
          {chapter.sites.length > 0 && (
            <div className={styles.sites}>
              <p className={styles.siteNote}>
                Sites this maker operates. No source says which one made this part.
              </p>
              <RowList rows={chapter.sites} empty="" onOpenEvidence={onOpenEvidence} />
            </div>
          )}
        </section>

        <section className={styles.column} aria-labelledby={`${headingId}-materials`}>
          <h3 id={`${headingId}-materials`} className={styles.kicker}>
            What it is made from
          </h3>
          <RowList
            rows={chapter.materials}
            empty="No material chain is recorded for this part."
            onOpenEvidence={onOpenEvidence}
          />
        </section>

        <div className={styles.column}>
          <GapsPanel bundle={bundle} nodeId={node.id} />
        </div>
      </div>

      <ProcessStrip bundle={bundle} nodeId={node.id} onOpenEvidence={onOpenEvidence} />
    </section>
  );
}
