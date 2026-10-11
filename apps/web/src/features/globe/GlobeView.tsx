import {
  Component,
  forwardRef,
  lazy,
  Suspense,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import styles from './GlobeView.module.css';
import { whenIdle } from './idle';
import { retryLoad } from './retry';

import type { GlobeArc, GlobeExit, GlobeFocus, GlobePoint } from './data';
import type { GlobeTween } from './renderer';
import type { GlobeHandle } from './types';

/**
 * The canvas chunk is fetched once the browser is idle after first paint, and at the latest after this
 * many ms. Until then the list of places stands in for the globe.
 */
const GLOBE_IDLE_TIMEOUT_MS = 1200;
/** The chunk is asked for twice at most: a failed fetch, for example after a redeploy, is retried once. */
const GLOBE_CHUNK_ATTEMPTS = 2;
const GLOBE_CHUNK_BACKOFF_MS = 400;

const GlobeCanvas = lazy(() =>
  retryLoad(() => import('./GlobeCanvas'), GLOBE_CHUNK_ATTEMPTS, GLOBE_CHUNK_BACKOFF_MS),
);

interface CanvasBoundaryProps {
  /** What stands in for the globe when its canvas cannot be drawn: the list of places. */
  fallback: ReactNode;
  children: ReactNode;
  /** Told when the canvas fails, so the page can say so once. */
  onFail?: (() => void) | undefined;
}

interface CanvasBoundaryState {
  failed: boolean;
}

/**
 * Catches a failed canvas chunk or a draw error, and shows the list of places in its place. The rest of the
 * item page is unaffected: the failure is confined to the plate.
 */
export class CanvasBoundary extends Component<CanvasBoundaryProps, CanvasBoundaryState> {
  override state: CanvasBoundaryState = { failed: false };

  static getDerivedStateFromError(): CanvasBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.props.onFail?.();
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export interface GlobeViewProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GlobeFocus | null;
  /** The overview: every place is a quiet dot, and only the cluster names are labelled. */
  overview?: boolean | undefined;
  /** Label every place on the near side with its name, not only the active ones. */
  labelAll?: boolean | undefined;
  /** False while the journey is paused by the reader, or under reduced motion: no turning, no flow. */
  motion?: boolean | undefined;
  /** False when the stage is off screen or the tab is hidden. */
  active?: boolean | undefined;
  /** The tag for a possible path that leaves the plate, when the purchase place is out of view. */
  exit?: GlobeExit | null | undefined;
  /** Accessible name of the figure: what the globe shows for the current step, in words. */
  label?: string | undefined;
  onSelectPoint?: ((id: string) => void) | undefined;
  /** How many active places are left without a label on screen. */
  onUnlabelled?: ((count: number) => void) | undefined;
  /** Loads the canvas at once, not after the browser is idle. The recording uses it, so a frame is complete. */
  eager?: boolean | undefined;
  /** Called once the canvas has drawn its first frame of the plate. */
  onReady?: (() => void) | undefined;
  /** The recording's larger, simpler globe: larger labels, and the canvas's marks as in the record. */
  record?: boolean | undefined;
  /** The recording's camera: the view travels from `from` to the focus, a pure function of its progress. */
  tween?: GlobeTween | null | undefined;
  className?: string | undefined;
}

/** Whether this browser can give a 2D context to a canvas. Without one, the list is the globe. */
function canvasSupported(): boolean {
  try {
    return document.createElement('canvas').getContext('2d') !== null;
  } catch {
    return false;
  }
}

const TIER_WORD = { cited: 'Cited', probable: 'Probable' } as const;

/** What a place is, in words, for the text version of the globe. */
export function placeKindWords(point: GlobePoint): string {
  switch (point.role) {
    case 'purchase':
      return "Sold here (owner's account)";
    case 'company':
      return 'Company address, not a site';
    case 'industry':
      return 'Industry data, a country total';
    case 'context':
      return 'Context record, not a supply link';
    case 'site':
      return point.site === true ? 'Candidate site' : 'Facility, not a candidate for this part';
    default:
      return 'Located place';
  }
}

interface PlaceListProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  onSelectPoint: ((id: string) => void) | undefined;
  /**
   * The visible list is the fallback when there is no canvas. The hidden one is the globe's text beside
   * the canvas: it is read by screen readers, and each place is a button a keyboard reaches.
   */
  variant: 'visible' | 'hidden';
}

function coordinateKey(lat: number, lon: number): string {
  return `${lat},${lon}`;
}

/**
 * The places and routes as text. It is the fallback when the browser has no canvas and while the globe
 * loads, and beside the canvas it is the globe's text: every place, its kind in words, its distance from
 * the shop, and its tier. Each place is a button that selects it and opens its evidence.
 */
function PlaceList({ points, arcs, onSelectPoint, variant }: PlaceListProps) {
  const labels = new Map(points.map((point) => [coordinateKey(point.lat, point.lon), point.label]));
  const nameAt = (lat: number, lon: number) => labels.get(coordinateKey(lat, lon)) ?? '';
  const interactive = onSelectPoint !== undefined;

  return (
    <section
      className={variant === 'visible' ? styles['fallback'] : styles['srOnly']}
      aria-label="Places on the globe"
    >
      <p className={styles['kicker']}>Places</p>
      {points.length === 0 ? (
        <p className={styles['empty']}>No places are recorded for this step.</p>
      ) : (
        <ol className={styles['places']}>
          {points.map((point) => {
            const meta = [
              placeKindWords(point),
              point.km !== null && point.role !== 'purchase'
                ? `${point.km.toLocaleString('en-US')} km straight line from the shop`
                : null,
              point.tier === 'cited' || point.role === 'context' ? null : TIER_WORD[point.tier],
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={point.id} className={styles['place']}>
                {interactive ? (
                  <button
                    type="button"
                    className={styles['placeButton']}
                    aria-describedby={`${point.id}-meta`}
                    onClick={() => {
                      onSelectPoint(point.id);
                    }}
                  >
                    {point.label}
                  </button>
                ) : (
                  <span className={styles['placeName']}>{point.label}</span>
                )}
                <span id={`${point.id}-meta`} className={styles['meta']}>
                  {meta}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {arcs.length > 0 && (
        <>
          <p className={styles['kicker']}>Routes</p>
          <ul className={styles['routes']}>
            {arcs.map((arc) => (
              <li key={arc.id} className={styles['route']}>
                <span>
                  {nameAt(arc.from.lat, arc.from.lon)} to {nameAt(arc.to.lat, arc.to.lon)}
                </span>
                <span className={styles['meta']}>
                  {arc.kind === 'possible'
                    ? 'Possible path, not a recorded shipment'
                    : TIER_WORD[arc.tier]}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * The product's places and supply routes on a globe, drawn as a printed plate on a 2D canvas. Falls
 * back to a styled list where the browser has no canvas; the same list is read by screen readers
 * beside the globe, so the globe's content is never only in the picture.
 */
export const GlobeView = forwardRef<GlobeHandle, GlobeViewProps>(function GlobeView(
  {
    points,
    arcs,
    focus,
    overview = false,
    labelAll,
    motion = true,
    active = true,
    exit = null,
    label,
    onSelectPoint,
    onUnlabelled,
    eager = false,
    onReady,
    record = false,
    tween = null,
    className,
  },
  ref,
) {
  const sceneRef = useRef<GlobeHandle | null>(null);
  const [supported] = useState(canvasSupported);
  const [canvasWanted, setCanvasWanted] = useState(eager);
  const [canvasReady, setCanvasReady] = useState(false);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const readyRef = useRef(onReady);

  useEffect(() => {
    readyRef.current = onReady;
  });

  useEffect(() => {
    if (eager) {
      return undefined;
    }
    return whenIdle(() => {
      setCanvasWanted(true);
    }, GLOBE_IDLE_TIMEOUT_MS);
  }, [eager]);

  useImperativeHandle(
    ref,
    () => ({
      project: (lat: number, lon: number) => sceneRef.current?.project(lat, lon) ?? null,
    }),
    [],
  );

  const list = (
    <PlaceList points={points} arcs={arcs} onSelectPoint={onSelectPoint} variant="visible" />
  );
  const showCanvas = supported && canvasReady && !canvasFailed;
  const textList = record ? null : (
    <details className={styles['siteDisclosure']}>
      <summary>Sites and places · {points.length}</summary>
      <PlaceList points={points} arcs={arcs} onSelectPoint={onSelectPoint} variant="visible" />
    </details>
  );

  return (
    <figure
      className={className ? `${styles['plate']} ${className}` : styles['plate']}
      aria-label={label}
      data-fit={focus === null ? 'sphere' : (focus.fit ?? 'fill')}
    >
      {supported && canvasWanted && !canvasFailed && (
        <CanvasBoundary
          fallback={null}
          onFail={() => {
            setCanvasFailed(true);
          }}
        >
          <Suspense fallback={null}>
            <div className={styles['scene']}>
              <GlobeCanvas
                ref={sceneRef}
                points={points}
                arcs={arcs}
                focus={focus}
                overview={overview}
                labelAll={labelAll === true}
                motion={motion}
                active={active}
                exit={exit}
                onUnlabelled={onUnlabelled}
                onSelectPoint={onSelectPoint}
                onReady={() => {
                  setCanvasReady(true);
                  readyRef.current?.();
                }}
                record={record}
                tween={tween}
                className={undefined}
              />
            </div>
          </Suspense>
        </CanvasBoundary>
      )}
      {showCanvas ? textList : list}
    </figure>
  );
});
