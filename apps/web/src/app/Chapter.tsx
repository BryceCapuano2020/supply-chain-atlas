import { useEffect, useLayoutEffect, useRef, useState, type JSX, type RefObject } from 'react';

import { brandsNamedFor, coverageFor, placeName, SCOPE_LABEL } from '../data';
import { ProcessStrip, SiteBadge, TierBadge } from '../features/evidence';

import styles from './Chapter.module.css';
import { EvidenceButton } from './sections/Controls';
import { disputeScopeLabel, type DisputeRow } from './sections/disputes';
import { brandShortName, makerCell } from './sections/parts';
import { Section } from './sections/Section';

import type { DossierModel, DossierRow, OverviewRow } from './chapterModel';
import type { Bundle, Claim, ClaimScope, Gap } from '../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

/** The E1 note: company sites are on record, with no factory tied to this part. */
export const SITES_NOTE = 'Company sites on record. The factory for this part is unconfirmed.';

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
      .join(', ') ||
    (brands.length > 0
      ? `${brands.join(', ')} (brand on listing)`
      : 'Not established for this build');
  const coverage = coverageFor(bundle, dossier.node.id);
  const isDirectScope = (scope: ClaimScope) =>
    scope === 'published_build' || scope === 'owner_unit';
  const directMaterials = dossier.materials.filter(
    (material) => material.scopes.length > 0 && material.scopes.every(isDirectScope),
  );
  const contextualMaterials = dossier.materials.filter(
    (material) => !directMaterials.includes(material),
  );
  const shortScope = (scope: ClaimScope): string => {
    if (scope === 'published_build') return 'Published build';
    if (scope === 'owner_unit') return 'Owner unit';
    if (scope === 'company_context') return 'Company context';
    if (scope === 'other_units') return 'Other model';
    return 'Industry context';
  };
  const directGroups = new Map<string, { scopes: ClaimScope[]; names: string[] }>();
  for (const material of directMaterials) {
    const key = material.scopes.join('|');
    const group = directGroups.get(key) ?? { scopes: material.scopes, names: [] };
    group.names.push(material.node.label);
    directGroups.set(key, group);
  }
  const directText = [...directGroups.values()]
    .map(
      (group) =>
        `${group.names.length === 1 ? group.names[0] : `${group.names.slice(0, -1).join(', ')} and ${group.names[group.names.length - 1]}`} · ${group.scopes.map(shortScope).join(' + ')}`,
    )
    .join('; ');
  const contextualNames = contextualMaterials.map((material) => material.node.label);
  const materialText =
    directText.length > 0
      ? contextualNames.length > 0
        ? `${directText}; mixed or contextual records also name ${contextualNames.join(', ')}`
        : directText
      : contextualMaterials.length > 0
        ? `Not confirmed for this build; mixed or contextual records name ${contextualNames.join(', ')}`
        : 'Not established in reviewed sources';
  const facts = [
    ['Maker', manufacturerText],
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

/** One useful question stays in the reading path; full questions remain available on request. */
function PartQuestions({ gaps }: { gaps: readonly Gap[] }): JSX.Element {
  const listId = `questions-${gaps[0]?.id ?? 'none'}`;
  if (gaps.length === 0) {
    return <p className={styles['muted']}>None recorded.</p>;
  }
  return (
    <div className={styles['questions']}>
      <ul className={styles['questionList']}>
        {gaps.slice(0, 1).map((gap) => (
          <li key={gap.id} className={styles['question']}>
            <h4 className={styles['questionTitle']}>{gap.title}</h4>
            <p className={styles['questionText']}>{gap.description}</p>
          </li>
        ))}
      </ul>
      {gaps.length > 1 && (
        <details className={styles['details']}>
          <summary>All {gaps.length} open questions</summary>
          <ul id={listId} className={styles['questionList']}>
            {gaps.slice(1).map((gap) => (
              <li key={gap.id} className={styles['question']}>
                <h4 className={styles['questionTitle']}>{gap.title}</h4>
                <p className={styles['questionText']}>{gap.description}</p>
              </li>
            ))}
          </ul>
        </details>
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
          <p className={styles['disputeStatus']}>
            {row.comparison === 'same-build' ? row.status : disputeScopeLabel(row)}
          </p>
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
  returnAction?: { label: string; onClick: () => void } | undefined;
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
  returnAction,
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
  const companyRecordCount =
    dossier.sites.length +
    dossier.makers.reduce((count, maker) => count + 1 + maker.sites.length, 0);
  const materialRecordCount = dossier.materials.reduce(
    (count, material) => count + 1 + material.inputs.length,
    0,
  );
  const hasQuestionsOrDisputes = dossier.openQuestions.length > 0 || disputes.length > 0;

  return (
    <Section
      id="dossier"
      eyebrow={dossier.hero ? 'Part in depth' : 'Part'}
      title={node.label}
      lede={
        !dossier.hero && chainEmpty
          ? dossier.leads.length > 0
            ? 'Specification recorded; upstream research not completed.'
            : 'Upstream research not completed for this part.'
          : undefined
      }
      actions={
        <>
          {returnAction && (
            <button type="button" className={styles['open']} onClick={returnAction.onClick}>
              {returnAction.label}
            </button>
          )}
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
        </>
      }
    >
      <div ref={dossierRef} className={styles['dossier']} data-band={banded ? 'true' : undefined}>
        <div ref={mainRef} className={styles['main']}>
          <AtAGlance bundle={bundle} dossier={dossier} />
          {dossier.leads.length > 0 && (
            <details className={styles['details']}>
              <summary>Source findings ({dossier.leads.length})</summary>
              <LeadStatements
                leads={dossier.leads}
                partLabel={node.label}
                onOpenEvidence={onOpenEvidence}
              />
            </details>
          )}

          {!chainEmpty && (
            <div className={styles['block']}>
              {(dossier.makers.length > 0 || dossier.sites.length > 0) && (
                <details className={styles['details']}>
                  <summary>Company and site records ({companyRecordCount})</summary>
                  {dossier.makers.length > 0 && (
                    <ul
                      className={styles['chain']}
                      aria-label={`Companies named for ${node.label}`}
                    >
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
                </details>
              )}
              {dossier.materials.length > 0 && (
                <details className={styles['details']}>
                  <summary>Material and upstream records ({materialRecordCount})</summary>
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
                </details>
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
            {dossier.openQuestions.length > 0 && (
              <div className={styles['block']}>
                <h3 className={styles['subhead']}>
                  Open questions
                  <span className={styles['count']}>{dossier.openQuestions.length}</span>
                </h3>
                <PartQuestions gaps={dossier.openQuestions} />
              </div>
            )}
            {disputes.length > 0 && (
              <div className={styles['block']}>
                <h3 className={styles['subhead']}>
                  {disputes.every((row) => row.comparison === 'same-build')
                    ? 'Published listing differences'
                    : disputes.every((row) => row.comparison === 'other-build')
                      ? 'Other-unit variants'
                      : disputes.every((row) => row.comparison === 'context')
                        ? 'Company and industry context'
                        : 'Listing differences and build variants'}
                </h3>
                <PartDisputes
                  rows={disputes}
                  partLabel={node.label}
                  onOpenEvidence={onOpenEvidence}
                />
              </div>
            )}
          </aside>
        )}
      </div>

      {dossier.processes.length > 0 && (
        <details className={`${styles['details']} ${styles['process']}`}>
          <summary>Manufacturing notes ({dossier.processes.length})</summary>
          <ProcessStrip bundle={bundle} nodeId={node.id} onOpenEvidence={onOpenEvidence} />
        </details>
      )}
    </Section>
  );
}

interface OverviewProps {
  rows: readonly OverviewRow[];
  onSelectNode: (nodeId: string) => void;
  onOpenEvidence: OpenEvidence;
  returnAction?: { label: string; onClick: () => void } | undefined;
}

/**
 * The overview, shown while the journey is on a step with no single part: the parts in depth side by side
 * with their brand or manufacturer, candidate sites, material coverage and open questions.
 */
export function OverviewDossier({ rows, onSelectNode, returnAction }: OverviewProps): JSX.Element {
  return (
    <Section
      id="dossier"
      eyebrow="Overview"
      title="Parts researched in depth"
      lede="Choose a researched part to open its findings and source trail."
      actions={
        returnAction ? (
          <button type="button" className={styles['open']} onClick={returnAction.onClick}>
            {returnAction.label}
          </button>
        ) : undefined
      }
    >
      <ul className={styles['overview']}>
        {rows.map((row) => (
          <li key={row.node.id} className={styles['overviewItem']}>
            <h3 className={styles['overviewName']}>{row.node.label}</h3>
            <p className={styles['overviewMaker']}>{makerCell(row).text}</p>
            <span className={styles['overviewResearch']}>Researched in depth</span>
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
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
