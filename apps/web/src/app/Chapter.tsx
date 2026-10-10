import { useEffect, useLayoutEffect, useRef, useState, type JSX, type RefObject } from 'react';

import { formatKm, placeName } from '../data';
import { ProcessStrip, SiteBadge, TierBadge } from '../features/evidence';

import styles from './Chapter.module.css';
import { EvidenceButton, Kicker } from './sections/Controls';
import { Section } from './sections/Section';

import type { DossierModel, DossierRow, OverviewRow } from './chapterModel';
import type { DisputeRow } from './sections/disputes';
import type { Bundle, Claim, Gap } from '../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** The E1 note: a company's sites are listed, and no source says which one made the part. */
export const SITES_NOTE = 'Sites this maker operates. No source says which one made this part.';

/** The first few open questions are shown; the rest sit behind a disclosure. */
export const DOSSIER_QUESTION_PREVIEW = 3;

/** The line under a row's name: where it is, and how far that is in a straight line from the shop. */
function whereLine(row: DossierRow): string | null {
  if (row.place === undefined) {
    return null;
  }
  const name = placeName(row.place.label);
  if (row.km === null || row.km === 0) {
    return name;
  }
  return `${name} · ${formatKm(row.km)} from the shop, straight line`;
}

/**
 * One chain line: a maker, a site, or a material, with its tier in words and its evidence. `subject` names the
 * line in the evidence button's name, so each button reads differently from the others on the page.
 */
function ChainLine({
  row,
  site = false,
  subject,
  onOpenEvidence,
}: {
  row: DossierRow;
  site?: boolean;
  subject: string;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  const where = whereLine(row);
  return (
    <div className={styles['line']}>
      <div className={styles['lineBody']}>
        <p className={styles['lineName']}>
          {row.node.label}
          {row.country !== undefined && <span className={styles['country']}>{row.country}</span>}
        </p>
        <p className={styles['lineMeta']}>
          {where !== null && <span className={styles['where']}>{where}</span>}
          {site ? <SiteBadge /> : <TierBadge tier={row.tier} />}
        </p>
      </div>
      <EvidenceButton
        name={`View evidence: ${subject}`}
        disabled={row.claimIds.length === 0}
        onClick={() => {
          onOpenEvidence(row.claimIds, row.node.label);
        }}
      />
    </div>
  );
}

/** The lead statements: the first things a source says about the part, numbered, each with its tier. */
function LeadStatements({
  leads,
  partLabel,
  onOpenEvidence,
}: {
  leads: readonly Claim[];
  partLabel: string;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  return (
    <ol className={styles['leads']}>
      {leads.map((claim, position) => (
        <li key={claim.id} className={styles['lead']}>
          <p className={styles['leadText']}>{claim.statement}</p>
          <div className={styles['leadMeta']}>
            <TierBadge tier={claim.tier} />
            <EvidenceButton
              name={`View evidence: statement ${position + 1} about the ${partLabel}`}
              onClick={() => {
                onOpenEvidence([claim.id], partLabel);
              }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The open questions for one part: the first few, and a disclosure for the rest. */
function PartQuestions({ gaps }: { gaps: readonly Gap[] }): JSX.Element {
  const [showAll, setShowAll] = useState(false);
  const listId = `questions-${gaps[0]?.id ?? 'none'}`;
  const shown = showAll ? gaps : gaps.slice(0, DOSSIER_QUESTION_PREVIEW);
  if (gaps.length === 0) {
    return <p className={styles['muted']}>No open questions are recorded for this part.</p>;
  }
  return (
    <div className={styles['questions']}>
      <ul id={listId} className={styles['questionList']}>
        {shown.map((gap) => (
          <li key={gap.id} className={styles['question']}>
            <h4 className={styles['questionTitle']}>{gap.title}</h4>
            <p className={styles['questionText']}>{gap.description}</p>
          </li>
        ))}
      </ul>
      {gaps.length > DOSSIER_QUESTION_PREVIEW && (
        <button
          type="button"
          className={styles['disclosure']}
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => {
            setShowAll((value) => !value);
          }}
        >
          {showAll ? 'Show fewer' : `Show all ${gaps.length} open questions`}
        </button>
      )}
    </div>
  );
}

/** The disputes about this part, as its own row of the matrix: each source's value, with its evidence. */
function PartDisputes({
  rows,
  partLabel,
  onOpenEvidence,
}: {
  rows: readonly DisputeRow[];
  partLabel: string;
  onOpenEvidence: OpenEvidence;
}): JSX.Element {
  if (rows.length === 0) {
    return <p className={styles['muted']}>No two sources disagree about this part.</p>;
  }
  return (
    <div className={styles['disputes']}>
      {rows.map((row) => (
        <div key={row.key} className={styles['dispute']}>
          <p className={styles['disputeStatus']}>{row.status}</p>
          <dl className={styles['disputeList']}>
            {row.cells.map((cell) => {
              const source = cell.publisher ?? 'No source recorded';
              return (
                <div key={cell.claim.id} className={styles['disputeCell']}>
                  <dt className={styles['disputeSource']}>
                    {source}
                    {cell.document !== null && (
                      <span className={styles['disputeDocument']}>{cell.document}</span>
                    )}
                  </dt>
                  <dd className={styles['disputeValue']}>
                    <span>{cell.value}</span>
                    <EvidenceButton
                      name={`View evidence: ${partLabel}'s listed value in ${source}`}
                      onClick={() => {
                        onOpenEvidence([cell.claim.id], source);
                      }}
                    />
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}

interface PartDossierProps {
  bundle: Bundle;
  dossier: DossierModel;
  disputes: readonly DisputeRow[];
  onOpenEvidence: OpenEvidence;
  /** Counts the reader's part choices. Each change calls `onShown` once the dossier is in the page. */
  revealRequest?: number;
  /** Called after the dossier is in the page, so a choice made from elsewhere can scroll to it. */
  onShown?: () => void;
}

/**
 * Whether the side column should drop below the main one, full width. A column pair cannot compare its
 * own heights in CSS, so this reads them: when the main column is more than 1.5 times the side column,
 * the side column's questions and disputes flow into a band beneath, and the page has no void. It is
 * re-read when either column changes size, and when the dossier's width changes it starts again.
 */
function useSideBand(
  dossier: RefObject<HTMLDivElement>,
  main: RefObject<HTMLDivElement>,
  side: RefObject<HTMLElement>,
): boolean {
  const [banded, setBanded] = useState(false);
  useLayoutEffect(() => {
    const dossierElement = dossier.current;
    const mainElement = main.current;
    const sideElement = side.current;
    if (dossierElement === null || mainElement === null || sideElement === null) {
      return;
    }
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    let width = dossierElement.clientWidth;
    const read = () => {
      const mainHeight = mainElement.getBoundingClientRect().height;
      const sideHeight = sideElement.getBoundingClientRect().height;
      setBanded(mainHeight > 1.5 * sideHeight);
    };
    const observer = new ResizeObserver(() => {
      if (dossierElement.clientWidth !== width) {
        width = dossierElement.clientWidth;
        setBanded(false);
        return;
      }
      read();
    });
    observer.observe(mainElement);
    observer.observe(sideElement);
    observer.observe(dossierElement);
    read();
    return () => {
      observer.disconnect();
    };
  }, [dossier, main, side]);
  return banded;
}

/**
 * The dossier for the selected part. Left: its lead statements, then the chain so far, makers with the
 * sites they operate and materials with their inputs. Right: its open questions and its disputes.
 * Below, in full width: how it is made, each step with the source that describes it.
 */
export function PartDossier({
  bundle,
  dossier,
  disputes,
  onOpenEvidence,
  revealRequest = 0,
  onShown,
}: PartDossierProps): JSX.Element {
  const { node } = dossier;
  // The dossier is a lazy section: it mounts after its chunk loads, so a reveal done at the moment of the
  // choice would find the section hidden or absent. It runs here, after this section is in the page.
  useEffect(() => {
    onShown?.();
  }, [onShown, revealRequest]);
  const dossierRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const banded = useSideBand(dossierRef, mainRef, sideRef);
  const chainEmpty = dossier.makers.length === 0 && dossier.materials.length === 0;

  return (
    <Section
      id="dossier"
      eyebrow={dossier.hero ? 'Part in depth' : 'Part'}
      title={node.label}
      lede={
        dossier.leads.length === 0
          ? 'No statement in this study is recorded for this part.'
          : undefined
      }
      actions={
        <button
          type="button"
          className={styles['open']}
          aria-label={`All evidence for ${node.label}`}
          disabled={dossier.claimIds.length === 0}
          onClick={() => {
            onOpenEvidence(dossier.claimIds, node.label);
          }}
        >
          All evidence
        </button>
      }
    >
      <div ref={dossierRef} className={styles['dossier']} data-band={banded ? 'true' : undefined}>
        <div ref={mainRef} className={styles['main']}>
          {dossier.leads.length > 0 && (
            <div className={styles['block']}>
              <Kicker>What the sources say first</Kicker>
              <LeadStatements
                leads={dossier.leads}
                partLabel={node.label}
                onOpenEvidence={onOpenEvidence}
              />
            </div>
          )}

          <div className={styles['block']}>
            <Kicker>The chain so far</Kicker>
            {chainEmpty && (
              <p className={styles['muted']}>
                No maker or material is recorded upstream of this part.
              </p>
            )}
            {!chainEmpty && dossier.makers.length === 0 && (
              <p className={styles['muted']}>No maker is recorded upstream of this part.</p>
            )}
            {dossier.makers.length > 0 && (
              <ul className={styles['chain']} aria-label={`Makers of ${node.label}`}>
                {dossier.makers.map((maker) => (
                  <li key={maker.node.id} className={styles['chainItem']}>
                    <ChainLine
                      row={maker}
                      subject={`${maker.node.label}, the maker of the ${node.label}`}
                      onOpenEvidence={onOpenEvidence}
                    />
                    {maker.sites.length > 0 && (
                      <div className={styles['sites']}>
                        <p className={styles['siteNote']}>{SITES_NOTE}</p>
                        <ul
                          className={styles['siteList']}
                          aria-label={`Sites of ${maker.node.label}`}
                        >
                          {maker.sites.map((site) => (
                            <li key={site.node.id} className={styles['siteItem']}>
                              <ChainLine
                                row={site}
                                site
                                subject={`${site.node.label}, a candidate site of ${maker.node.label}`}
                                onOpenEvidence={onOpenEvidence}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {dossier.sites.length > 0 && (
              <ul className={styles['siteList']} aria-label={`Sites named for ${node.label}`}>
                {dossier.sites.map((site) => (
                  <li key={site.node.id} className={styles['siteItem']}>
                    <ChainLine
                      row={site}
                      site
                      subject={`${site.node.label}, a candidate site for the ${node.label}`}
                      onOpenEvidence={onOpenEvidence}
                    />
                  </li>
                ))}
              </ul>
            )}
            {dossier.materials.length === 0 ? (
              <p className={styles['muted']}>No material chain is recorded for this part.</p>
            ) : (
              <ul className={styles['chain']} aria-label={`Materials of ${node.label}`}>
                {dossier.materials.map((material) => (
                  <li key={material.node.id} className={styles['chainItem']}>
                    <ChainLine
                      row={material}
                      subject={`${material.node.label}, a material of the ${node.label}`}
                      onOpenEvidence={onOpenEvidence}
                    />
                    {material.inputs.length > 0 && (
                      <ul
                        className={styles['inputList']}
                        aria-label={`Inputs to ${material.node.label}`}
                      >
                        {material.inputs.map((input) => (
                          <li key={input.node.id} className={styles['inputItem']}>
                            <ChainLine
                              row={input}
                              subject={`${input.node.label}, an input to ${material.node.label}`}
                              onOpenEvidence={onOpenEvidence}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside
          ref={sideRef}
          className={styles['side']}
          aria-label={`Questions and disputes for ${node.label}`}
        >
          <div className={styles['block']}>
            <h3 className={styles['subhead']}>
              Open questions
              <span className={styles['count']}>{dossier.openQuestions.length}</span>
            </h3>
            <PartQuestions gaps={dossier.openQuestions} />
          </div>
          <div className={styles['block']}>
            <h3 className={styles['subhead']}>Disputed between sources</h3>
            <PartDisputes rows={disputes} partLabel={node.label} onOpenEvidence={onOpenEvidence} />
          </div>
        </aside>
      </div>

      <div className={styles['process']}>
        <ProcessStrip bundle={bundle} nodeId={node.id} onOpenEvidence={onOpenEvidence} />
      </div>
    </Section>
  );
}

interface OverviewProps {
  rows: readonly OverviewRow[];
  onSelectNode: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
}

/**
 * The overview, shown while the journey is on a step with no single part: the parts in depth side by side
 * with their maker, candidate sites, materials and open questions. Choosing one opens it.
 */
export function OverviewDossier({
  rows,
  onSelectNode,
  onOpenEvidence,
}: OverviewProps): JSX.Element {
  return (
    <Section
      id="dossier"
      eyebrow="Overview"
      title="The parts in depth, side by side"
      lede="Each part in depth, with its maker, the sites that maker operates, the materials that go in, and the open questions. Open a part to read its chain."
    >
      <ul className={styles['overview']}>
        {rows.map((row) => (
          <li key={row.node.id} className={styles['overviewItem']}>
            <h3 className={styles['overviewName']}>{row.node.label}</h3>
            <dl className={styles['overviewFacts']}>
              <div>
                <dt>Maker</dt>
                <dd>{row.makers.length > 0 ? row.makers.join(', ') : 'not named in any source'}</dd>
              </div>
              <div>
                <dt>Candidate sites</dt>
                <dd>{row.sites}</dd>
              </div>
              <div>
                <dt>Materials</dt>
                <dd>{row.materials}</dd>
              </div>
              <div>
                <dt>Open questions</dt>
                <dd>{row.openQuestions}</dd>
              </div>
            </dl>
            <div className={styles['overviewActions']}>
              <button
                type="button"
                className={styles['open']}
                aria-label={`Open the part: ${row.node.label}`}
                onClick={() => {
                  onSelectNode(row.node.id);
                }}
              >
                Open the part
              </button>
              <EvidenceButton
                name={`All evidence for ${row.node.label}`}
                disabled={row.claimIds.length === 0}
                onClick={() => {
                  onOpenEvidence(row.claimIds, row.node.label);
                }}
              >
                All evidence
              </EvidenceButton>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
