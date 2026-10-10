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
import type { GlobeHandle, GlobeProjection } from './types';
import {
  arcLayer,
  type ArcDatum,
  borderLayer,
  graticuleLayer,
  labelLayer,
  type LabelDatum,
  LAND_ALTITUDE,
  pointLayer,
  type PathDatum,
  ringLayer,
} from './layers';
import { type Palette, readPalette } from './palette';
import styles from './GlobeScene.module.css';

const FOCUS_ALTITUDE = 1.8;
const DEFAULT_ALTITUDE = 2;
const TRANSITION_MS = 1200;
const AUTO_ROTATE_SPEED = 0.4;
const FALLBACK_SIZE = 480;
const MAX_PIXEL_RATIO = 2;
const CAMERA_NEAR = 2;

const landFeatures = feature(countriesTopology, countriesTopology.objects.countries).features;
const countryBorders = mesh(
  countriesTopology,
  countriesTopology.objects.countries,
  (a, b) => a !== b,
).coordinates;

function geometryOf(datum: object) {
  return (datum as { geometry: { type: string; coordinates: number[] } }).geometry;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const anchorClass = styles.anchor ?? '';
const labelClass = styles.label ?? '';
const impreciseLabelClass = styles.labelImprecise ?? '';

function createLabel(datum: object): HTMLElement {
  const { label, imprecise, lat, lng } = datum as LabelDatum;
  const anchor = document.createElement('div');
  anchor.className = anchorClass;
  anchor.dataset.lat = String(lat);
  anchor.dataset.lng = String(lng);
  const text = document.createElement('span');
  text.className = imprecise ? `${labelClass} ${impreciseLabelClass}` : labelClass;
  text.textContent = label;
  anchor.appendChild(text);
  return anchor;
}

/**
 * Keeps labels from printing over each other. Labels are taken in document order, and a label
 * whose box would overlap one already kept is hidden with visibility, so it still measures.
 */
function hideOverlappingLabels(anchors: Iterable<HTMLElement>): void {
  const kept: DOMRect[] = [];
  for (const anchor of anchors) {
    const text = anchor.firstElementChild as HTMLElement | null;
    if (!text) {
      continue;
    }
    text.style.visibility = 'visible';
    const box = text.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) {
      continue;
    }
    const overlaps = kept.some(
      (other) =>
        box.left < other.right &&
        box.right > other.left &&
        box.top < other.bottom &&
        box.bottom > other.top,
    );
    if (overlaps) {
      text.style.visibility = 'hidden';
    } else {
      kept.push(box);
    }
  }
}

function setLabelVisible(element: HTMLElement, visible: boolean): void {
  element.style.display = visible ? '' : 'none';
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
  onSelectPoint?: ((id: string) => void) | undefined;
  className?: string | undefined;
}

/**
 * The three.js globe. Loaded lazily from GlobeView, so three.js and the country data sit in
 * their own chunk. Styled as a printed plate: flat fills, no lighting, no atmosphere.
 */
const GlobeScene = forwardRef<GlobeHandle, GlobeSceneProps>(function GlobeScene(
  { points, arcs, focus, onSelectPoint, className },
  ref,
) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const stageRef = useRef<HTMLDivElement>(null);
  const limbRef = useRef<SVGCircleElement>(null);
  const sizeRef = useRef<{ width: number; height: number } | null>(null);
  const pointerDownRef = useRef(false);
  const [initialReducedMotion] = useState(prefersReducedMotion);
  const reducedMotionRef = useRef(initialReducedMotion);
  const mountedRef = useRef(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const scene = useScenePalette();
  const { palette } = scene;

  const focusLat = focus?.lat ?? null;
  const focusLon = focus?.lon ?? null;
  const focusAltitude = focus?.altitude ?? FOCUS_ALTITUDE;
  const anyActive = points.some((point) => point.active) || arcs.some((arc) => arc.active);

  const arcData = useMemo<ArcDatum[]>(
    () => arcLayer(arcs, palette, anyActive),
    [arcs, palette, anyActive],
  );
  const pointData = useMemo(
    () => pointLayer(points, palette, anyActive),
    [points, palette, anyActive],
  );
  const fixedPaths = useMemo(
    () => [...graticuleLayer(palette), ...borderLayer(countryBorders, palette.border)],
    [palette],
  );
  const pathData = useMemo<PathDatum[]>(
    () => [...fixedPaths, ...ringLayer(points, palette, anyActive)],
    [fixedPaths, points, palette, anyActive],
  );
  const labelData = useMemo(() => labelLayer(points), [points]);

  const handlePointClick = useCallback(
    (point: object) => {
      onSelectPoint?.((point as { id: string }).id);
    },
    [onSelectPoint],
  );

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
      controls.autoRotate =
        focusLat === null && !reducedMotionRef.current && !pointerDownRef.current;
    }
  }, [focusLat]);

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

  // One-time setup once the globe exists: pixel ratio, zoom limits, rotation speed.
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
  }, []);

  // Frame the globe on the focus, or on the default view. Animated after the first frame.
  useEffect(() => {
    const globe = globeRef.current;
    if (globe === undefined) {
      return;
    }
    if (focusLat === null || focusLon === null) {
      if (!mountedRef.current) {
        globe.pointOfView({ lat: 0, lng: 0, altitude: DEFAULT_ALTITUDE }, 0);
      }
    } else {
      const duration = mountedRef.current && !reducedMotionRef.current ? TRANSITION_MS : 0;
      globe.pointOfView({ lat: focusLat, lng: focusLon, altitude: focusAltitude }, duration);
    }
    mountedRef.current = true;
  }, [focusLat, focusLon, focusAltitude]);

  useEffect(() => {
    syncAutoRotate();
  }, [syncAutoRotate]);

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
    const motion =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const onChange = () => {
      reducedMotionRef.current = motion?.matches ?? false;
      syncAutoRotate();
    };
    motion?.addEventListener('change', onChange);
    return () => motion?.removeEventListener('change', onChange);
  }, [syncAutoRotate]);

  // Per frame: the sphere's silhouette as a hairline (it moves with the camera, so it is
  // redrawn but only touched when its radius changes), and the side each label opens towards.
  useEffect(() => {
    let frame = 0;
    let lastRadius: number | null | undefined;
    const tick = () => {
      const globe = globeRef.current;
      const circle = limbRef.current;
      const size = sizeRef.current;
      if (globe && size) {
        const anchors = stageRef.current?.querySelectorAll<HTMLElement>('[data-lat]') ?? [];
        for (const anchor of anchors) {
          const screen = globe.getScreenCoords(
            Number(anchor.dataset.lat),
            Number(anchor.dataset.lng),
            0,
          );
          const side = screen.x > size.width / 2 ? 'left' : 'right';
          if (anchor.dataset.side !== side) {
            anchor.dataset.side = side;
          }
        }
        hideOverlappingLabels(anchors);
      }
      if (globe && circle && size) {
        const camera = globe.camera() as PerspectiveCamera;
        const radius = silhouetteRadiusPx(
          globe.getGlobeRadius(),
          camera.position.length(),
          focalLengthPx(size.height, camera.fov),
        );
        if (radius !== lastRadius) {
          lastRadius = radius;
          if (radius === null) {
            circle.setAttribute('r', '0');
          } else {
            circle.setAttribute('cx', String(size.width / 2));
            circle.setAttribute('cy', String(size.height / 2));
            circle.setAttribute('r', String(radius));
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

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
        pathsData={pathData}
        pathPoints="points"
        pathPointLat="lat"
        pathPointLng="lng"
        pathPointAlt="alt"
        pathColor="color"
        pathTransitionDuration={0}
        pointsData={pointData}
        pointLat="lat"
        pointLng="lng"
        pointColor="color"
        pointAltitude="altitude"
        pointRadius="radius"
        pointResolution={12}
        pointsTransitionDuration={0}
        onPointClick={handlePointClick}
        arcsData={arcData}
        arcStartLat="startLat"
        arcStartLng="startLng"
        arcEndLat="endLat"
        arcEndLng="endLng"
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
        htmlElementsData={labelData}
        htmlLat="lat"
        htmlLng="lng"
        htmlAltitude={0.012}
        htmlElement={createLabel}
        htmlElementVisibilityModifier={setLabelVisible}
        htmlTransitionDuration={0}
      />
      <svg className={styles.limb} aria-hidden="true" focusable="false">
        <circle ref={limbRef} className={styles.limbRing} r={0} />
      </svg>
    </div>
  );
});

export default GlobeScene;
