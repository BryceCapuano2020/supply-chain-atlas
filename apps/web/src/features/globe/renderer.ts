import { DEG, formatKm, greatCircleInterpolate, precisionRank } from '../../data';

import { type Atlas } from './atlas';
import { CameraAnimator, type CameraView, viewAt as blendView, wrapLon } from './camera';
import { clusterPlaces } from './clusters';
import { fitExitTag, leavingPoint } from './exit';
import { DEFAULT_VIEW, MIN_ZOOM, viewForFocus } from './framing';
import { hitTest } from './hit';
import {
  clusterCaption,
  countryOf,
  groupLabels,
  labelPriority,
  layoutLabels,
  MARK_CLEARANCE_PX,
  type GroupedLabel,
  type LabelCandidate,
  type PointLabel,
  type Rect,
} from './labels';
import { LabelDom } from './overlay';
import { INSET_SIZE_PX, markKind, markRadius, paintGlobe, paintInset } from './paint';
import { type Palette } from './palette';
import { type PlateSize, screenPoint, sphereRadiusPx } from './projection';

import type { GlobeArc, GlobeExit, GlobeFocus, GlobePoint } from './data';
import type { GlobeProjection } from './types';

/** How long a move to a new focus takes, in ms. Reduced motion moves at once. */
export const TRANSITION_MS = 700;
/** The slow turn of the whole globe, in degrees per second, when nothing is focused. */
export const AUTO_ROTATE_DEG_PER_S = 2;
/** One travelling highlight along the cited lines, in ms. */
export const FLOW_PERIOD_MS = 3600;
/** From this zoom the close views draw the 50m countries, whose coast does not show facets. */
export const DETAIL_ZOOM = 2.5;
/** A pointer that moves less than this has clicked rather than dragged, in px. */
const DRAG_THRESHOLD_PX = 5;
/** The drag never turns the view past this latitude. */
const MAX_DRAG_LAT = 85;
/** A frame's elapsed time is capped, so a frame after a pause does not turn the globe far. */
const MAX_STEP_MS = 100;
/** The 50m countries are asked for at most this many times, then the 110m stay in place. */
export const DETAIL_ATTEMPTS = 3;
/** The first wait before the 50m countries are asked for again. It doubles after each failure. */
export const DETAIL_BACKOFF_MS = 250;
/** How long the 50m countries take to cross-fade in over the 110m ones, in ms. */
export const DETAIL_FADE_MS = 200;

/** What the renderer is told by its component, each time a prop changes. */
export interface RendererInput {
  points: readonly GlobePoint[];
  arcs: readonly GlobeArc[];
  focus: GlobeFocus | null;
  overview: boolean;
  labelAll: boolean;
  /** True while the journey plays: the globe turns and the lines flow. */
  motion: boolean;
  reduced: boolean;
  /** False when the stage is off screen or the tab is hidden: no frames are requested. */
  active: boolean;
  exit: GlobeExit | null;
  /**
   * The recording's camera: the view travels from `from` to the focus over `progress` (0 to 1, linear in time; the
   * ease is applied here). It replaces the animator, so a frozen frame is a pure function of its progress.
   */
  tween?: GlobeTween | null | undefined;
  /** The recording names every merged place, and no globe fills from the 50m countries. */
  record?: boolean | undefined;
  /** Space reserved for the study's site-list control, in CSS pixels. Recording has no control. */
  labelBottomInset?: number | undefined;
}

export interface GlobeTween {
  from: GlobeFocus | null;
  progress: number;
}

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  inset: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
  labels: LabelDom;
  palette: Palette;
  atlas: Atlas;
  /** The 50m countries, loaded the first time a view zooms past DETAIL_ZOOM. */
  loadDetail: () => Promise<Atlas>;
  /** Device pixels per CSS px, already capped. */
  pixelRatio: number;
  clock: () => number;
  requestFrame: (callback: (now: number) => void) => number;
  cancelFrame: (handle: number) => void;
  /** Runs a callback after a delay. Used only to retry the 50m countries. */
  delay?: ((ms: number, callback: () => void) => void) | undefined;
  onUnlabelled: (count: number) => void;
  onViewChanged?: ((changed: boolean) => void) | undefined;
}

interface Press {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

function focusKey(focus: GlobeFocus | null): string {
  return focus === null
    ? 'whole'
    : `${focus.lat},${focus.lon},${focus.zoom ?? MIN_ZOOM},${focus.fit ?? 'fill'}`;
}

/**
 * Draws the globe on its canvas and places its labels, one frame at a time. Frames are requested only
 * while something moves: a turn to a new focus, the slow rotation, the travelling highlight, or a drag.
 * An idle globe requests none. Time and frames are injected, so the renderer is deterministic under test.
 */
export class GlobeRenderer {
  private readonly animator = new CameraAnimator(DEFAULT_VIEW);
  private readonly options: RendererOptions;
  private size: PlateSize | null = null;
  private input: RendererInput | null = null;
  private focusKeyValue: string | null = null;
  private clusters: GlobePoint[][] = [];
  private clusterSource: readonly GlobePoint[] | null = null;
  private frameHandle: number | null = null;
  private lastFrame: number | null = null;
  private press: Press | null = null;
  private cursor = '';
  private unlabelled: number | null = null;
  private labelHits: { rect: Rect; id: string }[] = [];
  private detail: Atlas | null = null;
  private detailLoading = false;
  private detailAttempts = 0;
  private detailRetryAt = 0;
  /** The clock time the 50m countries arrived, while they fade in over the 110m ones. */
  private fadeFrom: number | null = null;
  private pixelRatio: number;
  private disposed = false;

  constructor(options: RendererOptions) {
    this.options = options;
    this.pixelRatio = options.pixelRatio;
  }

  /** The plate changed size: the canvases are resized to the device pixels, and the globe redraws. */
  setSize(size: PlateSize): void {
    const { canvas, inset } = this.options;
    const pixelRatio = this.pixelRatio;
    this.size = size;
    canvas.width = Math.round(size.width * pixelRatio);
    canvas.height = Math.round(size.height * pixelRatio);
    inset.canvas.width = Math.round(INSET_SIZE_PX * pixelRatio);
    inset.canvas.height = Math.round(INSET_SIZE_PX * pixelRatio);
    // A fill view depends on the plate's size, so the camera settles on its focus at the new size, at once.
    if (this.input !== null) {
      this.animator.settle(viewForFocus(this.input.focus, size));
    }
    this.options.onViewChanged?.(false);
    this.request();
  }

  /**
   * The device pixel ratio changed, for example when the window moves to another display. The canvases are
   * resized to the new ratio on the next frame, and the globe is drawn sharp again.
   */
  setPixelRatio(ratio: number): void {
    const capped = Math.max(1, Math.min(2, ratio));
    if (capped === this.pixelRatio) {
      return;
    }
    this.pixelRatio = capped;
    if (this.size !== null) {
      this.setSize(this.size);
    }
  }

  /** The props changed. A new focus turns the view to it, over TRANSITION_MS unless the reader prefers less motion. */
  setInput(input: RendererInput): void {
    const now = this.options.clock();
    const key = focusKey(input.focus);
    if (key !== this.focusKeyValue) {
      const first = this.focusKeyValue === null;
      this.focusKeyValue = key;
      if (this.size !== null) {
        this.animator.retarget(
          viewForFocus(input.focus, this.size),
          now,
          first || input.reduced ? 0 : TRANSITION_MS,
        );
      }
      this.options.onViewChanged?.(false);
    }
    if (this.clusterSource !== input.points) {
      this.clusterSource = input.points;
      // A cluster holds candidate sites only, so its count is the one the copy states (E1).
      this.clusters = clusterPlaces(input.points.filter((point) => point.site === true));
    }
    this.input = input;
    if (!input.active) {
      this.cancel();
      return;
    }
    this.request();
  }

  /** Where a point lies on the canvas now. Null before the plate has a size. */
  project(lat: number, lon: number): GlobeProjection | null {
    if (this.size === null) {
      return null;
    }
    return screenPoint(this.viewNow(this.options.clock()), this.size, lat, lon);
  }

  /**
   * The view at `now`. A recording's tween is a pure function of its progress; otherwise the animator
   * holds the camera, which turns on its own clock.
   */
  private viewNow(now: number): CameraView {
    const input = this.input;
    if (input?.tween != null && this.size !== null) {
      return blendView(
        viewForFocus(input.tween.from, this.size),
        viewForFocus(input.focus, this.size),
        input.tween.progress,
      );
    }
    return this.animator.value(now);
  }

  /** A pointer went down on the plate. A press that does not move is a click; one that does turns the globe. */
  pointerDown(x: number, y: number): void {
    this.press = { startX: x, startY: y, lastX: x, lastY: y, moved: false };
  }

  /** The pointer moved: a drag turns the globe, and a hovered place shows a pointer cursor. */
  pointerMove(x: number, y: number): void {
    const press = this.press;
    if (press === null) {
      this.setCursor(this.hitAt(x, y) === null ? '' : 'pointer');
      return;
    }
    if (!press.moved && Math.hypot(x - press.startX, y - press.startY) > DRAG_THRESHOLD_PX) {
      press.moved = true;
    }
    if (press.moved && this.size !== null) {
      const now = this.options.clock();
      const view = this.viewNow(now);
      const radius = sphereRadiusPx(this.size, view.zoom);
      const degPerPx = 1 / DEG / radius;
      this.animator.settle({
        lat: Math.max(
          -MAX_DRAG_LAT,
          Math.min(MAX_DRAG_LAT, view.lat + (y - press.lastY) * degPerPx),
        ),
        lon: wrapLon(view.lon - (x - press.lastX) * degPerPx),
        zoom: view.zoom,
      });
      this.options.onViewChanged?.(this.isViewChanged());
      this.request();
    }
    press.lastX = x;
    press.lastY = y;
  }

  /** The pointer was released. Returns the id of the place clicked, or null when the press was a drag. */
  pointerUp(x: number, y: number): string | null {
    const press = this.press;
    this.press = null;
    if (press === null || press.moved) {
      return null;
    }
    return this.hitAt(x, y);
  }

  /** The press was cancelled by the browser. */
  pointerCancel(): void {
    this.press = null;
  }

  /** Returns to the selected cluster after a reader drags the map. */
  resetView(): void {
    this.press = null;
    if (this.input !== null && this.size !== null) {
      this.animator.settle(viewForFocus(this.input.focus, this.size));
      this.options.onViewChanged?.(false);
      this.request();
    }
  }

  /** Whether the settled camera differs from the current selected focus. */
  private isViewChanged(): boolean {
    if (this.input === null || this.size === null) return false;
    const current = this.animator.value(this.options.clock());
    const target = viewForFocus(this.input.focus, this.size);
    const longitudeDelta = Math.abs(wrapLon(current.lon - target.lon));
    return (
      Math.abs(current.lat - target.lat) > 0.01 ||
      longitudeDelta > 0.01 ||
      Math.abs(current.zoom - target.zoom) > 0.01
    );
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
  }

  /**
   * The atlas for a zoom: the 50m once a close view needs it and it has loaded, else the 110m. The 50m are
   * asked for once, and again after a failure, at most DETAIL_ATTEMPTS times with a doubling wait. While
   * they arrive, the 110m stay in place. Nothing is asked for on every frame.
   */
  private atlasFor(zoom: number, now: number): Atlas {
    const base = this.options.atlas;
    if (zoom < DETAIL_ZOOM || this.input?.record === true) {
      return base;
    }
    if (this.detail !== null) {
      return this.detail;
    }
    const canAsk =
      !this.detailLoading && this.detailAttempts < DETAIL_ATTEMPTS && now >= this.detailRetryAt;
    if (canAsk) {
      this.detailLoading = true;
      this.detailAttempts += 1;
      this.options.loadDetail().then(
        (detail) => {
          this.detailLoading = false;
          if (!this.disposed) {
            this.detail = detail;
            this.fadeFrom = this.options.clock();
            this.request();
          }
        },
        () => {
          this.detailLoading = false;
          const wait = DETAIL_BACKOFF_MS * 2 ** (this.detailAttempts - 1);
          this.detailRetryAt = this.options.clock() + wait;
          if (this.detailAttempts < DETAIL_ATTEMPTS && !this.disposed) {
            this.options.delay?.(wait, () => {
              this.request();
            });
          }
        },
      );
    }
    return base;
  }

  /** Whether the 50m countries are still fading in. A fade ends on its own time, even when the view is not zoomed. */
  private fading(now: number): boolean {
    return this.fadeFrom !== null && now - this.fadeFrom < DETAIL_FADE_MS;
  }

  /** The cross-fade of the 50m countries over the 110m, in 0 to 1. Null when no fade is running. */
  private fadeAlpha(now: number): number | null {
    if (this.fadeFrom === null) {
      return null;
    }
    const alpha = (now - this.fadeFrom) / DETAIL_FADE_MS;
    if (alpha >= 1) {
      this.fadeFrom = null;
      return null;
    }
    return Math.max(0, alpha);
  }

  private hitAt(x: number, y: number): string | null {
    if (this.size === null || this.input === null) {
      return null;
    }
    const label = this.labelHits.find(
      ({ rect }) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
    );
    if (label !== undefined) return label.id;
    const view = this.viewNow(this.options.clock());
    const size = this.size;
    return hitTest(
      this.input.points.map((point) => {
        const screen = screenPoint(view, size, point.lat, point.lon);
        return { id: point.id, x: screen.x, y: screen.y, visible: screen.visible };
      }),
      x,
      y,
    );
  }

  private setCursor(value: string): void {
    if (value !== this.cursor) {
      this.cursor = value;
      this.options.canvas.style.cursor = value;
    }
  }

  private request(): void {
    if (this.frameHandle !== null || this.size === null || this.input === null) {
      return;
    }
    if (!this.input.active) {
      return;
    }
    this.frameHandle = this.options.requestFrame((now) => {
      this.frameHandle = null;
      this.tick(now);
    });
  }

  private cancel(): void {
    if (this.frameHandle !== null) {
      this.options.cancelFrame(this.frameHandle);
      this.frameHandle = null;
    }
    this.lastFrame = null;
  }

  private autoRotating(now: number): boolean {
    const input = this.input;
    return (
      input !== null &&
      input.focus === null &&
      input.motion &&
      !input.reduced &&
      this.press === null &&
      !this.animator.moving(now)
    );
  }

  private flowing(input: RendererInput): boolean {
    return (
      input.motion && !input.reduced && input.arcs.some((arc) => arc.tier === 'cited' && arc.active)
    );
  }

  private tick(now: number): void {
    const input = this.input;
    if (input === null || this.size === null || !input.active) {
      return;
    }
    const step = this.lastFrame === null ? 0 : Math.min(MAX_STEP_MS, now - this.lastFrame);
    this.lastFrame = now;
    if (this.autoRotating(now)) {
      const view = this.animator.value(now);
      this.animator.settle({
        ...view,
        lon: wrapLon(view.lon + (AUTO_ROTATE_DEG_PER_S * step) / 1000),
      });
    }
    this.paint(now);
    if (
      (input.tween == null && this.animator.moving(now)) ||
      this.autoRotating(now) ||
      this.flowing(input) ||
      this.fading(now)
    ) {
      this.request();
    }
  }

  private paint(now: number): void {
    const input = this.input;
    const size = this.size;
    if (input === null || size === null) {
      return;
    }
    const view = this.viewNow(now);
    const { context, inset, palette } = this.options;
    const pixelRatio = this.pixelRatio;
    const atlas = this.atlasFor(view.zoom, now);
    const alpha = view.zoom >= DETAIL_ZOOM ? this.fadeAlpha(now) : null;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const focused =
      input.points.some((point) => point.active) || input.arcs.some((arc) => arc.active);
    const flow = input.motion && !input.reduced ? (now % FLOW_PERIOD_MS) / FLOW_PERIOD_MS : null;
    paintGlobe(context, {
      view,
      size,
      palette,
      atlas: alpha === null ? atlas : this.options.atlas,
      fade: alpha === null || atlas === this.options.atlas ? null : { atlas, alpha },
      points: input.points,
      arcs: input.arcs,
      overview: input.overview,
      focused,
      flow,
    });
    const zoomed = view.zoom > MIN_ZOOM;
    inset.canvas.style.display = zoomed ? '' : 'none';
    if (zoomed) {
      inset.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      paintInset(inset.context, { view, size, palette, atlas: this.options.atlas });
    }
    this.paintLabels(view, size, input, focused);
  }

  /** Every mark on the visible side of the globe, as a circle the labels must keep clear of. */
  private markCircles(
    view: CameraView,
    size: PlateSize,
    input: RendererInput,
  ): { cx: number; cy: number; r: number }[] {
    const circles: { cx: number; cy: number; r: number }[] = [];
    for (const point of input.points) {
      const screen = screenPoint(view, size, point.lat, point.lon);
      if (screen.visible) {
        circles.push({
          cx: screen.x,
          cy: screen.y,
          r: markRadius(markKind(point, input.overview)),
        });
      }
    }
    return circles;
  }

  private paintLabels(
    view: CameraView,
    size: PlateSize,
    input: RendererInput,
    focused: boolean,
  ): void {
    const { labels } = this.options;
    const limb = { cx: size.width / 2, cy: size.height / 2, r: sphereRadiusPx(size, view.zoom) };
    const groups =
      input.overview || !focused
        ? this.clusterLabels(view, size)
        : this.placeLabels(view, size, input);

    const candidates: LabelCandidate[] = groups.map((group) => {
      const box = labels.measure(group.key, {
        name: group.name,
        detail: group.detail,
        active: group.active,
      });
      return {
        id: group.key,
        x: group.x,
        y: group.y,
        width: box.width,
        height: box.height,
        priority: group.priority,
      };
    });
    const controlInset = Math.max(0, Math.min(size.height, input.labelBottomInset ?? 0));
    const controlRects: Rect[] =
      controlInset === 0
        ? []
        : [
            {
              left: 0,
              top: size.height - controlInset,
              right: size.width,
              bottom: size.height,
            },
          ];
    const placed = layoutLabels(
      candidates,
      { width: size.width, height: size.height },
      limb,
      this.markCircles(view, size, input),
      MARK_CLEARANCE_PX,
      controlRects,
    );

    const shown = new Set<string>();
    const leaders = new Set<string>();
    const avoid: Rect[] = [...controlRects];
    this.labelHits = [];
    let missing = 0;
    for (const group of groups) {
      const spot = placed.get(group.key);
      if (spot === undefined) {
        if (group.active) {
          missing += group.members.length;
        }
        continue;
      }
      labels.place(group.key, spot.left, spot.top);
      shown.add(group.key);
      const rect = labels.rectOf(group.key, spot.left, spot.top);
      if (rect !== null) {
        avoid.push(rect);
        const id = group.members[0];
        if (id !== undefined) this.labelHits.push({ rect, id });
      }
      if (spot.leader !== null) {
        labels.leader(group.key, { x: group.x, y: group.y }, spot.leader);
        leaders.add(group.key);
      }
    }
    labels.hideExcept(shown, leaders);
    if (missing !== this.unlabelled) {
      this.unlabelled = missing;
      this.options.onUnlabelled(missing);
    }
    this.paintExit(view, size, input, limb, avoid);
  }

  /** The labels of a focus: each active place and the shop, merged where they share a spot. */
  private placeLabels(view: CameraView, size: PlateSize, input: RendererInput): GroupedLabel[] {
    const items: PointLabel[] = [];
    for (const point of input.points) {
      const screen = screenPoint(view, size, point.lat, point.lon);
      const wanted = point.active || point.purchase === true || input.labelAll;
      if (!screen.visible || !wanted) {
        continue;
      }
      const active = point.active || point.purchase === true;
      items.push({
        id: point.id,
        x: screen.x,
        y: screen.y,
        name: point.name,
        km: point.km,
        detail: point.detail,
        active,
        priority: labelPriority({
          active,
          cited: point.tier === 'cited',
          precisionRank: precisionRank(point.precision),
        }),
        site: point.site === true,
        company: point.role === 'company',
      });
    }
    return groupLabels(items, undefined, input.record === true);
  }

  /** One label per cluster of candidate sites in view: its country, and how many sites it holds. */
  private clusterLabels(view: CameraView, size: PlateSize): GroupedLabel[] {
    const labels: GroupedLabel[] = [];
    this.clusters.forEach((members, index) => {
      const screens = members
        .map((member) => ({ member, screen: screenPoint(view, size, member.lat, member.lon) }))
        .filter(({ screen }) => screen.visible);
      if (screens.length === 0) {
        return;
      }
      const x = screens.reduce((sum, item) => sum + item.screen.x, 0) / screens.length;
      const y = screens.reduce((sum, item) => sum + item.screen.y, 0) / screens.length;
      labels.push({
        key: `cluster:${index}`,
        name: clusterCaption(members.map((member) => countryOf(member.label))),
        detail: null,
        x,
        y,
        active: false,
        priority: index,
        members: members.map((member) => member.id),
      });
    });
    return labels;
  }

  /** The exit tag: the shortest possible path that leaves the plate, where it leaves. Only while the shop is out of view. */
  private paintExit(
    view: CameraView,
    size: PlateSize,
    input: RendererInput,
    limb: { cx: number; cy: number; r: number },
    avoid: readonly Rect[],
  ): void {
    const { labels } = this.options;
    const exit = input.exit;
    const shop = input.points.find((point) => point.purchase);
    if (
      exit === null ||
      shop === undefined ||
      screenPoint(view, size, shop.lat, shop.lon).visible
    ) {
      labels.hideExit();
      return;
    }
    for (const path of exit.paths) {
      const at = (t: number) => greatCircleInterpolate(path.from, exit.to, t);
      const sample = (t: number) => {
        const position = at(t);
        const screen = screenPoint(view, size, position.lat, position.lon);
        return { x: screen.x, y: screen.y, inside: screen.visible };
      };
      const leaving = leavingPoint(sample);
      if (leaving === null) {
        continue;
      }
      const box = labels.measureExit(`To ${exit.name} · ${formatKm(path.km)}`);
      const fit = fitExitTag(
        (t) => {
          const screen = sample(t);
          return { x: screen.x, y: screen.y };
        },
        leaving.t,
        box,
        { width: size.width, height: size.height, limb, avoid },
      );
      if (fit !== null) {
        labels.placeExit(fit.left, fit.top);
        return;
      }
    }
    labels.hideExit();
  }
}
