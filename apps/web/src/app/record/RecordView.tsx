import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type JSX,
  type SetStateAction,
} from 'react';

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
import { buildTimeline, frameAt, LOOP_FADE_MS, type FrameAt } from './timeline';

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

/** The preview clock. It advances only while the preview is playing; capture frames use their fixed URL time. */
function useRecordClock(
  initial: number,
  end: number,
  playing: boolean,
  capture: boolean,
  loop: boolean,
): [number, Dispatch<SetStateAction<number>>] {
  const [now, setNowState] = useState(initial);
  const timeRef = useRef(initial);
  const setNow = useCallback<Dispatch<SetStateAction<number>>>((next) => {
    timeRef.current = typeof next === 'function' ? next(timeRef.current) : next;
    setNowState(timeRef.current);
  }, []);
  useEffect(() => {
    if (!playing || capture) {
      return;
    }
    const origin = performance.now();
    const start = timeRef.current;
    let frame = 0;
    let last = -LIVE_TICK_MS;
    const tick = (time: number) => {
      const elapsed = time - origin;
      if (elapsed - last >= LIVE_TICK_MS) {
        last = elapsed;
        setNow(loop ? (start + elapsed) % (end + LOOP_FADE_MS) : Math.min(end, start + elapsed));
      }
      if (loop || start + elapsed < end) {
        frame = window.requestAnimationFrame(tick);
      }
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [playing, end, capture, loop, setNow]);
  return [now, setNow];
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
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
  onReady: (figure: 'art' | 'globe' | 'chain') => void;
}): JSX.Element {
  const illustrationRef = useRef<IllustrationHandle>(null);
  const globeRef = useRef<GlobeHandle>(null);
  const figuresRef = useRef<HTMLDivElement | null>(null);
  const [mainArtReady, setMainArtReady] = useState(false);
  const [locatorReady, setLocatorReady] = useState(false);
  const globeBoxRef = useRef<HTMLDivElement>(null);
  const illustrationBoxRef = useRef<HTMLDivElement | null>(null);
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
  const chainReady = useCallback(() => {
    onReady('chain');
  }, [onReady]);
  useEffect(() => {
    if (!mainArtReady || beat.figure === 'chain') {
      return;
    }
    if (beat.partNodeId === null || locatorReady) {
      onReady('art');
    }
  }, [mainArtReady, locatorReady, beat.figure, beat.partNodeId, onReady]);
  const illustration = (
    <div
      ref={(element) => {
        illustrationBoxRef.current = element;
        element?.setAttribute('inert', '');
      }}
      className={styles['art']}
      aria-hidden="true"
    >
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
          setMainArtReady(true);
        }}
        onLocatorReady={() => {
          setLocatorReady(true);
        }}
      />
    </div>
  );

  if (beat.figure === 'chain' && beat.partNodeId !== null) {
    // The chain takes the whole figure: three levels, drawn large, need the width and not the height.
    return (
      <div
        className={styles['figures']}
        data-figure="chain"
        ref={(element) => {
          figuresRef.current = element;
          element?.setAttribute('inert', '');
        }}
        aria-hidden="true"
      >
        <div className={styles['chain']}>
          <Suspense fallback={null}>
            <ChainDiagram
              bundle={bundle}
              nodeId={beat.partNodeId}
              scale={CHAIN_SCALE}
              depth={CHAIN_DEPTH}
              chips={false}
              onOpenEvidence={() => undefined}
              onReady={chainReady}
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
        ref={(element) => {
          figuresRef.current = element;
          element?.setAttribute('inert', '');
        }}
        aria-hidden="true"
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
    <div
      className={styles['figures']}
      data-figure="art"
      ref={(element) => {
        figuresRef.current = element;
        element?.setAttribute('inert', '');
      }}
      aria-hidden="true"
    >
      {illustration}
    </div>
  );
}

/**
 * The recording: a composition of its own, drawn at the viewport. The title card, the explode, the traced
 * parts' "who makes it" beats, one chain beat, and the closing card, each with one large statement and its
 * basis in one line. A `t` query opens the preview paused at that time; capture keeps the requested frame fixed.
 */
export function RecordView({ bundle, svgUrl }: RecordViewProps): JSX.Element {
  const params = useMemo(() => readRecordParams(window.location.search), []);
  const [aspect, setAspect] = useState<RecordAspect>(params.aspect);
  const [compositionScale, setCompositionScale] = useState(1);
  const recordRef = useRef<HTMLElement | null>(null);
  const [paused, setPaused] = useState(
    () => params.capture || params.t !== null || prefersReducedMotion(),
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      if (query.matches) setPaused(true);
    };
    query.addEventListener('change', change);
    return () => {
      query.removeEventListener('change', change);
    };
  }, []);
  const designSize =
    aspect === '16x9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1350 };
  useLayoutEffect(() => {
    const record = recordRef.current;
    if (record === null) return;
    const measure = () => {
      if (params.capture) {
        setCompositionScale(1);
        return;
      }
      const { width, height } = record.getBoundingClientRect();
      const next = Math.min(1, width / designSize.width, height / designSize.height);
      setCompositionScale((previous) => (Math.abs(previous - next) < 0.001 ? previous : next));
    };
    measure();
    if (params.capture) return;
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => {
        window.removeEventListener('resize', measure);
      };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(record);
    return () => {
      observer.disconnect();
    };
  }, [aspect, designSize.height, designSize.width, params.capture]);
  const steps = useMemo(() => buildJourney(bundle), [bundle]);
  const beats = useMemo(() => recordBeats(bundle, steps), [bundle, steps]);
  const timeline = useMemo(() => buildTimeline(beats), [beats]);
  const focuses = useMemo(
    () => beats.map((beat) => globeOf(bundle, steps, beat)?.focus ?? null),
    [beats, bundle, steps],
  );
  const playing = !params.capture && !paused;
  const [now, setNow] = useRecordClock(
    params.t ?? 0,
    timeline.end,
    playing,
    params.capture,
    params.loop,
  );
  const frame = frameAt(timeline, now, !params.capture && params.loop && playing);
  const beat = frame.beat;
  const camera = cameraAt(focuses, frame.index, frame.local);
  // Each figure reports itself ready under its beat, so a figure of an earlier beat never counts for this one.
  const [ready, setReady] = useState<Record<string, true>>({});
  const onReady = useCallback(
    (beatId: string) => (figure: 'art' | 'globe' | 'chain') => {
      const key = `${beatId}:${figure}`;
      setReady((previous) => (previous[key] === true ? previous : { ...previous, [key]: true }));
    },
    [],
  );
  const beatReady = useMemo(() => onReady(beat.id), [onReady, beat.id]);
  const needsGlobe = beat.figure === 'globe' || beat.figure === 'overview';
  const isReady =
    (beat.figure === 'chain' && ready[`${beat.id}:chain`] === true) ||
    (beat.figure !== 'chain' &&
      ready[`${beat.id}:art`] === true &&
      (!needsGlobe || ready[`${beat.id}:globe`] === true));
  const whoStart = timeline.beats.find((item) => item.kind === 'who')?.start;
  const chainStart = timeline.beats.find((item) => item.kind === 'chain')?.start;
  const closingStart = timeline.beats.find((item) => item.kind === 'closing')?.start;

  return (
    <main
      ref={recordRef}
      id="main"
      tabIndex={-1}
      className={styles['record']}
      data-aspect={aspect}
      data-beat={beat.id}
      data-beat-start={beat.start}
      data-who-start={whoStart}
      data-chain-start={chainStart}
      data-closing-start={closingStart}
      data-end={timeline.end}
      data-record-ready={isReady ? 'true' : 'false'}
    >
      <h1 className={styles['srOnly']}>{bundle.title}</h1>
      {!params.capture && (
        <nav className={styles['toolbar']} aria-label="Recording preview controls">
          <button
            type="button"
            onClick={() => {
              setPaused((value) => !value);
            }}
            aria-label={paused ? 'Play recording' : 'Pause recording'}
          >
            {paused ? 'Play' : 'Pause'}
          </button>
          <label className={styles['scrub']}>
            <span className={styles['srOnly']}>Scrub recording</span>
            <input
              type="range"
              min={0}
              max={Math.round(timeline.end)}
              value={Math.min(now, timeline.end)}
              onChange={(event) => {
                setPaused(true);
                setNow(Number(event.currentTarget.value));
              }}
            />
          </label>
          <label className={styles['aspectControl']}>
            <span className={styles['srOnly']}>Recording aspect ratio</span>
            <select
              value={aspect}
              onChange={(event) => {
                const next = event.currentTarget.value as RecordAspect;
                setAspect(next);
                const url = new URL(window.location.href);
                url.searchParams.set('aspect', next);
                window.history.replaceState(null, '', url);
              }}
            >
              <option value="16x9">16:9</option>
              <option value="4x5">4:5</option>
            </select>
          </label>
          <a href={`${window.location.pathname}${window.location.hash}`}>Back to study</a>
        </nav>
      )}
      {!params.capture && (
        <section className={styles['transcript']} aria-label="Recording transcript">
          {beats.map((item) => (
            <section key={item.id}>
              <h2>{item.eyebrow}</h2>
              <p>{item.statement}</p>
              {item.deck !== null && <p>{item.deck}</p>}
              {item.list.length > 0 && (
                <p>
                  {item.listLabel}: {item.list.join('; ')}
                </p>
              )}
              {item.basis !== null && <p>{item.basis}</p>}
              {item.note !== null && <p>{item.note}</p>}
            </section>
          ))}
        </section>
      )}
      <div
        className={styles['composition']}
        data-composition
        style={
          {
            width: designSize.width * compositionScale,
            height: designSize.height * compositionScale,
            fontSize: `${compositionScale}px`,
            '--record-composition-scale': compositionScale,
          } as CSSProperties
        }
      >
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
            aspect={aspect}
            onReady={beatReady}
          />
          <section className={styles['caption']} aria-hidden={params.capture}>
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
      </div>
    </main>
  );
}
