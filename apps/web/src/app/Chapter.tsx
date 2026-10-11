import { useEffect, useLayoutEffect, useRef, useState, type JSX, type RefObject } from 'react';

import { brandsNamedFor, coverageFor, placeName, SCOPE_LABEL } from '../data';
import { ProcessStrip, SiteBadge, TierBadge } from '../features/evidence';

import styles from './Chapter.module.css';
import { EvidenceButton, Kicker } from './sections/Controls';
import { brandShortName, makerCell } from './sections/parts';
import { Section } from './sections/Section';

import type { DossierModel, DossierRow, OverviewRow } from './chapterModel';
import type { DisputeRow } from './sections/disputes';
import type { Bundle, Claim, Gap } from '../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** The E1 note: company sites are on record, with no factory tied to this part. */
export const SITES_NOTE = 'Company sites on record. The factory for this part is unconfirmed.';

/** The first few open questions are shown; the rest sit behind a disclosure. */
export const DOSSIER_QUESTION_PREVIEW = 3;

/** A recorded place or company location, without implying a shipment to the shop. */
function whereLine(row: DossierRow): string | null {
  if (row.place === undefined) {
    return null;
  }
  if (row.context) {
    return `Company location: ${row.place.label}`;
  }
  return placeName(row.place.label);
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
          {!row.context && row.country !== undefined && (
            <span className={styles['country']}>{row.country}</span>
          )}
        </p>
        <p className={styles['lineMeta']}>
          {where !== null && <span className={styles['where']}>{where}</span>}
          {site ? <SiteBadge /> : <TierBadge tier={row.tier} />}
          {row.scopes.length > 0 && (
            <span className={styles['applicability']}>
              Applies to: {row.scopes.map((scope) => SCOPE_LABEL[scope]).join('; ')}
            </span>
          )}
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

function AtAGlance({ bundle, dossier }: { bundle: Bundle; dossier: DossierModel }): JSX.Element {
  const brands =
    dossier.makers.length === 0
      ? brandsNamedFor(bundle, dossier.node.id).map((item) => brandShortName(item.label))
      : [];
  const manufacturerText =
    dossier.makers
      .map((maker) => {
        const owner = maker.scopes.includes('owner_unit');
        const build = maker.scopes.includes('published_build');
        const company = maker.scopes.includes('company_context');
        const qualification = owner
          ? 'owner’s record'
          : build && company
            ? 'listed brand; maker of this part unconfirmed'
            : build
              ? 'listed build'
              : company
                ? 'company claim; maker of this part unconfirmed'
                : 'context record';
        return maker.node.label + ' (' + qualification + ')';
      })
      .join(', ') || 'Not established for this build';
  const coverage = coverageFor(bundle, dossier.node.id);
  const directMaterials = dossier.materials.filter((material) =>
    material.scopes.some((scope) => scope === 'published_build' || scope === 'owner_unit'),
  );
  const contextualMaterials = dossier.materials.filter(
    (material) =>
      !material.scopes.some((scope) => scope === 'published_build' || scope === 'owner_unit'),
  );
  const materialText =
    directMaterials.length > 0
      ? directMaterials
          .map(
            (material) =>
              `${material.node.label} (${material.scopes.map((scope) => SCOPE_LABEL[scope]).join('; ')})`,
          )
          .join(', ')
      : contextualMaterials.length > 0
        ? `Not specified for this build; context sources name ${contextualMaterials.map((material) => material.node.label).join(', ')}`
        : 'Not established in reviewed sources';
  const facts = [
    ...(brands.length > 0 ? [['Listed brand', brands.join(', ')] as const] : []),
    ['Manufacturer', manufacturerText],
    [
      'Factory',
      coverage.factory === 'Confirmed'
        ? 'Confirmed by a product or unit record'
        : coverage.factory === 'Not researched'
          ? 'Not researched'
          : 'Unconfirmed for this part',
    ],
    ['Material', materialText],
  ] as const;
  return (
    <div role="group" aria-label={`Key facts for ${dossier.node.label}`}>
      <dl className={styles['atAGlance']}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles['fact']}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The open questions for one part: the first few, and a disclosure for the rest. */
function PartQuestions({ gaps }: { gaps: readonly Gap[] }): JSX.Element {
  const [showAll, setShowAll] = useState(false);
  const listId = `questions-${gaps[0]?.id ?? 'none'}`;
  const shown = showAll ? gaps : gaps.slice(0, DOSSIER_QUESTION_PREVIEW);
  if (gaps.length === 0) {
    return <p className={styles['muted']}>None recorded.</p>;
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
    return <p className={styles['muted']}>No differing published values are recorded.</p>;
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
                      name={`View evidence: ${partLabel}, listed value, ${source}`}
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
  const chainEmpty =
    dossier.makers.length === 0 && dossier.sites.length === 0 && dossier.materials.length === 0;
  const hasQuestionsOrDisputes = dossier.openQuestions.length > 0 || disputes.length > 0;

  return (
    <Section
      id="dossier"
      eyebrow={dossier.hero ? 'Part in depth' : 'Part'}
      title={node.label}
      lede={
        chainEmpty
          ? dossier.leads.length > 0
            ? 'Specification recorded; upstream research not completed.'
            : 'Upstream research not completed for this part.'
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
          {dossier.hero && <AtAGlance bundle={bundle} dossier={dossier} />}
          {dossier.leads.length > 0 && (
            <div className={styles['block']}>
              <Kicker>Key findings</Kicker>
              <LeadStatements
                leads={dossier.leads}
                partLabel={node.label}
                onOpenEvidence={onOpenEvidence}
              />
            </div>
          )}

          {!chainEmpty && (
            <div className={styles['block']}>
              <Kicker>Companies and materials on record</Kicker>
              {dossier.makers.length > 0 && (
                <ul className={styles['chain']} aria-label={`Companies named for ${node.label}`}>
                  {dossier.makers.map((maker) => (
                    <li key={maker.node.id} className={styles['chainItem']}>
                      <ChainLine
                        row={maker}
                        subject={`${maker.node.label}, a company named for the ${node.label}`}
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
                                  subject={`${site.node.label}, a site on record for ${maker.node.label}`}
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
                        subject={`${site.node.label}, a site on record for the ${node.label}`}
                        onOpenEvidence={onOpenEvidence}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {dossier.materials.length > 0 && (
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
          )}
        </div>

        {hasQuestionsOrDisputes && (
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
              <h3 className={styles['subhead']}>Published listing differences</h3>
              <PartDisputes
                rows={disputes}
                partLabel={node.label}
                onOpenEvidence={onOpenEvidence}
              />
            </div>
          </aside>
        )}
      </div>

      {dossier.processes.length > 0 && (
        <div className={styles['process']}>
          <ProcessStrip bundle={bundle} nodeId={node.id} onOpenEvidence={onOpenEvidence} />
        </div>
      )}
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
 * with their brand or manufacturer, candidate sites, material coverage and open questions.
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
      lede="Compare the parts researched in depth. “Specified” materials are linked to the part by a source; “General context” describes industry practice. A company site alone does not confirm a part’s factory."
    >
      <ul className={styles['overview']}>
        {rows.map((row) => (
          <li key={row.node.id} className={styles['overviewItem']}>
            <h3 className={styles['overviewName']}>{row.node.label}</h3>
            <dl className={styles['overviewFacts']}>
              <div>
                <dt>Brand / manufacturer</dt>
                <dd>{makerCell(row).text}</dd>
              </div>
              <div>
                <dt>Candidate sites</dt>
                <dd>{row.sites === 0 ? 'None recorded' : row.sites}</dd>
              </div>
              <div>
                <dt>Material coverage</dt>
                <dd>{row.materials}</dd>
              </div>
              <div>
                <dt>Open questions</dt>
                <dd>{row.openQuestions === 0 ? 'None recorded' : row.openQuestions}</dd>
              </div>
            </dl>
            <div className={styles['overviewActions']}>
              <button
                type="button"
                className={styles['open']}
                aria-label={`Explore part: ${row.node.label}`}
                onClick={() => {
                  onSelectNode(row.node.id);
                }}
              >
                Explore part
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
