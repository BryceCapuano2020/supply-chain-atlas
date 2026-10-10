import {
  forwardRef,
  lazy,
  Suspense,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import styles from './GlobeView.module.css';
import { whenIdle } from './idle';

import type { GlobeArc, GlobeExit, GlobeFocus, GlobePoint } from './data';
import type { GlobeHandle } from './types';

/**
 * The canvas chunk is fetched once the browser is idle after first paint, and at the latest after this
 * many ms. Until then the list of places stands in for the globe.
 */
const GLOBE_IDLE_TIMEOUT_MS = 1200;

const GlobeCanvas = lazy(() => import('./GlobeCanvas'));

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
const PRECISION_WORD: Record<string, string> = {
  site: 'Site',
  city: 'City',
  region: 'Region',
  country: 'Country',
};

interface PlaceListProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  onSelectPoint: ((id: string) => void) | undefined;
  /** The visible list is the fallback, with buttons a keyboard can use. The hidden one is text. */
  variant: 'visible' | 'hidden';
}

function coordinateKey(lat: number, lon: number): string {
  return `${lat},${lon}`;
}

/**
 * The places and routes as text. It is the fallback when the browser has no canvas and while the globe
 * loads. Beside the globe it stays for screen readers, as plain text.
 */
function PlaceList({ points, arcs, onSelectPoint, variant }: PlaceListProps) {
  const labels = new Map(points.map((point) => [coordinateKey(point.lat, point.lon), point.label]));
  const nameAt = (lat: number, lon: number) => labels.get(coordinateKey(lat, lon)) ?? '';
  const interactive = variant === 'visible' && onSelectPoint !== undefined;

  return (
    <section
      className={variant === 'visible' ? styles['fallback'] : styles['srOnly']}
      aria-label="Places and routes on the globe"
    >
      <p className={styles['kicker']}>Places</p>
      {points.length === 0 ? (
        <p className={styles['empty']}>No places are recorded for this product yet.</p>
      ) : (
        <ol className={styles['places']}>
          {points.map((point) => {
            const meta = [
              PRECISION_WORD[point.precision] ?? point.precision,
              point.role === 'context' ? 'Context' : point.role === 'site' ? 'Company site' : null,
              point.km !== null && point.role !== 'purchase'
                ? `${point.km.toLocaleString('en-US')} km from the shop, straight line`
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
                    onClick={() => {
                      onSelectPoint(point.id);
                    }}
                  >
                    {point.label}
                  </button>
                ) : (
                  <span className={styles['placeName']}>{point.label}</span>
                )}
                <span className={styles['meta']}>{meta}</span>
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
    className,
  },
  ref,
) {
  const sceneRef = useRef<GlobeHandle | null>(null);
  const [supported] = useState(canvasSupported);
  const [canvasWanted, setCanvasWanted] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);

  useEffect(
    () =>
      whenIdle(() => {
        setCanvasWanted(true);
      }, GLOBE_IDLE_TIMEOUT_MS),
    [],
  );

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
  const showCanvas = supported && canvasReady;

  return (
    <figure
      className={className ? `${styles['plate']} ${className}` : styles['plate']}
      aria-label={label}
    >
      {supported && canvasWanted && (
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
              }}
              className={undefined}
            />
          </div>
        </Suspense>
      )}
      {showCanvas ? (
        <PlaceList points={points} arcs={arcs} onSelectPoint={undefined} variant="hidden" />
      ) : (
        list
      )}
    </figure>
  );
});
