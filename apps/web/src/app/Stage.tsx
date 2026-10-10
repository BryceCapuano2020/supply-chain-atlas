import { useMemo, useRef, type RefObject } from 'react';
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
import { Connectors, type ConnectorTarget } from './Connectors';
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
  onSelectNode: (nodeId: string) => void;
  onOpenEvidence: (claimIds: string[], title: string) => void;
  bikeRef: RefObject<BikeHandle>;
  globeRef: RefObject<GlobeHandle>;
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

export function connectTargets(globe: GlobeData, view: StageView): ConnectorTarget[] {
  if (view.focusNodeId === null) {
    return [];
  }
  const wanted = new Set(view.placeIds);
  return globe.points
    .filter((point) => wanted.has(point.id))
    .map((point) => ({
      id: point.id,
      lat: point.lat,
      lon: point.lon,
      tier: point.tier,
      site: point.site === true,
    }));
}

const LEGEND: readonly { kind: 'cited' | 'probable' | 'possible'; text: string }[] = [
  { kind: 'cited', text: 'Cited: a source ties these together.' },
  { kind: 'probable', text: 'Probable: typical for the industry.' },
  { kind: 'possible', text: 'Possible path: not a recorded shipment.' },
];

function GlobeLegend(): JSX.Element {
  return (
    <ul className={styles.legend} aria-label="How to read the lines on the globe">
      {LEGEND.map((item) => (
        <li key={item.kind} className={styles.legendItem}>
          <span className={styles.swatch} data-kind={item.kind} aria-hidden="true" />
          <span>{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

function globeFallback(): JSX.Element {
  return (
    <p className={styles.fallback} role="status">
      The globe could not be drawn on this device. The places are listed in the index below.
    </p>
  );
}

/**
 * The stage: Fig. 1, the exploded object, and Fig. 2, the globe, as two equal plates side by side.
 * Connectors join the highlighted part to the places on the globe, inside the figures only. The
 * caption band below has a fixed height, so the figures never move when the text changes.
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
  onSelectNode,
  onOpenEvidence,
  bikeRef,
  globeRef,
}: StageProps) {
  const plateRef = useRef<HTMLElement>(null);
  const figuresRef = useRef<HTMLDivElement>(null);
  const globeBoxRef = useRef<HTMLDivElement>(null);
  const exploded = step.kind !== 'intro';
  const targets = connectTargets(globe, view);
  const index = steps.indexOf(step);
  const focusLabel = bundle.nodes.find((node) => node.id === view.focusNodeId)?.label;
  const glance = useMemo(() => glanceFor(bundle, step), [bundle, step]);
  const labelAll = view.globeView === 'default' && view.nodeIds.length > 0;

  return (
    <section className={styles.plate} ref={plateRef} aria-label="The stage">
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
                className={styles.globe}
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
          siteCount={view.sitePlaceIds.length}
        />
      </div>

      <JourneyCaption
        step={step}
        index={index}
        total={steps.length}
        glance={glance}
        onOpenEvidence={(claimIds) => onOpenEvidence(claimIds, step.title)}
        controls={
          <>
            <JourneyControls steps={steps} state={state} dispatch={dispatch} />
            <GlobeLegend />
          </>
        }
      />
    </section>
  );
}
