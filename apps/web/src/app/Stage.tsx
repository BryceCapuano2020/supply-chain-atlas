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

import { buildChainModel, chainTiers, ChainDiagram } from '../features/chain';
import { LegendSwatch } from '../features/evidence';
import { buildGlobeData, GlobeView, type GlobeData, type GlobeHandle } from '../features/globe';
import { ExplodedIllustration, type IllustrationHandle } from '../features/illustration';
import {
  glanceFor,
  JourneyCaption,
  JourneyControls,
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
import { StageUnknown } from './StageUnknown';
import { stageView, type StageView } from './stageView';
import { tourReducer, tourRuns, TOUR_DWELL_MS, type TourAction, type TourState } from './tour';
import { useActivity } from './useActivity';

import type { ConnectorSources } from './useConnectorLayer';
import type { Bundle } from '../contract/types';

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
  /** Motion of the globe and the flow of its lines: off while the reader has paused the journey. */
  motion: boolean;
  /** What the polite region announces after a reader's own step change. */
  announcement: string;
  onSelectNode: (nodeId: string) => void;
  onSelectPlace: (placeId: string) => void;
  onOpenEvidence: (claimIds: string[], title: string) => void;
  illustrationRef: RefObject<IllustrationHandle>;
  globeRef: RefObject<GlobeHandle>;
  /** Id of the journey controls, so the skip link can land on them. */
  controlsId: string;
}

const START_TOUR: TourState = { index: 0, requested: false };
/** The cross-fade between two figures, in ms. */
const FADE_MS = 300;

/** The figure's header: its name changes with what the plate shows. */
const FIGURE_TITLE: Record<FigureMode, string> = {
  globe: 'Where it comes from',
  chain: 'What it is made of',
  unknown: 'What no source says',
};

export function buildStageGlobe(bundle: Bundle, view: StageView): GlobeData {
  return buildGlobeData(bundle, {
    activeNodeIds: view.nodeIds,
    activePlaceIds: view.placeIds,
    activeRouteIds: view.routeIds,
    possibleFromPlaceIds: view.possibleFromPlaceIds,
    sitePlaceIds: view.sitePlaceIds,
    view: view.globeView,
  });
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

/**
 * The cluster indicator in the corner of the globe. With the tour running, or the reader able to
 * start it, it is one button that moves to the next cluster. Under reduced motion it is two
 * buttons, and the reader switches clusters by hand.
 */
function TourIndicator({
  index,
  count,
  manual,
  onNext,
  onPrevious,
}: {
  index: number;
  count: number;
  manual: boolean;
  onNext: () => void;
  onPrevious: () => void;
}): JSX.Element {
  const position = `${index + 1} / ${count}`;
  if (manual) {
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
  return (
    <button
      type="button"
      className={`${styles['tourIndicator']} ${styles['tourButton']}`}
      onClick={onNext}
      aria-label={`${position}: show the next cluster`}
    >
      {position}
    </button>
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
  motion,
  announcement,
  onSelectNode,
  onSelectPlace,
  onOpenEvidence,
  illustrationRef,
  globeRef,
  controlsId,
}: StageProps) {
  const plateRef = useRef<HTMLElement>(null);
  const figuresRef = useRef<HTMLDivElement>(null);
  const globeBoxRef = useRef<HTMLDivElement>(null);
  const live = useActivity(plateRef);
  const reduced = usePrefersReducedMotion();
  const mode = step.figure;
  const globeMode = mode === 'globe';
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
  const index = steps.indexOf(step);
  const count = globe.tour.length;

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
  const runs = tourRuns({ count, playing: state.playing, requested: tour.requested }) && !reduced;
  const manual = reduced && count > 1;
  const cluster = count > 0 ? Math.min(tour.index, count - 1) : 0;
  const focus = count > 0 ? (globe.tour[cluster] ?? null) : globe.focus;

  useEffect(() => {
    if (!runs) {
      return;
    }
    const timer = window.setTimeout(() => {
      moveTour({ type: 'advance' });
    }, TOUR_DWELL_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [runs, cluster, moveTour]);

  // Pausing the journey ends a tour the reader asked for, so the globe stops where it is.
  const journeyDispatch = useCallback(
    (action: JourneyAction) => {
      if (action.type === 'pause' || (action.type === 'toggle' && state.playing)) {
        moveTour({ type: 'pause' });
      }
      dispatch(action);
    },
    [dispatch, moveTour, state.playing],
  );

  const [unlabelled, setUnlabelled] = useState(0);
  const focusLabel = bundle.nodes.find((node) => node.id === view.focusNodeId)?.label;
  const glance = useMemo(() => glanceFor(bundle, step), [bundle, step]);
  const labelAll = view.globeView === 'default' && view.nodeIds.length > 0;
  const nextTitle = steps[index + 1]?.title;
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
    () => (mode === 'chain' && step.nodeId !== null ? buildChainModel(bundle, step.nodeId) : null),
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
        dispatch({ type: 'prev' });
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        dispatch({ type: 'next' });
      }
    };
    element.addEventListener('keydown', onKeyDown);
    return () => {
      element.removeEventListener('keydown', onKeyDown);
    };
  }, [dispatch]);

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
              motion={motion}
              active={live}
              label={globeLabel}
              className={styles['globe']}
              onSelectPoint={onSelectPlace}
              onUnlabelled={setUnlabelled}
            />
          </SectionBoundary>
          {unlabelled > 0 && (
            <p className={styles['unlabelled']} role="note">
              +{unlabelled} unlabelled; see the list below
            </p>
          )}
          {count > 1 && (
            <TourIndicator
              index={cluster}
              count={count}
              manual={manual}
              onNext={() => {
                moveTour({ type: manual ? 'advance' : 'request' });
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
        <Suspense fallback={null}>
          <ChainDiagram
            bundle={bundle}
            nodeId={step.nodeId}
            onOpenEvidence={onOpenEvidence}
            className={styles['chain']}
          />
        </Suspense>
      );
    }
    return plate === null ? null : (
      <StageUnknown
        kicker={plate.kicker}
        statement={plate.statement}
        note={plate.note}
        questions={plate.questions}
      />
    );
  })();

  const figureKey = mode === 'globe' ? 'globe' : `${mode}:${step.id}`;

  return (
    <section className={styles['plate']} aria-label="The stage" ref={plateRef}>
      <div className={styles['bandSlot']}>
        <JourneyCaption
          step={step}
          index={index}
          total={steps.length}
          glance={glance}
          nextTitle={nextTitle}
          onOpenEvidence={(claimIds) => {
            onOpenEvidence(claimIds, step.title);
          }}
          controls={
            <JourneyControls
              id={controlsId}
              part="transport"
              steps={steps}
              state={state}
              dispatch={journeyDispatch}
            />
          }
          stepper={
            <JourneyControls
              steps={steps}
              state={state}
              dispatch={journeyDispatch}
              part="stepper"
            />
          }
        />
      </div>
      <p className={styles['srOnly']} role="status" aria-live="polite">
        {announcement}
      </p>

      <div className={styles['figures']} ref={figuresRef}>
        <figure className={styles['illustrationFig']}>
          <div className={styles['figHead']}>
            <span className={styles['figNumber']}>Fig. 1</span>
            <span className={styles['figTitle']}>The object</span>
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

        <figure className={styles['globeFig']} data-figure={mode}>
          <div className={styles['figHead']}>
            <span className={styles['figNumber']}>Fig. 2</span>
            <span className={styles['figTitle']}>{FIGURE_TITLE[mode]}</span>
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

        <Connectors
          key={step.id}
          sources={connectorSources}
          originNodeId={globeMode ? leaderView.focusNodeId : null}
          targets={targets}
          siteCount={siteCount}
          active={live && globeMode}
        />
      </div>
    </section>
  );
}
