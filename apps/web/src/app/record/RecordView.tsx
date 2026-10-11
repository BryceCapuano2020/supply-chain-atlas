import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';

import { ChainDiagram } from '../../features/chain';
import {
  GlobeView,
  precisionPhrase,
  sphereFocus,
  type GlobeData,
  type GlobeFocus,
  type GlobeHandle,
  type GlobeTween,
} from '../../features/globe';
import { ExplodedIllustration, type IllustrationHandle } from '../../features/illustration';
import { buildJourney, bundleCounts, type JourneyStep } from '../../features/journey';
import { Connectors } from '../Connectors';
import { buildStageGlobe, connectTargets } from '../Stage';
import { globeFigureName } from '../stageCopy';
import { stageView, type StageView } from '../stageView';
import { type ConnectorSources } from '../useConnectorLayer';

import { cameraAt, type RecordCamera } from './camera';
import { recordBeats, type RecordBeat } from './copy';
import { readRecordParams, type RecordAspect } from './params';
import styles from './RecordView.module.css';
import { buildTimeline, frameAt, type FrameAt } from './timeline';

import type { Bundle } from '../../contract/types';

/** The explode runs over this much of a beat, in ms, from its start. */
export const EXPLODE_MS = 1600;
/** The live clock updates this often, in ms. A frozen frame never updates. */
const LIVE_TICK_MS = 33;
/**
 * The chain's enlargement on the recording. At 1.75 its names are 28 px in the 1920 frame, and its chips are
 * not drawn: the recording's chain shows three levels and the statement carries the counts.
 */
const CHAIN_SCALE = 1.75;
/** The chain's levels in the recording: the part, its materials, and the first material's own inputs. */
const CHAIN_DEPTH = 2;

export interface RecordViewProps {
  bundle: Bundle;
  /** The illustration's file, as the item page names it. */
  svgUrl: string;
}

function pad(value: number): string {
  return String(value).padStart(3, '0');
}

type GlobePoint = GlobeData['points'][number];

/**
 * The globe of a recording beat. Distances are dropped from every label except the nearest and the farthest
 * candidate site, so the frame keeps to one number a reader can take in at a glance.
 */
export function recordPoints(points: readonly GlobePoint[]): GlobePoint[] {
  const measured = points.filter((point) => point.site === true && point.km !== null);
  const nearest = measured.reduce<GlobePoint | null>(
    (best, point) => (best === null || (point.km ?? 0) < (best.km ?? 0) ? point : best),
    null,
  );
  const farthest = measured.reduce<GlobePoint | null>(
    (best, point) => (best === null || (point.km ?? 0) > (best.km ?? 0) ? point : best),
    null,
  );
  return points.map((point) => {
    if (point.km === null || point.id === nearest?.id || point.id === farthest?.id) {
      return point;
    }
    // A candidate site keeps only its precision in words; every other place keeps its own second line.
    const detail = point.role === 'site' ? precisionPhrase(point.precision) : point.detail;
    return {
      ...point,
      km: null,
      detail,
      caption: detail === null ? point.name : `${point.name} · ${detail}`,
    };
  });
}

/** The live clock: the time since the page opened, or the frozen time a capture asks for. */
function useRecordClock(frozen: number | null, end: number, loop: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (frozen !== null) {
      return undefined;
    }
    const origin = performance.now();
    let frame = 0;
    let last = -LIVE_TICK_MS;
    const tick = (time: number) => {
      const elapsed = time - origin;
      if (elapsed - last >= LIVE_TICK_MS) {
        last = elapsed;
        // Without a loop the clock stops on the closing card, so it does not run on for ever.
        setNow(loop ? elapsed : Math.min(elapsed, end));
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [frozen, end, loop]);
  return frozen ?? now;
}

/** A beat's globe: what it draws, the view it turns to, and its accessible name. */
interface BeatGlobe {
  globe: GlobeData;
  view: StageView;
  focus: GlobeFocus | null;
  label: string;
}

/**
 * The globe a beat draws, or null for a beat with no located places. A traced part's globe is framed to fill the
 * plate (map fill). The closing card's globe is the whole sphere, centred on the candidate sites.
 */
function globeOf(
  bundle: Bundle,
  steps: readonly JourneyStep[],
  beat: RecordBeat,
): BeatGlobe | null {
  const step = steps.find((item) => item.id === beat.stepId);
  if (step === undefined || beat.figure === 'art' || beat.figure === 'chain') {
    return null;
  }
  const view = stageView(bundle, step, null);
  const built = buildStageGlobe(bundle, view);
  const globe: GlobeData = { ...built, points: recordPoints(built.points) };
  const sites = globe.points.filter((point) => point.site === true);
  const focus =
    beat.figure === 'overview' ? sphereFocus(sites.length > 0 ? sites : globe.points) : globe.focus;
  const partLabel =
    beat.partNodeId === null
      ? null
      : (bundle.nodes.find((node) => node.id === beat.partNodeId)?.label ?? null);
  const label = globeFigureName({
    part: beat.figure === 'overview' ? null : partLabel,
    sites: view.sitePlaceIds.length,
    countries: bundleCounts(bundle).siteCountries,
    located: globe.points.length,
  });
  return { globe, view, focus, label };
}

/**
 * The figures of one beat. The object is always drawn, and the beat's own second figure beside it: the globe
 * of candidate sites, the chain of what the part is made of, or nothing beyond the object. `onReady` is told,
 * per figure, when it is in the page, so a capture waits for it.
 */
function BeatFigures({
  beat,
  frame,
  camera,
  bundle,
  steps,
  svgUrl,
  aspect,
  onReady,
}: {
  beat: RecordBeat;
  frame: FrameAt<RecordBeat>;
  camera: RecordCamera;
  bundle: Bundle;
  steps: ReturnType<typeof buildJourney>;
  svgUrl: string;
  aspect: RecordAspect;
  onReady: (figure: 'art' | 'globe') => void;
}): JSX.Element {
  const illustrationRef = useRef<IllustrationHandle>(null);
  const globeRef = useRef<GlobeHandle>(null);
  const figuresRef = useRef<HTMLDivElement>(null);
  const globeBoxRef = useRef<HTMLDivElement>(null);
  const illustrationBoxRef = useRef<HTMLDivElement>(null);
  const progress = beat.kind === 'explode' ? Math.min(1, frame.local / EXPLODE_MS) : 0;
  const beatGlobe = useMemo(() => globeOf(bundle, steps, beat), [bundle, steps, beat]);
  const globe = beatGlobe?.globe ?? null;
  const view = beatGlobe?.view ?? null;
  const targets = useMemo(
    () => (globe === null || view === null ? [] : connectTargets(globe, view)),
    [globe, view],
  );
  const sources = useMemo<ConnectorSources>(
    () => ({
      stage: figuresRef,
      illustration: illustrationRef,
      globe: globeRef,
      globeBox: globeBoxRef,
    }),
    [],
  );
  const focusOfBeat = beatGlobe?.focus ?? null;
  const tween = useMemo<GlobeTween | null>(
    () => (focusOfBeat === null ? null : { from: camera.from, progress: camera.progress }),
    [focusOfBeat, camera.from, camera.progress],
  );
  const illustration = (
    <div ref={illustrationBoxRef} className={styles['art']}>
      <ExplodedIllustration
        ref={illustrationRef}
        svgUrl={svgUrl}
        illustration={bundle.illustration}
        nodes={bundle.nodes}
        heroNodeIds={bundle.hero_node_ids}
        exploded={progress > 0}
        progress={progress}
        still
        activeNodeId={beat.partNodeId}
        title={bundle.title}
        onReady={() => {
          onReady('art');
        }}
      />
    </div>
  );

  if (beat.figure === 'chain' && beat.partNodeId !== null) {
    // The chain takes the whole figure: three levels, drawn large, need the width and not the height.
    return (
      <div className={styles['figures']} data-figure="chain" ref={figuresRef}>
        <div className={styles['chain']}>
          <Suspense fallback={null}>
            <ChainDiagram
              bundle={bundle}
              nodeId={beat.partNodeId}
              scale={CHAIN_SCALE}
              depth={CHAIN_DEPTH}
              chips={false}
              onOpenEvidence={() => undefined}
              className={styles['chainHost']}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (globe !== null && view !== null && beatGlobe !== null) {
    return (
      <div
        className={styles['figures']}
        data-figure={beat.figure}
        data-aspect={aspect}
        ref={figuresRef}
      >
        {illustration}
        <div
          ref={globeBoxRef}
          className={styles['globe']}
          data-fit={beatGlobe.focus?.fit ?? 'fill'}
        >
          <GlobeView
            key={beat.id}
            ref={globeRef}
            points={globe.points}
            arcs={globe.arcs}
            focus={beatGlobe.focus}
            exit={globe.exit}
            overview={beat.figure === 'overview'}
            motion={false}
            active
            eager
            record
            tween={tween}
            label={beatGlobe.label}
            className={styles['globePlate']}
            onReady={() => {
              onReady('globe');
            }}
          />
        </div>
        <Connectors
          sources={sources}
          originNodeId={view.focusNodeId}
          targets={targets}
          siteCount={view.sitePlaceIds.length}
          active
          record
        />
      </div>
    );
  }
  return (
    <div className={styles['figures']} data-figure="art" ref={figuresRef}>
      {illustration}
    </div>
  );
}

/**
 * The recording: a composition of its own, drawn at the viewport. The title card, the explode, the traced
 * parts' "who makes it" beats, one chain beat, and the closing card, each with one large statement and its
 * basis in one line. `t` freezes the composition at a time, for a capture; without it, it plays and loops.
 */
export function RecordView({ bundle, svgUrl }: RecordViewProps): JSX.Element {
  const params = useMemo(() => readRecordParams(window.location.search), []);
  const steps = useMemo(() => buildJourney(bundle), [bundle]);
  const beats = useMemo(() => recordBeats(bundle, steps), [bundle, steps]);
  const timeline = useMemo(() => buildTimeline(beats), [beats]);
  const focuses = useMemo(
    () => beats.map((beat) => globeOf(bundle, steps, beat)?.focus ?? null),
    [beats, bundle, steps],
  );
  const now = useRecordClock(params.t, timeline.end, params.loop);
  const frame = frameAt(timeline, now, params.loop);
  const beat = frame.beat;
  const camera = cameraAt(focuses, frame.index, frame.local);
  // Each figure reports itself ready under its beat, so a figure of an earlier beat never counts for this one.
  const [ready, setReady] = useState<Record<string, true>>({});
  const onReady = useCallback(
    (beatId: string) => (figure: 'art' | 'globe') => {
      setReady((previous) => ({ ...previous, [`${beatId}:${figure}`]: true }));
    },
    [],
  );
  const needsGlobe = beat.figure === 'globe' || beat.figure === 'overview';
  // A chain is drawn in the page with no load of its own, so it is ready as soon as it is shown.
  const isReady =
    beat.figure === 'chain' ||
    (ready[`${beat.id}:art`] === true && (!needsGlobe || ready[`${beat.id}:globe`] === true));

  return (
    <main
      id="main"
      tabIndex={-1}
      className={styles['record']}
      data-aspect={params.aspect}
      data-beat={beat.id}
      data-beat-start={beat.start}
      data-end={timeline.end}
      data-record-ready={isReady ? 'true' : 'false'}
    >
      <h1 className={styles['srOnly']}>{bundle.title}</h1>
      <div className={styles['mark']} aria-hidden="true">
        <span className={styles['wordmark']}>Supply Chain Atlas</span>
        {bundle.number !== undefined && (
          <span className={styles['field']}>Field note {pad(bundle.number)}</span>
        )}
      </div>
      <div
        className={styles['stage']}
        data-kind={beat.kind}
        style={{ opacity: frame.opacity }}
        key={beat.id}
      >
        <BeatFigures
          beat={beat}
          frame={frame}
          camera={camera}
          bundle={bundle}
          steps={steps}
          svgUrl={svgUrl}
          aspect={params.aspect}
          onReady={onReady(beat.id)}
        />
        <section className={styles['caption']} aria-hidden="true">
          <p className={styles['eyebrow']}>{beat.eyebrow}</p>
          <p className={styles['statement']}>{beat.statement}</p>
          {beat.deck !== null && <p className={styles['deck']}>{beat.deck}</p>}
          {beat.list.length > 0 && (
            <>
              {beat.listLabel !== null && <p className={styles['listLabel']}>{beat.listLabel}</p>}
              <ol className={styles['list']}>
                {beat.list.map((item) => (
                  <li key={item} className={styles['item']}>
                    {item}
                  </li>
                ))}
              </ol>
            </>
          )}
          {beat.basis !== null && <p className={styles['basis']}>{beat.basis}</p>}
          {beat.note !== null && <p className={styles['note']}>{beat.note}</p>}
        </section>
      </div>
      <div className={styles['progress']} aria-hidden="true">
        <span
          className={styles['progressFill']}
          style={{ width: `${Math.min(1, now / Math.max(1, timeline.end)) * 100}%` }}
        />
      </div>
    </main>
  );
}
