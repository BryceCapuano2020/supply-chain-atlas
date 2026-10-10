import { geoPath, type GeoPath, type GeoPermissibleObjects } from 'd3-geo';

import { precisionPhrase, type GlobeArc, type GlobePoint } from './data';
import { MIN_ZOOM } from './framing';
import { withAlpha, type Palette } from './palette';
import { pathProjection, screenPoint, sphereRadiusPx, type PlateSize } from './projection';

import type { Atlas } from './atlas';
import type { CameraView } from './camera';

/** The mini-globe in the corner, in px. */
export const INSET_SIZE_PX = 56;
/** The fixed orientation of the mini-globe: the default view, so the Asian supply chains sit on it. */
const INSET_VIEW: CameraView = { lat: 12, lon: 100, zoom: MIN_ZOOM };

/** What one frame paints. `flow` is the travelling highlight's place along the cited lines, or null when still. */
export interface PaintScene {
  view: CameraView;
  size: PlateSize;
  palette: Palette;
  atlas: Atlas;
  /**
   * The 50m countries fading in over the 110m ones: `alpha` 0 to 1. Drawn over the base atlas, which
   * `atlas` names, so the change is a cross-fade and never a pop.
   */
  fade?: { atlas: Atlas; alpha: number } | null;
  points: readonly GlobePoint[];
  arcs: readonly GlobeArc[];
  /** The overview: every place is a quiet dot, and the lines are faint. */
  overview: boolean;
  /** True when a part is the focus: places and lines that are not on it are dimmed. */
  focused: boolean;
  flow: number | null;
}

/** How a line is drawn: colour, width, and its dash pattern and where the pattern starts (empty for solid). */
export interface ArcStyle {
  strokeStyle: string;
  lineWidth: number;
  dash: number[];
  dashOffset: number;
}

/**
 * The style of a line. A cited line is solid accent, 2 px. A probable line is dashed ink, which is
 * industry-level and not confirmed for this product. A possible path is a fine dotted ink hairline at
 * about 55 per cent, and it is not a recorded shipment (E2). `opacity` fades the line when it is not
 * the focus.
 */
export function arcStyle(arc: GlobeArc, palette: Palette, opacity: number): ArcStyle {
  if (arc.tier === 'cited') {
    return {
      strokeStyle: withAlpha(palette.accent, opacity),
      lineWidth: 2,
      dash: [],
      dashOffset: 0,
    };
  }
  if (arc.kind === 'possible') {
    return {
      strokeStyle: withAlpha(palette.ink, 0.55 * opacity),
      lineWidth: 0.8,
      dash: [1, 3.5],
      dashOffset: 0,
    };
  }
  return {
    strokeStyle: withAlpha(palette.ink, 0.85 * opacity),
    lineWidth: 1,
    dash: [5, 4],
    dashOffset: 0,
  };
}

/**
 * The kind of mark a place gets. A purchase is always a diamond, and a company address always a grey square
 * (it is no site). A candidate site is a ring; one known only to district, region or country precision is a
 * softer, larger ring. Every other place is a quiet dot in the overview, and otherwise a dot when active.
 */
export type MarkKind =
  'industry' | 'quiet' | 'context' | 'site' | 'siteSoft' | 'company' | 'active' | 'purchase';

/**
 * The radius a mark takes on the plate, in px, with its stroke: a label keeps clear of it. Rings are
 * drawn at their outer edge, and the purchase diamond at its corner.
 */
export function markRadius(kind: MarkKind): number {
  switch (kind) {
    case 'industry':
      return 22.5;
    case 'quiet':
      return 2.4;
    case 'context':
      return 2.9;
    case 'site':
      return 6;
    case 'siteSoft':
      return 9;
    case 'company':
      return 5;
    case 'active':
      return 5;
    case 'purchase':
      return 7;
  }
}

const DRAW_ORDER: Readonly<Record<MarkKind, number>> = {
  industry: 0,
  quiet: 1,
  context: 2,
  company: 2.5,
  siteSoft: 2.8,
  site: 3,
  active: 4,
  purchase: 5,
};

export function markKind(point: GlobePoint, overview: boolean): MarkKind {
  if (point.purchase) {
    return 'purchase';
  }
  if (point.role === 'company') {
    return 'company';
  }
  if (point.site === true) {
    return precisionPhrase(point.precision) === null ? 'site' : 'siteSoft';
  }
  if (overview) {
    return 'quiet';
  }
  if (point.role === 'industry') {
    return 'industry';
  }
  if (point.role === 'context') {
    return 'context';
  }
  return point.active ? 'active' : 'quiet';
}

type Path = GeoPath;

function strokeObject(
  ctx: CanvasRenderingContext2D,
  path: Path,
  object: GeoPermissibleObjects,
  style: ArcStyle,
): void {
  ctx.beginPath();
  path(object);
  ctx.setLineDash(style.dash);
  ctx.lineDashOffset = style.dashOffset;
  ctx.strokeStyle = style.strokeStyle;
  ctx.lineWidth = style.lineWidth;
  ctx.stroke();
}

function fillObject(
  ctx: CanvasRenderingContext2D,
  path: Path,
  object: GeoPermissibleObjects,
  fill: string,
): void {
  ctx.beginPath();
  path(object);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawMark(
  ctx: CanvasRenderingContext2D,
  kind: MarkKind,
  x: number,
  y: number,
  palette: Palette,
): void {
  ctx.setLineDash([]);
  ctx.beginPath();
  switch (kind) {
    case 'industry': {
      ctx.arc(x, y, 22, 0, 2 * Math.PI);
      ctx.fillStyle = withAlpha(palette.ink, 0.06);
      ctx.fill();
      ctx.strokeStyle = withAlpha(palette.ink, 0.45);
      ctx.lineWidth = 1;
      ctx.stroke();
      return;
    }
    case 'quiet': {
      ctx.arc(x, y, 1.9, 0, 2 * Math.PI);
      ctx.fillStyle = withAlpha(palette.ink, 0.6);
      ctx.fill();
      return;
    }
    case 'context': {
      ctx.arc(x, y, 2.4, 0, 2 * Math.PI);
      ctx.fillStyle = palette.muted;
      ctx.fill();
      return;
    }
    case 'site': {
      ctx.arc(x, y, 5.2, 0, 2 * Math.PI);
      ctx.fillStyle = palette.paper;
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      return;
    }
    case 'siteSoft': {
      // A district, region or country site: a larger ring in a lighter stroke, so the coarser place reads as one.
      ctx.arc(x, y, 8.5, 0, 2 * Math.PI);
      ctx.fillStyle = withAlpha(palette.paper, 0.7);
      ctx.fill();
      ctx.strokeStyle = withAlpha(palette.accent, 0.6);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      return;
    }
    case 'company': {
      // A maker's own address: a small grey square, never a site and never on a line.
      ctx.rect(x - 3.5, y - 3.5, 7, 7);
      ctx.fillStyle = palette.muted;
      ctx.fill();
      ctx.strokeStyle = palette.paper;
      ctx.lineWidth = 1;
      ctx.stroke();
      return;
    }
    case 'active': {
      ctx.arc(x, y, 4.2, 0, 2 * Math.PI);
      ctx.fillStyle = palette.accent;
      ctx.strokeStyle = palette.paper;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      return;
    }
    case 'purchase': {
      const half = 6;
      ctx.moveTo(x, y - half);
      ctx.lineTo(x + half, y);
      ctx.lineTo(x, y + half);
      ctx.lineTo(x - half, y);
      ctx.closePath();
      ctx.fillStyle = palette.ink;
      ctx.strokeStyle = palette.paper;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      return;
    }
  }
}

/**
 * Paints one frame of the globe on a 2D context, in CSS px (the caller sets the transform). Order,
 * from the back: the sphere, the graticule, the land, the borders, the limb hairline, the possible
 * paths, the probable lines, the cited lines and their travelling highlight, then the places from
 * the industry rings up to the purchase diamond. Paths are clipped at the limb by the projection.
 */
export function paintGlobe(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
  const { view, size, palette, atlas: data } = scene;
  const projection = pathProjection(view, size);
  const path = geoPath(projection, ctx) as Path;
  const sphere: GeoPermissibleObjects = { type: 'Sphere' };

  ctx.clearRect(0, 0, size.width, size.height);
  fillObject(ctx, path, sphere, palette.sea);
  strokeObject(ctx, path, data.graticule, {
    strokeStyle: palette.graticule,
    lineWidth: 0.6,
    dash: [],
    dashOffset: 0,
  });
  fillObject(ctx, path, data.land, palette.land);
  strokeObject(ctx, path, data.borders, {
    strokeStyle: palette.border,
    lineWidth: 0.5,
    dash: [],
    dashOffset: 0,
  });
  if (scene.fade !== undefined && scene.fade !== null) {
    const fade = scene.fade;
    ctx.save();
    ctx.globalAlpha = fade.alpha;
    fillObject(ctx, path, fade.atlas.land, palette.land);
    strokeObject(ctx, path, fade.atlas.borders, {
      strokeStyle: palette.border,
      lineWidth: 0.5,
      dash: [],
      dashOffset: 0,
    });
    ctx.restore();
  }
  strokeObject(ctx, path, sphere, {
    strokeStyle: withAlpha(palette.ink, 0.8),
    lineWidth: 0.8,
    dash: [],
    dashOffset: 0,
  });

  const opacityOf = (arc: GlobeArc): number => {
    if (scene.overview) {
      return 0.45;
    }
    if (!scene.focused) {
      return 0.35;
    }
    return arc.active ? 1 : 0.22;
  };
  const drawArc = (arc: GlobeArc, style: ArcStyle) => {
    strokeObject(
      ctx,
      path,
      {
        type: 'LineString',
        coordinates: [
          [arc.from.lon, arc.from.lat],
          [arc.to.lon, arc.to.lat],
        ],
      },
      style,
    );
  };
  for (const kind of ['possible', 'probable'] as const) {
    for (const arc of scene.arcs) {
      if (arc.tier !== 'cited' && arc.kind === kind) {
        drawArc(arc, arcStyle(arc, palette, opacityOf(arc)));
      }
    }
  }
  for (const arc of scene.arcs) {
    if (arc.tier === 'cited') {
      drawArc(arc, arcStyle(arc, palette, opacityOf(arc)));
    }
  }
  if (scene.flow !== null) {
    // The travelling highlight runs along the cited lines of the focus only, while the journey plays.
    for (const arc of scene.arcs) {
      if (arc.tier === 'cited' && arc.active) {
        drawArc(arc, {
          strokeStyle: withAlpha(palette.paper, 0.9),
          lineWidth: 1.2,
          dash: [16, 480],
          dashOffset: -scene.flow * 496,
        });
      }
    }
  }

  const marks = scene.points
    .map((point) => ({
      point,
      kind: markKind(point, scene.overview),
      screen: screenPoint(view, size, point.lat, point.lon),
    }))
    .filter(({ screen }) => screen.facing > 0)
    .sort((a, b) => DRAW_ORDER[a.kind] - DRAW_ORDER[b.kind] || (a.point.id < b.point.id ? -1 : 1));
  for (const { kind, screen } of marks) {
    drawMark(ctx, kind, screen.x, screen.y, palette);
  }
  ctx.setLineDash([]);
}

/**
 * The mini-globe in the plate's corner: the whole sphere in a fixed orientation, with the land and the
 * borders, and a rectangle where the plate looks. The rectangle is the locator: it shows which part of
 * the globe the reader is looking at while the plate is zoomed in.
 */
export function paintInset(
  ctx: CanvasRenderingContext2D,
  scene: { view: CameraView; size: PlateSize; palette: Palette; atlas: Atlas },
): void {
  const size = { width: INSET_SIZE_PX, height: INSET_SIZE_PX };
  const { view, palette, atlas: data } = scene;
  const path = geoPath(pathProjection(INSET_VIEW, size), ctx) as Path;
  const sphere: GeoPermissibleObjects = { type: 'Sphere' };
  ctx.clearRect(0, 0, size.width, size.height);
  fillObject(ctx, path, sphere, palette.sea);
  fillObject(ctx, path, data.land, palette.land);
  strokeObject(ctx, path, data.borders, {
    strokeStyle: palette.border,
    lineWidth: 0.3,
    dash: [],
    dashOffset: 0,
  });
  strokeObject(ctx, path, sphere, {
    strokeStyle: withAlpha(palette.ink, 0.7),
    lineWidth: 0.6,
    dash: [],
    dashOffset: 0,
  });
  if (view.zoom <= MIN_ZOOM) {
    return;
  }
  const centre = screenPoint(INSET_VIEW, size, view.lat, view.lon);
  if (centre.facing <= 0) {
    return;
  }
  const scale = sphereRadiusPx(size, 1) / sphereRadiusPx(scene.size, view.zoom);
  const halfWidth = (scene.size.width / 2) * scale;
  const halfHeight = (scene.size.height / 2) * scale;
  ctx.setLineDash([]);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(centre.x - halfWidth, centre.y - halfHeight, 2 * halfWidth, 2 * halfHeight);
}
