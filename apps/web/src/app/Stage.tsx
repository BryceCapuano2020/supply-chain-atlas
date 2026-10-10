import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type { Bundle } from '../contract/types';
import { buildGlobeData, GlobeView, type GlobeData, type GlobeHandle } from '../features/globe';
import { ExplodedBike, type BikeHandle } from '../features/bike';
import {
  glanceFor,
  JourneyCaption,
  JourneyControls,
  type JourneyAction,
  type JourneyState,
  type JourneyStep,
} from '../features/journey';
import { LEGEND_ITEMS, LegendSwatch } from '../features/evidence';
import { Connectors, type ConnectorTarget } from './Connectors';
import { useActivity } from './useActivity';
import { SectionBoundary } from './SectionBoundary';
import type { StageView } from './stageView';
import styles from './Stage.module.css';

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
  bikeRef: RefObject<BikeHandle>;
  globeRef: RefObject<GlobeHandle>;
  /** Id of the journey controls, so the skip link can land on them. */
  controlsId: string;
}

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
 * The places the chapter's leaders join to the highlighted part. Context places are records about
 * the company and are never connected to a part (E3). A candidate site is dotted, a probable place
 * dashed, and a cited place solid.
 */
export function connectTargets(globe: GlobeData, view: StageView): ConnectorTarget[] {
  if (view.focusNodeId === null) {
    return [];
  }
  const wanted = new Set(view.placeIds);
  return globe.points
    .filter((point) => wanted.has(point.id) && point.role !== 'context' && !point.purchase)
    .map((point) => ({
      id: point.id,
      lat: point.lat,
      lon: point.lon,
      kind: point.site === true ? 'site' : point.tier,
    }));
}

/** The keys the stage's own controls answer. Arrow keys step; Space and Enter are native. */
function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select') !== null)
  );
}

function GlobeLegend(): JSX.Element {
  return (
    <ul className={styles.legend} aria-label="How to read the marks">
      {LEGEND_ITEMS.map((item) => (
        <li key={item.kind} className={styles.legendItem}>
          <LegendSwatch kind={item.kind} />
          <span>
            <strong className={styles.legendTerm}>{item.term}:</strong> {item.meaning}
          </span>
        </li>
      ))}
    </ul>
  );
}

function globeFallback(): JSX.Element {
  return (
    <p className={styles.fallback} role="status">
      The globe could not be drawn on this device. The places are listed beside it.
    </p>
  );
}

/**
 * The stage: the caption band with its controls first, then Fig. 1, the exploded object, and
 * Fig. 2, the globe, as two equal plates. The controls come first in the tab order, so the
 * illustration's one tab stop follows them. Connectors join the highlighted part to the places
 * on the globe, inside the figures only. The band has a fixed height, so the figures never move.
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
  bikeRef,
  globeRef,
  controlsId,
}: StageProps) {
  const plateRef = useRef<HTMLElement>(null);
  const figuresRef = useRef<HTMLDivElement>(null);
  const globeBoxRef = useRef<HTMLDivElement>(null);
  const live = useActivity(figuresRef);
  const exploded = step.kind !== 'intro';
  const targets = useMemo(() => connectTargets(globe, view), [globe, view]);
  const index = steps.indexOf(step);
  const focusLabel = bundle.nodes.find((node) => node.id === view.focusNodeId)?.label;
  const glance = useMemo(() => glanceFor(bundle, step), [bundle, step]);
  const labelAll = view.globeView === 'default' && view.nodeIds.length > 0;
  const siteCount = view.sitePlaceIds.length;
  const nextTitle = steps[index + 1]?.title;
  const globeLabel =
    focusLabel !== undefined
      ? `Globe: where ${focusLabel} may come from, ${view.placeIds.length} places, ${siteCount} candidate sites`
      : `Globe: all ${globe.points.length} located places, turning`;

  // Arrow keys step from anywhere in the stage. Attached natively, as the stage is a region.
  useEffect(() => {
    const plate = plateRef.current;
    if (plate === null) {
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
    plate.addEventListener('keydown', onKeyDown);
    return () => plate.removeEventListener('keydown', onKeyDown);
  }, [dispatch]);

  return (
    <section className={styles.plate} aria-label="The stage" ref={plateRef}>
      <div className={styles.bandSlot}>
        <JourneyCaption
          step={step}
          index={index}
          total={steps.length}
          glance={glance}
          nextTitle={nextTitle}
          onOpenEvidence={(claimIds) => onOpenEvidence(claimIds, step.title)}
          controls={
            <>
              <JourneyControls id={controlsId} steps={steps} state={state} dispatch={dispatch} />
              <GlobeLegend />
            </>
          }
        />
      </div>
      <p className={styles.srOnly} role="status" aria-live="polite">
        {announcement}
      </p>

      <div className={styles.figures} ref={figuresRef}>
        <figure className={styles.bikeFig}>
          <div className={styles.figHead}>
            <span className={styles.figNumber}>Fig. 1</span>
            <span className={styles.figTitle}>The object</span>
            {focusLabel !== undefined && <span className={styles.figFocus}>{focusLabel}</span>}
          </div>
          <div className={styles.bikeBody}>
            <ExplodedBike
              ref={bikeRef}
              svgUrl={svgUrl}
              illustration={bundle.illustration}
              nodes={bundle.nodes}
              heroNodeIds={bundle.hero_node_ids}
              exploded={exploded}
              activeNodeId={view.focusNodeId}
              onSelectNode={onSelectNode}
              title={bundle.title}
            />
          </div>
        </figure>

        <figure className={styles.globeFig}>
          <div className={styles.figHead}>
            <span className={styles.figNumber}>Fig. 2</span>
            <span className={styles.figTitle}>Where it comes from</span>
          </div>
          <div ref={globeBoxRef} className={styles.globeBox}>
            <SectionBoundary name="Globe" fallback={globeFallback()}>
              <GlobeView
                ref={globeRef}
                points={globe.points}
                arcs={globe.arcs}
                focus={globe.focus}
                labelAll={labelAll}
                motion={motion}
                active={live}
                label={globeLabel}
                className={styles.globe}
                onSelectPoint={onSelectPlace}
              />
            </SectionBoundary>
          </div>
        </figure>

        <Connectors
          key={step.id}
          stageRef={figuresRef}
          bikeRef={bikeRef}
          globeRef={globeRef}
          globeBoxRef={globeBoxRef}
          originNodeId={view.focusNodeId}
          targets={targets}
          siteCount={siteCount}
          active={live}
        />
      </div>
    </section>
  );
}
