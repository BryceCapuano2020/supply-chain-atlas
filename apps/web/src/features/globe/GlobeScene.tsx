import {
  type CSSProperties,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import Globe, { type GlobeMethods } from 'react-globe.gl';
import { MeshBasicMaterial } from 'three';
import type { PerspectiveCamera } from 'three';
import { feature, mesh } from 'topojson-client';
import countriesTopology from 'world-atlas/countries-110m.json';
import type { GlobeArc, GlobeFocus, GlobePoint } from './data';
import { focalLengthPx, silhouetteRadiusPx } from './geo';
import { labelPriority, layoutLabels, type LabelCandidate } from './labels';
import { arcLayer, borderLayer, graticuleLayer, LAND_ALTITUDE } from './layers';
import { type Palette, readPalette } from './palette';
import { watchContextLoss } from './loss';
import type { GlobeHandle, GlobeProjection } from './types';
import styles from './GlobeScene.module.css';

/** Camera distance in globe radii. Close enough that the sphere fills its plate. */
const FOCUS_ALTITUDE = 1.5;
const DEFAULT_ALTITUDE = 1.5;
/** The whole globe, turned to Asia, before it starts to turn. Both sides of the Pacific come round. */
const DEFAULT_VIEW = { lat: 12, lng: 100 } as const;
const TRANSITION_MS = 700;
const AUTO_ROTATE_SPEED = 0.35;
const FALLBACK_SIZE = 480;
const MAX_PIXEL_RATIO = 2;
const CAMERA_NEAR = 2;
const PRECISION_RANK: Record<string, number> = { site: 0, city: 1, region: 2, country: 3 };
const UNRANKED = 4;

const landFeatures = feature(countriesTopology, countriesTopology.objects.countries).features;
const countryBorders = mesh(
  countriesTopology,
  countriesTopology.objects.countries,
  (a, b) => a !== b,
).coordinates;

function geometryOf(datum: object) {
  return (datum as { geometry: { type: string; coordinates: number[] } }).geometry;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function projectToScreen(globe: GlobeMethods, lat: number, lon: number): GlobeProjection {
  const center = globe.getCoords(lat, lon, 0);
  const camera = globe.camera().position;
  const radius = globe.getGlobeRadius();
  const dot = camera.x * center.x + camera.y * center.y + camera.z * center.z;
  const visible = dot > radius * radius;
  const facing = dot / (Math.hypot(camera.x, camera.y, camera.z) * Math.max(radius, 1e-9));
  const screen = globe.getScreenCoords(lat, lon, 0);
  return { x: screen.x, y: screen.y, visible, facing: Math.max(-1, Math.min(1, facing)) };
}

function clampedPixelRatio(): number {
  return Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
}

/**
 * How a mark is drawn. Candidate sites (E1) are hollow rings, industry totals are large soft rings,
 * context places are small grey rings, and the purchase place is a diamond (E2).
 */
type MarkKind = 'purchase' | 'site' | 'industry' | 'context' | 'active' | 'place';

function markerKind(point: GlobePoint): MarkKind {
  if (point.purchase) {
    return 'purchase';
  }
  if (point.role === 'industry') {
    return 'industry';
  }
  if (point.role === 'context') {
    return 'context';
  }
  if (point.site) {
    return 'site';
  }
  return point.active ? 'active' : 'place';
}

const MARKER_CLASS: Record<MarkKind, string | undefined> = {
  purchase: styles.markerPurchase,
  site: styles.markerSite,
  industry: styles.markerIndustry,
  context: styles.markerContext,
  active: styles.markerActive,
  place: styles.markerPlace,
};

interface ScenePalette {
  palette: Palette;
  sea: MeshBasicMaterial;
  land: MeshBasicMaterial;
}

function useScenePalette(): ScenePalette {
  const [value] = useState(() => {
    const palette = readPalette();
    return {
      palette,
      sea: new MeshBasicMaterial({ color: palette.sea }),
      land: new MeshBasicMaterial({ color: palette.land }),
    };
  });
  useEffect(
    () => () => {
      value.sea.dispose();
      value.land.dispose();
    },
    [value],
  );
  return value;
}

export interface GlobeSceneProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GlobeFocus | null;
  /** Label every near-side place, not only the active ones (the overview). */
  labelAll?: boolean;
  /** False while the journey is paused by the reader: the globe stops turning and the arcs stop flowing. */
  motion?: boolean;
  /** False when the stage is off screen or the tab is hidden: the render loop pauses. */
  active?: boolean;
  onSelectPoint?: ((id: string) => void) | undefined;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  className?: string | undefined;
}

/**
 * The three.js globe. Loaded lazily from GlobeView, so three.js and the country data sit in
 * their own chunk. Styled as a printed plate: flat fills, no lighting, no atmosphere.
 *
 * Place marks and labels are an overlay of DOM elements, placed every frame from the globe's own
 * projection. A place on the far side is never marked or labelled, and labels are laid out so
 * none overlaps another, the limb or the frame. Each frame writes only the values that changed.
 */
const GlobeScene = forwardRef<GlobeHandle, GlobeSceneProps>(function GlobeScene(
  {
    points,
    arcs,
    focus,
    labelAll = false,
    motion = true,
    active = true,
    onSelectPoint,
    onContextLost,
    onContextRestored,
    className,
  },
  ref,
) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const limbRef = useRef<SVGCircleElement>(null);
  const sizeRef = useRef<{ width: number; height: number } | null>(null);
  const pointerDownRef = useRef(false);
  const [reduced, setReduced] = useState(prefersReducedMotion);
  const mountedRef = useRef(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const scene = useScenePalette();
  const { palette } = scene;
  // Turning and flowing both stop when the reader has paused the journey or asked for less motion.
  const moving = motion && !reduced;

  const focusLat = focus?.lat ?? null;
  const focusLon = focus?.lon ?? null;
  const focusAltitude = focus?.altitude ?? FOCUS_ALTITUDE;
  const anyActive = points.some((point) => point.active) || arcs.some((arc) => arc.active);

  const arcData = useMemo(
    () => arcLayer(arcs, palette, anyActive, moving),
    [arcs, palette, anyActive, moving],
  );
  const fixedPaths = useMemo(
    () => [...graticuleLayer(palette), ...borderLayer(countryBorders, palette.border)],
    [palette],
  );

  // The overlay reads the latest points and label mode each frame without restarting the loop.
  const latestRef = useRef({ points, labelAll });
  useEffect(() => {
    latestRef.current = { points, labelAll };
  }, [points, labelAll]);

  useImperativeHandle(
    ref,
    () => ({
      project(lat: number, lon: number) {
        const globe = globeRef.current;
        return globe ? projectToScreen(globe, lat, lon) : null;
      },
    }),
    [],
  );

  const syncAutoRotate = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (controls) {
      controls.autoRotate = focusLat === null && moving && !pointerDownRef.current;
    }
  }, [focusLat, moving]);

  // Measure the stage so the globe always matches its container.
  useEffect(() => {
    const element = stageRef.current;
    if (element === null) {
      return;
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const next = { width: Math.round(width), height: Math.round(height) };
      if (next.width <= 0 || next.height <= 0) {
        return;
      }
      const current = sizeRef.current;
      if (current?.width === next.width && current.height === next.height) {
        return;
      }
      sizeRef.current = next;
      setSize(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // One-time setup once the globe exists: pixel ratio, zoom limits, rotation speed, context loss.
  useEffect(() => {
    const globe = globeRef.current;
    if (globe === undefined) {
      return;
    }
    globe.renderer().setPixelRatio(clampedPixelRatio());
    const radius = globe.getGlobeRadius();
    // globe.gl uses a 0.05 near plane, which leaves too little depth precision for flat fills
    // that sit a fraction of a unit above the sphere. Nothing is ever this close to the camera.
    const camera = globe.camera() as PerspectiveCamera;
    camera.near = CAMERA_NEAR;
    camera.updateProjectionMatrix();
    const controls = globe.controls();
    controls.zoomToCursor = false;
    controls.minDistance = radius * (1 + 0.6);
    controls.maxDistance = radius * (1 + 2.4);
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    return watchContextLoss(globe.renderer().domElement, {
      onLost: () => onContextLost?.(),
      onRestored: () => onContextRestored?.(),
    });
    // The handlers are read when the context changes, so the watch is set up once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Frame the globe on the focus, or on the default view. Animated after the first frame.
  useEffect(() => {
    const globe = globeRef.current;
    if (globe === undefined) {
      return;
    }
    if (focusLat === null || focusLon === null) {
      if (!mountedRef.current) {
        globe.pointOfView({ ...DEFAULT_VIEW, altitude: DEFAULT_ALTITUDE }, 0);
      } else {
        // Leaving a focus: ease back to the whole globe, keeping the turn where it is.
        const current = globe.pointOfView();
        const duration = moving ? TRANSITION_MS : 0;
        globe.pointOfView(
          { lat: current.lat, lng: current.lng, altitude: DEFAULT_ALTITUDE },
          duration,
        );
      }
    } else {
      const duration = mountedRef.current && moving ? TRANSITION_MS : 0;
      globe.pointOfView({ lat: focusLat, lng: focusLon, altitude: focusAltitude }, duration);
    }
    mountedRef.current = true;
    // `moving` only decides how long the move takes, so a change to it does not move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLat, focusLon, focusAltitude]);

  useEffect(() => {
    syncAutoRotate();
  }, [syncAutoRotate]);

  // The render loop runs only while the stage is on screen and the tab is visible.
  useEffect(() => {
    const globe = globeRef.current;
    if (globe === undefined) {
      return;
    }
    if (active) {
      globe.resumeAnimation();
    } else {
      globe.pauseAnimation();
    }
  }, [active]);

  // Gentle rotation only when nothing is focused. Paused while the pointer is down.
  useEffect(() => {
    const release = () => {
      pointerDownRef.current = false;
      syncAutoRotate();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [syncAutoRotate]);

  useEffect(() => {
    const motionQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_MOTION_QUERY) : null;
    const onChange = () => setReduced(motionQuery?.matches ?? false);
    motionQuery?.addEventListener('change', onChange);
    return () => motionQuery?.removeEventListener('change', onChange);
  }, []);

  // Per frame, only while active: the limb, the marks and the labels. Reads first, then writes.
  // Each value is written only when it differs from the last frame.
  useEffect(() => {
    if (!active) {
      return;
    }
    let frame = 0;
    let lastRadius: number | null | undefined;
    const written = new Map<string, string>();
    const sizes = new Map<string, { caption: string; width: number; height: number }>();
    const write = (
      element: HTMLElement | SVGElement,
      key: string,
      property: string,
      value: string,
    ) => {
      const cacheKey = `${key}\u0000${property}`;
      if (written.get(cacheKey) === value) {
        return;
      }
      written.set(cacheKey, value);
      if (property === 'display') {
        (element as HTMLElement).style.display = value;
      } else if (property === 'transform') {
        (element as HTMLElement).style.transform = value;
      }
    };
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const globe = globeRef.current;
      const size = sizeRef.current;
      const overlay = overlayRef.current;
      if (!globe || !size) {
        return;
      }
      // Reads: the camera, the limb, and every mark's projection.
      const camera = globe.camera() as PerspectiveCamera;
      const radius = silhouetteRadiusPx(
        globe.getGlobeRadius(),
        camera.position.length(),
        focalLengthPx(size.height, camera.fov),
      );
      const { points: current, labelAll: all } = latestRef.current;
      const projected = current.map((point) => ({
        point,
        screen: projectToScreen(globe, point.lat, point.lon),
      }));
      const labels = new Map<string, HTMLElement>();
      overlay?.querySelectorAll<HTMLElement>('[data-label]').forEach((element) => {
        if (element.dataset.label) {
          labels.set(element.dataset.label, element);
        }
      });

      // Writes: the limb first.
      const circle = limbRef.current;
      if (circle && radius !== lastRadius) {
        lastRadius = radius;
        if (radius === null) {
          circle.setAttribute('r', '0');
        } else {
          circle.setAttribute('cx', String(size.width / 2));
          circle.setAttribute('cy', String(size.height / 2));
          circle.setAttribute('r', String(radius));
        }
      }
      if (!overlay) {
        return;
      }

      // Labels must be shown to be measured. Sizes are measured once per caption and then kept.
      const candidates: LabelCandidate[] = [];
      for (const { point, screen } of projected) {
        const element = labels.get(point.id);
        if (!element || !screen.visible) {
          continue;
        }
        if (!(point.active || point.purchase || point.role === 'industry' || all)) {
          continue;
        }
        let known = sizes.get(point.id);
        if (known === undefined || known.caption !== point.caption) {
          write(element, `label:${point.id}`, 'display', '');
          known = {
            caption: point.caption,
            width: element.offsetWidth,
            height: element.offsetHeight,
          };
          sizes.set(point.id, known);
        }
        candidates.push({
          id: point.id,
          x: screen.x,
          y: screen.y,
          width: known.width,
          height: known.height,
          priority: labelPriority({
            active: point.active || point.purchase === true,
            cited: point.tier === 'cited',
            precisionRank: PRECISION_RANK[point.precision] ?? UNRANKED,
          }),
        });
      }
      const placed = layoutLabels(
        candidates,
        { width: size.width, height: size.height },
        radius === null ? null : { cx: size.width / 2, cy: size.height / 2, r: radius },
      );

      for (const { point, screen } of projected) {
        const marker = overlay.querySelector<HTMLElement>(`[data-marker="${point.id}"]`);
        if (marker) {
          write(marker, `marker:${point.id}`, 'display', screen.visible ? '' : 'none');
          write(
            marker,
            `marker:${point.id}`,
            'transform',
            `translate(${screen.x.toFixed(1)}px, ${screen.y.toFixed(1)}px)`,
          );
        }
        const element = labels.get(point.id);
        if (!element) {
          continue;
        }
        const spot = placed.get(point.id);
        if (!spot) {
          write(element, `label:${point.id}`, 'display', 'none');
          continue;
        }
        write(element, `label:${point.id}`, 'display', '');
        write(
          element,
          `label:${point.id}`,
          'transform',
          `translate(${spot.left.toFixed(1)}px, ${spot.top.toFixed(1)}px)`,
        );
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const width = size?.width ?? FALLBACK_SIZE;
  const height = size?.height ?? FALLBACK_SIZE;
  const stageStyle: CSSProperties = { opacity: size ? 1 : 0 };

  return (
    <div
      ref={stageRef}
      className={className ? `${styles.stage} ${className}` : styles.stage}
      style={stageStyle}
      onPointerDown={() => {
        pointerDownRef.current = true;
        syncAutoRotate();
      }}
    >
      <Globe
        ref={globeRef}
        width={width}
        height={height}
        backgroundColor="rgba(0, 0, 0, 0)"
        showGlobe
        showGraticules={false}
        showAtmosphere={false}
        globeMaterial={scene.sea}
        polygonsData={landFeatures}
        polygonGeoJsonGeometry={geometryOf}
        polygonCapMaterial={scene.land}
        polygonSideMaterial={scene.land}
        polygonAltitude={LAND_ALTITUDE}
        polygonsTransitionDuration={0}
        pathsData={fixedPaths}
        pathPoints="points"
        pathPointLat="lat"
        pathPointLng="lng"
        pathPointAlt="alt"
        pathColor="color"
        pathTransitionDuration={0}
        arcsData={arcData}
        arcStartLat="startLat"
        arcStartLng="startLng"
        arcEndLat="endLat"
        arcEndLng="endLng"
        arcAltitude="altitude"
        arcColor="color"
        arcStroke="stroke"
        arcDashLength="dashLength"
        arcDashGap="dashGap"
        arcDashInitialGap="dashInitialGap"
        arcDashAnimateTime="dashAnimateTime"
        arcAltitudeAutoScale={0.12}
        arcCurveResolution={64}
        arcCircularResolution={8}
        arcsTransitionDuration={0}
      />
      <div ref={overlayRef} className={styles.overlay}>
        {points.map((point) => {
          const kind = markerKind(point);
          const dimmed =
            anyActive && !point.active && !point.site && !point.purchase && kind !== 'industry';
          const classes = [MARKER_CLASS[kind], dimmed ? styles.dimmed : '']
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={`marker:${point.id}`}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              data-marker={point.id}
              className={classes}
              onClick={() => onSelectPoint?.(point.id)}
            />
          );
        })}
        {points.map((point) => (
          <span
            key={`label:${point.id}`}
            data-label={point.id}
            aria-hidden="true"
            className={point.active || point.purchase ? styles.labelActive : styles.label}
            style={{ display: 'none' }}
          >
            {point.caption}
          </span>
        ))}
      </div>
      <svg className={styles.limb} aria-hidden="true" focusable="false">
        <circle ref={limbRef} className={styles.limbRing} r={0} />
      </svg>
    </div>
  );
});

export default GlobeScene;
