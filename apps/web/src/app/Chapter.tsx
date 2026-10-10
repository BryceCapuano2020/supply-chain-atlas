import { useId, type JSX } from 'react';

import { formatKm, placeName } from '../data';
import {
  ConflictsPanel,
  ContextBadge,
  GapsPanel,
  ProcessStrip,
  SiteBadge,
  TierBadge,
} from '../features/evidence';
import { candidateSentence } from '../features/journey';

import styles from './Chapter.module.css';

import type { ChapterModel, ChapterRow, OverviewRow } from './chapterModel';
import type { Bundle } from '../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** The line under a row's name: where it is, and how far that is in a straight line from the shop. */
function whereLine(row: ChapterRow): string | null {
  if (row.place === undefined) {
    return row.country ?? null;
  }
  const name = placeName(row.place.label);
  if (row.km === null || row.km === undefined || row.km === 0) {
    return name;
  }
  return `${name} · ${formatKm(row.km)} from the shop, straight line`;
}

/** One row's content, without the list item, so a maker's group can hold it inside its own item. */
function RowContent({
  row,
  site = false,
  onOpenEvidence,
}: {
  row: ChapterRow;
  site?: boolean;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const where = whereLine(row);
  return (
    <div className={site ? styles['siteRow'] : styles['row']}>
      <div className={styles['rowBody']}>
        <span className={styles['rowName']}>
          {row.node.label}
          {row.country !== undefined && <span className={styles['country']}>{row.country}</span>}
        </span>
        {where !== null && <span className={styles['where']}>{where}</span>}
        {site ? (
          <SiteBadge />
        ) : row.context === true ? (
          <ContextBadge />
        ) : (
          <TierBadge tier={row.tier} />
        )}
      </div>
      <button
        type="button"
        className={styles['evidence']}
        aria-label={`Open evidence for ${row.node.label}`}
        onClick={() => {
          onOpenEvidence(row.claimIds, row.node.label);
        }}
      >
        Evidence
      </button>
    </div>
  );
}

function Row(props: {
  row: ChapterRow;
  site?: boolean;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  return (
    <li>
      <RowContent {...props} />
    </li>
  );
}

function RowList({
  rows,
  empty,
  onOpenEvidence,
}: {
  rows: readonly ChapterRow[];
  empty: string;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  if (rows.length === 0) {
    return <p className={styles['empty']}>{empty}</p>;
  }
  return (
    <ul className={styles['rows']}>
      {rows.map((row) => (
        <Row key={row.node.id} row={row} onOpenEvidence={onOpenEvidence} />
      ))}
    </ul>
  );
}

interface ChapterProps {
  bundle: Bundle;
  chapter: ChapterModel;
  onOpenEvidence: OpenEvidence;
}

/**
 * The chapter for one part: its headline, the named makers with the candidate sites each one
 * operates, the materials, the open questions for this part, the places where the listings
 * disagree, and how it is made.
 */
export function Chapter({ bundle, chapter, onOpenEvidence }: ChapterProps): JSX.Element {
  const headingId = useId();
  const { node, headline } = chapter;
  const hero = bundle.hero_node_ids.includes(node.id);
  const labels = new Map(bundle.nodes.map((candidate) => [candidate.id, candidate.label]));

  return (
    <section className={styles['chapter']} aria-labelledby={headingId}>
      <div className={styles['head']}>
        <p className={styles['kicker']}>{hero ? 'Hero part' : 'Part'}</p>
        <h2 id={headingId} className={styles['title']}>
          {node.label}
        </h2>
        {headline !== undefined && (
          <p className={styles['headline']}>
            <span>{headline.statement}</span>
            <TierBadge tier={headline.tier} />
          </p>
        )}
        <button
          type="button"
          className={styles['allEvidence']}
          disabled={chapter.claimIds.length === 0}
          onClick={() => {
            onOpenEvidence(chapter.claimIds, node.label);
          }}
        >
          See all evidence for {node.label}
        </button>
      </div>

      <div className={styles['columns']}>
        <section className={styles['column']} aria-label="Named maker">
          <h3 className={styles['kicker']}>Named maker</h3>
          {chapter.makers.length === 0 ? (
            <p className={styles['empty']}>No maker is recorded upstream of this part.</p>
          ) : (
            <ul className={styles['rows']}>
              {chapter.makers.map((maker) => (
                <li key={maker.node.id} className={styles['makerGroup']}>
                  <RowContent row={maker} onOpenEvidence={onOpenEvidence} />
                  {maker.sites.length > 0 && (
                    <div className={styles['sites']}>
                      <p className={styles['siteNote']}>
                        {candidateSentence(maker.node.label, maker.sites.length)}
                      </p>
                      <ul className={styles['siteRows']}>
                        {maker.sites.map((site) => (
                          <Row key={site.node.id} row={site} site onOpenEvidence={onOpenEvidence} />
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles['column']} aria-label="Materials">
          <h3 className={styles['kicker']}>Materials</h3>
          <RowList
            rows={chapter.materials}
            empty="No material chain is recorded for this part."
            onOpenEvidence={onOpenEvidence}
          />
        </section>

        <div className={styles['column']}>
          <GapsPanel bundle={bundle} nodeId={node.id} headingLevel={3} />
        </div>
      </div>

      <div className={styles['conflicts']}>
        <ConflictsPanel
          pairs={chapter.conflicts}
          labels={labels}
          heading="Where the listings disagree about this part"
          level={3}
          emptyText="No two sources disagree about this part."
          onOpenEvidence={onOpenEvidence}
        />
      </div>

      <ProcessStrip bundle={bundle} nodeId={node.id} onOpenEvidence={onOpenEvidence} />
    </section>
  );
}

/**
 * The overview chapter: the four hero parts side by side, each with its named maker, candidate
 * site count, material count and open questions. Choosing a part opens its own step.
 */
export function OverviewChapter({
  rows,
  onSelectNode,
  onOpenEvidence,
}: {
  rows: readonly OverviewRow[];
  onSelectNode: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const headingId = useId();
  return (
    <section className={styles['chapter']} aria-labelledby={headingId}>
      <div className={styles['head']}>
        <p className={styles['kicker']}>Overview</p>
        <h2 id={headingId} className={styles['title']}>
          The hero parts side by side
        </h2>
      </div>
      <ul className={styles['overview']}>
        {rows.map((row) => (
          <li key={row.node.id} className={styles['overviewRow']}>
            <h3 className={styles['overviewName']}>{row.node.label}</h3>
            <dl className={styles['overviewFacts']}>
              <div>
                <dt className={styles['kicker']}>Named maker</dt>
                <dd>{row.makers.length > 0 ? row.makers.join(', ') : 'None recorded'}</dd>
              </div>
              <div>
                <dt className={styles['kicker']}>Candidate sites</dt>
                <dd>{row.sites}</dd>
              </div>
              <div>
                <dt className={styles['kicker']}>Materials</dt>
                <dd>{row.materials}</dd>
              </div>
              <div>
                <dt className={styles['kicker']}>Open questions</dt>
                <dd>{row.openQuestions}</dd>
              </div>
            </dl>
            <div className={styles['overviewActions']}>
              <button
                type="button"
                className={styles['evidence']}
                onClick={() => {
                  onSelectNode(row.node.id);
                }}
              >
                Open {row.node.label}
              </button>
              <button
                type="button"
                className={styles['evidence']}
                disabled={row.claimIds.length === 0}
                onClick={() => {
                  onOpenEvidence(row.claimIds, row.node.label);
                }}
              >
                Evidence
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
