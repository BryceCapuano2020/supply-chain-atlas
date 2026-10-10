import {
  Component,
  forwardRef,
  lazy,
  Suspense,
  type ReactNode,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import styles from './GlobeView.module.css';
import { whenIdle } from './idle';
import { supportsWebGL } from './webgl';

import type { GlobeArc, GlobeExit, GlobeFocus, GlobePoint } from './data';
import type { GlobeHandle } from './types';

/**
 * The globe chunk is large, so it is fetched only once the browser is idle after first paint, and at
 * the latest after this many ms. Until then the static list stands in for it.
 */
const GLOBE_IDLE_TIMEOUT_MS = 1200;

const GlobeScene = lazy(() => import('./GlobeScene'));

export interface GlobeViewProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GlobeFocus | null;
  /** Label every near-side place (the overview), not only the active ones. */
  labelAll?: boolean | undefined;
  /** False while the journey is paused by the reader, or under reduced motion: no turning, no flow. */
  motion?: boolean | undefined;
  /** False when the stage is off screen or the tab is hidden. */
  active?: boolean | undefined;
  /** The tag for a possible path that runs off the limb, when the purchase place is out of view. */
  exit?: GlobeExit | null | undefined;
  /** Accessible name of the figure: what the globe shows for the current step, in words. */
  label?: string | undefined;
  onSelectPoint?: ((id: string) => void) | undefined;
  /** How many active places are left without a label on screen. */
  onUnlabelled?: ((count: number) => void) | undefined;
  className?: string | undefined;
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
 * The places and routes as text. It is the fallback when there is no WebGL, when the context is
 * lost and while the globe loads. Beside the globe it stays for screen readers, as plain text.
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

/** Shows the fallback if the globe chunk fails to load or the globe throws while mounting. */
class GlobeBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error('The globe failed to render', error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The product's places and supply routes on a 3D globe, drawn as a printed plate. Falls back to
 * a styled list where WebGL is unavailable, and when the browser drops the WebGL context; the
 * same list is shown to screen readers beside the globe.
 */
export const GlobeView = forwardRef<GlobeHandle, GlobeViewProps>(function GlobeView(
  {
    points,
    arcs,
    focus,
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
  const [webgl] = useState(() => supportsWebGL());
  const [contextLost, setContextLost] = useState(false);
  const [sceneWanted, setSceneWanted] = useState(false);

  useEffect(
    () =>
      whenIdle(() => {
        setSceneWanted(true);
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

  const fallback = (
    <PlaceList points={points} arcs={arcs} onSelectPoint={onSelectPoint} variant="visible" />
  );

  return (
    <figure
      className={className ? `${styles['plate']} ${className}` : styles['plate']}
      aria-label={label}
    >
      {webgl ? (
        <GlobeBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            {contextLost && fallback}
            {sceneWanted && (
              <div hidden={contextLost} className={styles['scene']}>
                <GlobeScene
                  ref={sceneRef}
                  points={points}
                  arcs={arcs}
                  focus={focus}
                  labelAll={labelAll === true}
                  motion={motion}
                  active={active}
                  exit={exit}
                  onUnlabelled={onUnlabelled}
                  onSelectPoint={onSelectPoint}
                  onContextLost={() => {
                    setContextLost(true);
                  }}
                  onContextRestored={() => {
                    setContextLost(false);
                  }}
                />
              </div>
            )}
            <PlaceList points={points} arcs={arcs} onSelectPoint={undefined} variant="hidden" />
          </Suspense>
        </GlobeBoundary>
      ) : (
        fallback
      )}
    </figure>
  );
});
