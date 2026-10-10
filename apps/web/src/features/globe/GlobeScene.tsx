import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type CSSProperties,
} from 'react';
import Globe, { type GlobeMethods } from 'react-globe.gl';
import { feature, mesh } from 'topojson-client';
import countriesTopology from 'world-atlas/countries-110m.json';

import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

import { MIN_ALTITUDE } from './framing';
import styles from './GlobeScene.module.css';
import { arcLayer, borderLayer, graticuleLayer, LAND_ALTITUDE } from './layers';
import { createOverlay, type Overlay } from './overlay';
import { fitLens, projectToScreen } from './projection';
import { useGlobeCamera } from './useGlobeCamera';
import { useScenePalette } from './useScenePalette';
import { useStageSize } from './useStageSize';

import type { GlobeArc, GlobeExit, GlobeFocus, GlobePoint } from './data';
import type { GlobeHandle } from './types';

const FALLBACK_SIZE = 480;

const landFeatures = feature(countriesTopology, countriesTopology.objects.countries).features;
const countryBorders = mesh(
  countriesTopology,
  countriesTopology.objects.countries,
  (a, b) => a !== b,
).coordinates;

function geometryOf(datum: object) {
  return (datum as { geometry: { type: string; coordinates: number[] } }).geometry;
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
  purchase: styles['markerPurchase'],
  site: styles['markerSite'],
  industry: styles['markerIndustry'],
  context: styles['markerContext'],
  active: styles['markerActive'],
  place: styles['markerPlace'],
};

interface GlobeSceneProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GlobeFocus | null;
  /** The tag for a possible path that runs off the limb, when the purchase place is out of view. */
  exit?: GlobeExit | null;
  /** Label every near-side place, not only the active ones (the overview). */
  labelAll?: boolean;
  /** False while the journey is paused by the reader: the globe stops turning and the arcs stop flowing. */
  motion?: boolean;
  /** False when the stage is off screen or the tab is hidden: the render loop pauses. */
  active?: boolean;
  onSelectPoint?: ((id: string) => void) | undefined;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  /** Reports how many active places have no label, whenever that count changes. */
  onUnlabelled?: ((count: number) => void) | undefined;
  className?: string | undefined;
}

/**
 * The three.js globe. Loaded lazily from GlobeView, so three.js and the country data sit in
 * their own chunk. Styled as a printed plate: flat fills, no lighting, no atmosphere.
 *
 * The sphere keeps one size on every step: its camera distance and lens are set together, so the
 * view can frame a cluster of places at a fixed size (framing.ts). Place marks, leaders and labels
 * are an overlay of DOM elements, placed every frame from the globe's own projection (overlay.ts).
 * A place on the far side is never marked or labelled. Each frame writes only the values that changed.
 */
const GlobeScene = forwardRef<GlobeHandle, GlobeSceneProps>(function GlobeScene(
  {
    points,
    arcs,
    focus,
    exit = null,
    labelAll = false,
    motion = true,
    active = true,
    onSelectPoint,
    onContextLost,
    onContextRestored,
    onUnlabelled,
    className,
  },
  ref,
) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const limbRef = useRef<SVGCircleElement>(null);
  const leadersRef = useRef<SVGSVGElement>(null);
  const exitRef = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();
  const { size, sizeRef } = useStageSize(stageRef);
  const { palette, sea, land } = useScenePalette();
  // Turning and flowing both stop when the reader has paused the journey or asked for less motion.
  const moving = motion && !reduced;

  const focusLat = focus?.lat ?? null;
  const focusLon = focus?.lon ?? null;
  const focusAltitude = focus?.altitude ?? MIN_ALTITUDE;
  const anyActive = points.some((point) => point.active) || arcs.some((arc) => arc.active);

  const arcData = useMemo(
    () => arcLayer(arcs, palette, anyActive, moving),
    [arcs, palette, anyActive, moving],
  );
  const fixedPaths = useMemo(
    () => [...graticuleLayer(palette), ...borderLayer(countryBorders, palette.border)],
    [palette],
  );

  const { onPointerDown } = useGlobeCamera({
    globeRef,
    focusLat,
    focusLon,
    focusAltitude,
    moving,
    reduced,
    active,
    onContextLost,
    onContextRestored,
  });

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

  // The frame loop reads the latest points, exit and label mode without restarting.
  const latestRef = useRef({ points, labelAll, exit, onUnlabelled });
  useEffect(() => {
    latestRef.current = { points, labelAll, exit, onUnlabelled };
  }, [points, labelAll, exit, onUnlabelled]);

  // Per frame, only while active: the lens, the limb, the marks, the labels and their leaders, and
  // the exit tag.
  useEffect(() => {
    const overlay = overlayRef.current;
    const leaders = leadersRef.current;
    const limb = limbRef.current;
    const exitTag = exitRef.current;
    if (!active || overlay === null || leaders === null || limb === null || exitTag === null) {
      return;
    }
    const writer: Overlay = createOverlay({ overlay, leaders, limb, exit: exitTag }, (count) =>
      latestRef.current.onUnlabelled?.(count),
    );
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const globe = globeRef.current;
      const current = sizeRef.current;
      if (!globe || !current) {
        return;
      }
      const lens = fitLens(globe, current);
      const latest = latestRef.current;
      writer.draw({
        globe,
        size: current,
        lens,
        points: latest.points,
        labelAll: latest.labelAll,
        exit: latest.exit,
      });
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [active, sizeRef]);

  const width = size?.width ?? FALLBACK_SIZE;
  const height = size?.height ?? FALLBACK_SIZE;
  const stageStyle: CSSProperties = { opacity: size ? 1 : 0 };

  return (
    <div
      ref={stageRef}
      className={className ? `${styles['stage']} ${className}` : styles['stage']}
      style={stageStyle}
      onPointerDown={onPointerDown}
    >
      <Globe
        ref={globeRef}
        width={width}
        height={height}
        backgroundColor="rgba(0, 0, 0, 0)"
        showGlobe
        showGraticules={false}
        showAtmosphere={false}
        globeMaterial={sea}
        polygonsData={landFeatures}
        polygonGeoJsonGeometry={geometryOf}
        polygonCapMaterial={land}
        polygonSideMaterial={land}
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
      <div ref={overlayRef} className={styles['overlay']}>
        {points.map((point) => {
          const kind = markerKind(point);
          const dimmed =
            anyActive && !point.active && !point.site && !point.purchase && kind !== 'industry';
          const classes = [MARKER_CLASS[kind], dimmed ? styles['dimmed'] : '']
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
            className={point.active || point.purchase ? styles['labelActive'] : styles['label']}
            style={{ display: 'none' }}
          >
            <span className={styles['name']}>{point.name}</span>
            {point.detail !== null && <span className={styles['detail']}>{point.detail}</span>}
          </span>
        ))}
        <span
          ref={exitRef}
          aria-hidden="true"
          className={styles['exitTag']}
          style={{ display: 'none' }}
        />
      </div>
      <svg ref={leadersRef} className={styles['leaders']} aria-hidden="true" focusable="false">
        {points.map((point) => (
          <line
            key={`leader:${point.id}`}
            data-leader={point.id}
            className={styles['leader']}
            style={{ display: 'none' }}
          />
        ))}
      </svg>
      <svg className={styles['limb']} aria-hidden="true" focusable="false">
        <circle ref={limbRef} className={styles['limbRing']} r={0} />
      </svg>
    </div>
  );
});

export default GlobeScene;
