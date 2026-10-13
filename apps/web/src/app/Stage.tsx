import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type JSX,
} from 'react';

import { supplyChainFor } from '../data';
import { buildChainModel, chainTiers, ChainDiagram } from '../features/chain';
import { LegendSwatch, selectFocusedEvidence } from '../features/evidence';
import {
  buildGlobeData,
  GlobeView,
  precisionPhrase,
  type GlobeData,
  type GlobeHandle,
} from '../features/globe';
import { ExplodedIllustration, type IllustrationHandle } from '../features/illustration';
import {
  JourneyCaption,
  JourneyControls,
  readerDestination,
  unknownPlateFor,
  type FigureMode,
  type JourneyAction,
  type JourneyState,
  type JourneyStep,
} from '../features/journey';
import { bundleCounts } from '../features/journey/counts';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';

import { Connectors, type ConnectorTarget } from './Connectors';
import { SectionBoundary } from './SectionBoundary';
import styles from './Stage.module.css';
import { globeFigureName, stageLegend, type StageLegendKind } from './stageCopy';
import { stageView, type StageView } from './stageView';
import { tourReducer, type TourAction, type TourState } from './tour';
import { useActivity } from './useActivity';

import type { ConnectorSources } from './useConnectorLayer';
import type { Bundle, Claim } from '../contract/types';

type StageLegendItem = ReturnType<typeof stageLegend>[number];

interface StageProps {
  bundle: Bundle;
  svgUrl: string;
  steps: readonly JourneyStep[];
  step: JourneyStep;
  state: JourneyState;
  dispatch: (action: JourneyAction) => void;
  view: StageView;
  globe: GlobeData;
  /** What the polite region announces after a reader's own step change. */
  announcement: string;
  onSelectNode: (nodeId: string) => void;
  onSelectPlace: (placeId: string) => void;
  onOpenEvidence: (claimIds: string[], title: string, allClaimIds?: string[]) => void;
  onShare?: (() => void) | undefined;
  illustrationRef: RefObject<IllustrationHandle>;
  globeRef: RefObject<GlobeHandle>;
  /** Id of the journey controls, so the skip link can land on them. */
  controlsId: string;
}

const START_TOUR: TourState = { index: 0 };
/** The cross-fade between two figures, in ms. */
const FADE_MS = 300;

/** The figure's header: its name changes with what the plate shows. */
const FIGURE_TITLE: Record<FigureMode, string> = {
  globe: 'Company sites on record',
  chain: 'Materials linked to this part',
  unknown: 'What remains unconfirmed',
};

/** Reporting dates come from the cited record's title, never from its later check date. */
export function siteReportingPeriods(bundle: Bundle, globe: GlobeData): string[] {
  const placeIds = new Set(globe.points.filter((point) => point.site).map((point) => point.id));
  const claims = new Set(
    bundle.places.filter((place) => placeIds.has(place.id)).flatMap((place) => place.claim_ids),
  );
  const sources = new Set(
    bundle.claims
      .filter((claim) => claims.has(claim.id))
      .flatMap((claim) => claim.citations.map((citation) => citation.source_id)),
  );
  return [
    ...new Set(
      bundle.sources
        .filter((source) => sources.has(source.id))
        .flatMap((source) => source.title.match(/\bFY\s?\d{4}\b/g) ?? []),
    ),
  ];
}

export function buildStageGlobe(bundle: Bundle, view: StageView): GlobeData {
  const siteIds =
    view.focusNodeId === null
      ? new Set(
          bundle.hero_node_ids.flatMap((id) =>
            supplyChainFor(bundle, id).sites.map((site) => site.id),
          ),
        )
      : null;
  const sitePlaces =
    siteIds === null
      ? view.sitePlaceIds
      : bundle.places
          .filter((place) => place.node_ids.some((id) => siteIds.has(id)))
          .map((place) => place.id);
  const built = buildGlobeData(bundle, {
    activeNodeIds: view.nodeIds,
    activePlaceIds: view.placeIds,
    activeRouteIds: view.routeIds,
    possibleFromPlaceIds: [],
    sitePlaceIds: sitePlaces,
    view: view.globeView,
  });
  const relevant = new Set(
    view.focusNodeId === null ? sitePlaces : [...view.placeIds, ...sitePlaces],
  );
  return {
    ...built,
    points: built.points
      .filter((point) => relevant.has(point.id))
      .map((point) => {
        if (point.site || point.role === 'company' || point.role === 'context') {
          const detail = precisionPhrase(point.precision);
          return {
            ...point,
            km: null,
            detail,
            caption: detail === null ? point.name : `${point.name} · ${detail}`,
          };
        }
        return point;
      }),
    arcs: built.arcs.filter((arc) => arc.active && arc.kind !== 'possible'),
    exit: null,
  };
}

/**
 * The places the leaders join to the highlighted part. Context places are records about the company
 * and are never connected to a part (E3). A company address is never connected (E1): it is a maker's
 * own address, not a site. Industry totals are country rings and never get a leader. A candidate site
 * is dotted, a probable place dashed, and a cited place solid. Places at one spot share one leader, so a
 * merged mark is joined once.
 */
export function connectTargets(globe: GlobeData, view: StageView): ConnectorTarget[] {
  if (view.focusNodeId === null) {
    return [];
  }
  const wanted = new Set(view.placeIds);
  const spots = new Map<string, ConnectorTarget>();
  for (const point of globe.points) {
    if (
      !wanted.has(point.id) ||
      point.role === 'context' ||
      point.role === 'industry' ||
      point.role === 'company' ||
      point.purchase
    ) {
      continue;
    }
    const key = `${point.lat},${point.lon}`;
    if (!spots.has(key)) {
      spots.set(key, {
        id: point.id,
        lat: point.lat,
        lon: point.lon,
        kind: point.site === true ? 'site' : point.tier,
      });
    }
  }
  return [...spots.values()];
}

/**
 * The marks a globe step actually draws: a cited or probable line or lit place, a candidate-site ring,
 * or the possible path. The legend names only these, so a mark is never explained without being shown.
 */
function globeMarks(globe: GlobeData, possiblePath: boolean): Set<StageLegendKind> {
  const kinds = new Set<StageLegendKind>();
  for (const arc of globe.arcs) {
    kinds.add(arc.tier);
  }
  for (const point of globe.points) {
    if (point.role === 'company') {
      kinds.add('company');
    } else if (point.purchase === true) {
      kinds.add('purchase');
    } else if (point.site === true) {
      kinds.add('site');
    } else if (point.active) {
      kinds.add(point.tier);
    }
  }
  if (possiblePath) {
    kinds.add('possible');
  }
  return kinds;
}

/** The keys the stage's own controls answer. Arrow keys step; Space and Enter are native. */
function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select') !== null)
  );
}

/** A legend mark: the shared swatches, and the square of a company address. */
function LegendMark({ kind }: { kind: StageLegendKind }): JSX.Element {
  if (kind === 'company') {
    return <span className={styles['companySwatch']} aria-hidden="true" />;
  }
  return <LegendSwatch kind={kind} />;
}

/**
 * One mark and its short name. The full meaning is the name's title and its accessible description,
 * so the legend stays one quiet row while every definition is still there.
 */
function LegendEntry({ item }: { item: StageLegendItem }): JSX.Element {
  const id = useId();
  return (
    <li className={styles['legendItem']}>
      <LegendMark kind={item.kind} />
      <span className={styles['legendTerm']} title={item.meaning} aria-describedby={id}>
        {item.term}
      </span>
      <span id={id} className={styles['srOnly']}>
        {item.term}: {item.meaning}
      </span>
    </li>
  );
}

function Legend({
  items,
  label,
}: {
  items: readonly StageLegendItem[];
  label: string;
}): JSX.Element {
  return (
    <ul className={styles['legend']} aria-label={label}>
      {items.map((item) => (
        <LegendEntry key={item.kind} item={item} />
      ))}
    </ul>
  );
}

function globeFallback(): JSX.Element {
  return (
    <p className={styles['fallback']} role="status">
      The globe could not be drawn on this device.
    </p>
  );
}

/** A compact, data-driven answer for directly published model names. */
function readerFinding(bundle: Bundle, step: JourneyStep): string | undefined {
  if (step.kind !== 'part' || step.nodeId === null) return undefined;
  const model = bundle.claims.find(
    (claim: Claim) =>
      step.claimIds.includes(claim.id) &&
      claim.predicate === 'model' &&
      claim.scope === 'published_build',
  );
  if (!model?.value) return undefined;
  const factoryUnconfirmed = step.lines.some(
    (line) =>
      line.site === true ||
      /not the plant|no source says which|factory.*unconfirmed/i.test(line.text),
  );
  return `${model.value}.${factoryUnconfirmed ? ' Factory unconfirmed.' : ''}`;
}

/** Evidence opens on the statement that answers this question; the full step remains available secondarily. */
function readerEvidence(bundle: Bundle, step: JourneyStep): string[] {
  const claimsById = new Map(bundle.claims.map((claim) => [claim.id, claim]));
  const makerLinkIds = new Set(
    bundle.edges
      .filter((edge) => edge.target === step.nodeId && edge.relationship === 'makes')
      .flatMap((edge) => edge.claim_ids),
  );
  const siteIds = new Set(
    step.kind === 'part' && step.nodeId !== null
      ? supplyChainFor(bundle, step.nodeId).sites.map((node) => node.id)
      : [],
  );
  const candidates = step.claimIds.filter((id) => {
    const claim = claimsById.get(id);
    if (claim === undefined) return false;
    if (step.kind === 'part') {
      const directPartFinding =
        (claim.scope === 'published_build' || claim.scope === 'owner_unit') &&
        (makerLinkIds.has(claim.id) ||
          (claim.subject_id === step.nodeId &&
            ['model', 'listed_model', 'model_in_published_build', 'manufacturer_named'].includes(
              claim.predicate,
            )));
      const candidateSiteRecord =
        siteIds.has(claim.subject_id) && claim.predicate === 'production_site';
      return directPartFinding || candidateSiteRecord;
    }
    if (step.kind === 'materials') {
      return claim.scope === 'published_build' || claim.scope === 'owner_unit';
    }
    return true;
  });
  return selectFocusedEvidence(bundle, {
    claimIds: candidates,
  });
}

/** Cluster browsing moves one view at a time, at the reader's pace. */
function TourIndicator({
  index,
  count,
  onNext,
  onPrevious,
}: {
  index: number;
  count: number;
  onNext: () => void;
  onPrevious: () => void;
}): JSX.Element {
  const position = `${index + 1} / ${count}`;
  return (
    <div className={styles['tourIndicator']} role="group" aria-label="Clusters on the globe">
      <button type="button" className={styles['tourStep']} onClick={onPrevious}>
        <span aria-hidden="true">‹</span>
        <span className={styles['srOnly']}>Previous cluster</span>
      </button>
      <span className={styles['tourPosition']} aria-live="polite">
        {position}
      </span>
      <button type="button" className={styles['tourStep']} onClick={onNext}>
        <span aria-hidden="true">›</span>
        <span className={styles['srOnly']}>Next cluster</span>
      </button>
    </div>
  );
}

/**
 * Holds the figure's previous content for FADE_MS when the figure changes, so the new one fades in
 * over it and the old one fades out. The globe is not held: it owns a canvas and a handle, and two
 * could not share them. Under reduced motion the change is at once.
 */
function CrossFade({ id, children }: { id: string; children: ReactNode }): JSX.Element {
  const reduced = usePrefersReducedMotion();
  const last = useRef<{ id: string; node: ReactNode } | null>(null);
  const timer = useRef(0);
  const [held, setHeld] = useState<{ id: string; node: ReactNode } | null>(null);

  useLayoutEffect(() => {
    const prior = last.current;
    last.current = { id, node: children };
    if (prior !== null && prior.id !== id && !reduced && !prior.id.startsWith('globe')) {
      window.clearTimeout(timer.current);
      setHeld(prior);
      timer.current = window.setTimeout(() => {
        setHeld(null);
      }, FADE_MS);
    }
  }, [id, children, reduced]);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  return (
    <div className={styles['stack']}>
      {held !== null && (
        <div key={`out-${held.id}`} className={styles['layerOut']} aria-hidden="true">
          {held.node}
        </div>
      )}
      <div key={id} className={styles['layerIn']}>
        {children}
      </div>
    </div>
  );
}

/**
 * The stage: the caption band with its controls first, then Fig. 1, the exploded object, and Fig. 2,
 * the figure of the step, as two plates. Fig. 2 shows the globe of located places, the chain diagram
 * of what a part is made of and how, or the plate that says nothing can be located. Connectors join
 * the highlighted part to the places on the globe, inside the figures only, and only in globe mode.
 * The band and the figures have heights that CSS sets from the viewport, so nothing moves between steps
 * and nothing is measured before the first paint.
 */
export function Stage({
  bundle,
  svgUrl,
  steps,
  step,
  state,
  dispatch,
  view,
  globe,
  announcement,
  onSelectNode,
  onSelectPlace,
  onOpenEvidence,
  onShare,
  illustrationRef,
  globeRef,
  controlsId,
}: StageProps) {
  const plateRef = useRef<HTMLElement>(null);
  const figuresRef = useRef<HTMLDivElement>(null);
  const globeBoxRef = useRef<HTMLDivElement>(null);
  const live = useActivity(plateRef);
  const mode = step.figure;
  const globeMode = mode === 'globe';
  const objectIntro = step.kind === 'intro';
  const connectorSources = useMemo<ConnectorSources>(
    () => ({
      stage: figuresRef,
      illustration: illustrationRef,
      globe: globeRef,
      globeBox: globeBoxRef,
    }),
    [illustrationRef, globeRef],
  );
  const exploded = step.kind !== 'intro';
  const count = globe.tour.length;
  const focusedEvidence = useMemo(() => readerEvidence(bundle, step), [bundle, step]);

  // The part under the pointer on the overview, whose places the leaders join. Keyed by step, so it
  // never outlives the step it was hovered on.
  const [hover, setHover] = useState<{ stepId: string; nodeId: string | null }>({
    stepId: step.id,
    nodeId: null,
  });
  const hovered = hover.stepId === step.id ? hover.nodeId : null;
  const leaderView = useMemo(
    () => (view.focusNodeId === null && hovered !== null ? stageView(bundle, step, hovered) : view),
    [bundle, step, view, hovered],
  );
  const targets = useMemo(() => connectTargets(globe, leaderView), [globe, leaderView]);
  const siteCount = leaderView.sitePlaceIds.length;
  const counts = useMemo(() => bundleCounts(bundle), [bundle]);

  // The cluster tour. Its state is kept per step, so a new step starts on the largest cluster.
  const [tourBox, setTourBox] = useState<{ stepId: string; tour: TourState }>({
    stepId: step.id,
    tour: START_TOUR,
  });
  const tour = tourBox.stepId === step.id ? tourBox.tour : START_TOUR;
  const moveTour = useCallback(
    (action: TourAction) => {
      setTourBox((previous) => {
        const current = previous.stepId === step.id ? previous.tour : START_TOUR;
        return { stepId: step.id, tour: tourReducer(count)(current, action) };
      });
    },
    [count, step.id],
  );
  const cluster = count > 0 ? Math.min(tour.index, count - 1) : 0;
  const focus = count > 0 ? (globe.tour[cluster] ?? null) : globe.focus;

  const [unlabelled, setUnlabelled] = useState(0);
  const focusLabel = bundle.nodes.find((node) => node.id === view.focusNodeId)?.label;
  const labelAll = view.globeView === 'default' && view.nodeIds.length > 0;
  // The name states the candidate sites of the step, the count the copy uses. It never says "may come from".
  const globeLabel = globeFigureName({
    part: focusLabel ?? null,
    sites: focusLabel !== undefined ? siteCount : counts.candidateSites,
    countries: focusLabel !== undefined ? 0 : counts.siteCountries,
    located: globe.points.length,
  });
  const plate = useMemo(
    () => (mode === 'globe' ? null : unknownPlateFor(bundle, step)),
    [bundle, step, mode],
  );
  const chainModel = useMemo(
    () =>
      mode === 'chain' && step.nodeId !== null
        ? buildChainModel(bundle, step.nodeId, { readerContext: true })
        : null,
    [bundle, mode, step.nodeId],
  );
  // The legend names only the marks this figure draws. The unknown plate draws none, so it has none.
  const legendItems = useMemo<readonly StageLegendItem[]>(() => {
    if (mode === 'globe') {
      const possible =
        leaderView.possibleFromPlaceIds.length > 0 && globe.points.some((p) => p.purchase === true);
      return stageLegend(globeMarks(globe, possible));
    }
    if (chainModel !== null) {
      return stageLegend(new Set<StageLegendKind>(chainTiers(chainModel)));
    }
    return [];
  }, [chainModel, globe, leaderView.possibleFromPlaceIds, mode]);

  // Arrow keys step from anywhere in the stage. Attached natively, as the stage is a region.
  useEffect(() => {
    const element = plateRef.current;
    if (element === null) {
      return;
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) {
        return;
      }
      // The hotspots answer the arrow keys themselves, to move between parts.
      if (event.target instanceof HTMLElement && event.target.closest('[data-roving-group]')) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const destination = readerDestination(steps, state.index, -1);
        if (destination !== null) dispatch({ type: 'goto', index: destination });
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        const destination = readerDestination(steps, state.index, 1);
        if (destination !== null) dispatch({ type: 'goto', index: destination });
      }
    };
    element.addEventListener('keydown', onKeyDown);
    return () => {
      element.removeEventListener('keydown', onKeyDown);
    };
  }, [dispatch, state.index, steps]);

  const figureBody = (() => {
    if (mode === 'globe') {
      return (
        <>
          <SectionBoundary name="Globe" fallback={globeFallback()}>
            <GlobeView
              ref={globeRef}
              points={globe.points}
              arcs={globe.arcs}
              focus={focus}
              exit={globe.exit}
              overview={step.kind === 'overview'}
              labelAll={labelAll}
              motion={false}
              active={live}
              label={globeLabel}
              className={styles['globe']}
              onSelectPoint={onSelectPlace}
              onUnlabelled={setUnlabelled}
            />
          </SectionBoundary>
          {unlabelled > 0 && (
            <p className={styles['unlabelled']} role="note">
              {unlabelled} more places in the Sites list
            </p>
          )}
          {count > 1 && (
            <TourIndicator
              index={cluster}
              count={count}
              onNext={() => {
                moveTour({ type: 'advance' });
              }}
              onPrevious={() => {
                moveTour({ type: 'retreat' });
              }}
            />
          )}
        </>
      );
    }
    if (mode === 'chain' && step.nodeId !== null) {
      return (
        <div className={styles['chainReader']}>
          <Suspense fallback={null}>
            <ChainDiagram
              bundle={bundle}
              nodeId={step.nodeId}
              onOpenEvidence={onOpenEvidence}
              className={styles['chain']}
              readerContext
            />
          </Suspense>
          <details className={styles['generalContext']}>
            <summary>General manufacturing context</summary>
            <Suspense fallback={null}>
              <ChainDiagram
                bundle={bundle}
                nodeId={step.nodeId}
                onOpenEvidence={onOpenEvidence}
                className={styles['contextChain']}
              />
            </Suspense>
          </details>
        </div>
      );
    }
    return null;
  })();

  const figureKey = mode === 'globe' ? 'globe' : `${mode}:${step.id}`;

  return (
    <section className={styles['plate']} aria-label="The stage" ref={plateRef} data-mode={mode}>
      <div className={styles['bandSlot']}>
        <JourneyCaption
          step={step}
          finding={mode === 'unknown' ? plate?.statement : readerFinding(bundle, step)}
          supportingLines={mode === 'unknown' ? [] : undefined}
        />
      </div>
      <p className={styles['srOnly']} role="status" aria-live="polite">
        {announcement}
      </p>

      <div className={styles['figures']} data-intro={objectIntro || undefined} ref={figuresRef}>
        <figure
          className={styles['illustrationFig']}
          data-figure={objectIntro ? 'object' : mode === 'unknown' ? 'unknown' : undefined}
        >
          <div className={styles['figHead']}>
            <span className={styles['figTitle']}>
              {objectIntro ? 'The object' : 'Object locator'}
            </span>
            {focusLabel !== undefined && <span className={styles['figFocus']}>{focusLabel}</span>}
          </div>
          <div className={styles['illustrationBody']}>
            <ExplodedIllustration
              ref={illustrationRef}
              svgUrl={svgUrl}
              illustration={bundle.illustration}
              nodes={bundle.nodes}
              heroNodeIds={bundle.hero_node_ids}
              exploded={exploded}
              activeNodeId={view.focusNodeId}
              onSelectNode={onSelectNode}
              onHoverNode={(nodeId) => {
                setHover({ stepId: step.id, nodeId });
              }}
              title={bundle.title}
            />
          </div>
        </figure>

        {!objectIntro && mode !== 'unknown' && (
          <figure className={styles['globeFig']} data-figure={mode}>
            <div className={styles['figHead']}>
              <span className={styles['figTitle']}>
                {FIGURE_TITLE[mode]}
                {mode === 'globe' && siteReportingPeriods(bundle, globe).length > 0
                  ? ` · ${siteReportingPeriods(bundle, globe).join(', ')}`
                  : ''}
              </span>
            </div>
            <div ref={globeBoxRef} className={styles['globeBox']} data-mode={mode}>
              <CrossFade id={figureKey}>{figureBody}</CrossFade>
            </div>
            {/* The footer keeps its height in every mode, so the figure never changes size between steps. */}
            <div className={styles['legendSlot']}>
              {legendItems.length > 0 && (
                <Legend
                  items={legendItems}
                  label={globeMode ? 'How to read the marks' : 'How to read the lines'}
                />
              )}
            </div>
          </figure>
        )}

        {!objectIntro && (
          <Connectors
            key={step.id}
            sources={connectorSources}
            originNodeId={globeMode ? leaderView.focusNodeId : null}
            targets={targets}
            siteCount={siteCount}
            active={live && globeMode}
          />
        )}
      </div>

      <div className={styles['readerActions']}>
        <JourneyControls id={controlsId} steps={steps} state={state} dispatch={dispatch} />
        <div className={styles['readerActionLinks']}>
          {focusedEvidence.length > 0 && (
            <button
              type="button"
              className={styles['readerAction']}
              onClick={() => {
                onOpenEvidence(focusedEvidence, step.title, step.claimIds);
              }}
            >
              View evidence
            </button>
          )}
          {onShare !== undefined && (
            <button type="button" className={styles['readerActionQuiet']} onClick={onShare}>
              Share view
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
