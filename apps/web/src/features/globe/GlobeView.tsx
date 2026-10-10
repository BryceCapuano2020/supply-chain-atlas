import {
  Component,
  forwardRef,
  lazy,
  Suspense,
  type ReactNode,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { GlobeArc, GlobePoint } from './data';
import { supportsWebGL } from './webgl';
import type { GlobeHandle } from './types';
import styles from './GlobeView.module.css';

const GlobeScene = lazy(() => import('./GlobeScene'));

export interface GlobeViewProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: { lat: number; lon: number } | null;
  onSelectPoint?: ((id: string) => void) | undefined;
  className?: string | undefined;
}

const TIER_WORD = { cited: 'Cited', probable: 'Probable' } as const;
const PRECISION_WORD: Record<string, string> = {
  site: 'Site',
  city: 'City',
  region: 'Region',
  country: 'Country',
};

function coordinateKey(lat: number, lon: number): string {
  return `${lat},${lon}`;
}

function formatCoordinates(lat: number, lon: number): string {
  return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
}

interface PlaceListProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  onSelectPoint: ((id: string) => void) | undefined;
  variant: 'visible' | 'hidden';
}

/**
 * The places and routes as text. It is the fallback when there is no WebGL, and while the globe
 * loads. With the globe showing, the same list stays for screen readers.
 */
function PlaceList({ points, arcs, onSelectPoint, variant }: PlaceListProps) {
  const labels = new Map(points.map((point) => [coordinateKey(point.lat, point.lon), point.label]));
  const nameAt = (lat: number, lon: number) =>
    labels.get(coordinateKey(lat, lon)) ?? formatCoordinates(lat, lon);

  return (
    <section
      className={variant === 'visible' ? styles.fallback : styles.srOnly}
      aria-label="Places and routes on the globe"
    >
      <p className={styles.kicker}>Places</p>
      {points.length === 0 ? (
        <p className={styles.empty}>No places are recorded for this product yet.</p>
      ) : (
        <ol className={styles.places}>
          {points.map((point) => (
            <li key={point.id} className={styles.place}>
              {onSelectPoint ? (
                <button
                  type="button"
                  className={styles.placeButton}
                  onClick={() => onSelectPoint(point.id)}
                >
                  {point.label}
                </button>
              ) : (
                <span className={styles.placeName}>{point.label}</span>
              )}
              <span className={styles.meta}>
                {PRECISION_WORD[point.precision] ?? point.precision} · {TIER_WORD[point.tier]}
              </span>
            </li>
          ))}
        </ol>
      )}
      {arcs.length > 0 && (
        <>
          <p className={styles.kicker}>Routes</p>
          <ul className={styles.routes}>
            {arcs.map((arc) => (
              <li key={arc.id} className={styles.route}>
                <span>
                  {nameAt(arc.from.lat, arc.from.lon)} to {nameAt(arc.to.lat, arc.to.lon)}
                </span>
                <span className={styles.meta}>{TIER_WORD[arc.tier]}</span>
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

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The product's places and supply routes on a 3D globe, drawn as a printed plate. Falls back to
 * a styled list where WebGL is unavailable, and shows the same list to screen readers.
 */
export const GlobeView = forwardRef<GlobeHandle, GlobeViewProps>(function GlobeView(
  { points, arcs, focus, onSelectPoint, className },
  ref,
) {
  const sceneRef = useRef<GlobeHandle | null>(null);
  const [webgl] = useState(() => supportsWebGL());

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
    <figure className={className ? `${styles.plate} ${className}` : styles.plate}>
      {webgl ? (
        <GlobeBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            <GlobeScene
              ref={sceneRef}
              points={points}
              arcs={arcs}
              focus={focus}
              onSelectPoint={onSelectPoint}
            />
            <PlaceList points={points} arcs={arcs} onSelectPoint={onSelectPoint} variant="hidden" />
          </Suspense>
        </GlobeBoundary>
      ) : (
        fallback
      )}
      <figcaption className={styles.legend}>
        Solid orange: cited. Dashed: probable, typical for the industry and not confirmed for this
        product.
      </figcaption>
    </figure>
  );
});
