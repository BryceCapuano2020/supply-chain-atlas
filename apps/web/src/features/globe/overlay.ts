import { formatKm } from '../../data';

import { horizonCrossing, visibleCapDeg } from './geo';
import { labelPriority, layoutLabels, type LabelCandidate } from './labels';
import { projectToScreen, type Lens, type StageSize } from './projection';

import type { GlobeExit, GlobePoint } from './data';
import type { GlobeMethods } from 'react-globe.gl';

const EXIT_GAP_PX = 8;
const PRECISION_RANK: Readonly<Record<string, number>> = {
  site: 0,
  city: 1,
  region: 2,
  country: 3,
};
const UNRANKED = 4;

export interface OverlayElements {
  /** The container of the place marks and labels. */
  overlay: HTMLElement;
  /** The leader ticks from displaced labels to their dots. */
  leaders: SVGSVGElement;
  /** The silhouette of the sphere. */
  limb: SVGCircleElement;
  /** The tag where a possible path leaves the disc. */
  exit: HTMLElement;
}

export interface OverlayFrame {
  globe: GlobeMethods;
  size: StageSize;
  lens: Lens;
  points: readonly GlobePoint[];
  labelAll: boolean;
  exit: GlobeExit | null;
}

export interface Overlay {
  /** Writes one frame. Reads come first; each value is written only when it differs. */
  draw(frame: OverlayFrame): void;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/**
 * The DOM overlay of the globe: the limb ring, every place mark, its label and leader, and the exit
 * tag. Positions come from the globe's own projection. The labels are placed by layoutLabels, and
 * the number of active places left without a label is reported whenever it changes.
 */
export function createOverlay(
  elements: OverlayElements,
  report: (unlabelled: number) => void,
): Overlay {
  const { overlay, leaders, limb, exit: tagElement } = elements;
  const written = new Map<string, string>();
  const sizes = new Map<string, { caption: string; width: number; height: number }>();
  const exitSize = { width: 0, height: 0, text: '' };
  let lastRadius: number | null | undefined;
  let unlabelled: number | null = null;

  // Writes a style value, or the limb attribute, only when it differs from the last one written.
  const write = (
    element: HTMLElement | SVGElement,
    key: string,
    property: 'display' | 'transform',
    value: string,
  ) => {
    const cacheKey = `${key}\u0000${property}`;
    if (written.get(cacheKey) === value) {
      return;
    }
    written.set(cacheKey, value);
    element.style[property] = value;
  };

  return {
    draw({ globe, size, lens, points, labelAll, exit }) {
      const { radius, altitude } = lens;
      const projected = points.map((point) => ({
        point,
        screen: projectToScreen(globe, point.lat, point.lon),
      }));
      const labels = new Map<string, HTMLElement>();
      overlay.querySelectorAll<HTMLElement>('[data-label]').forEach((element) => {
        const key = element.dataset['label'];
        if (key) {
          labels.set(key, element);
        }
      });

      if (radius !== lastRadius) {
        lastRadius = radius;
        if (radius === null) {
          limb.setAttribute('r', '0');
        } else {
          limb.setAttribute('cx', String(size.width / 2));
          limb.setAttribute('cy', String(size.height / 2));
          limb.setAttribute('r', String(radius));
        }
      }

      // Labels must be shown to be measured. Sizes are measured once per caption and then kept.
      const candidates: LabelCandidate[] = [];
      const mustLabel = new Set<string>();
      for (const { point, screen } of projected) {
        const element = labels.get(point.id);
        if (!element || !screen.visible) {
          continue;
        }
        if (!(point.active || point.purchase || labelAll)) {
          continue;
        }
        if (point.active || point.purchase) {
          mustLabel.add(point.id);
        }
        let known = sizes.get(point.id);
        if (known?.caption !== point.caption) {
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
      // Active places with no clear spot within reach are counted, so the globe can say so.
      const missing = [...mustLabel].filter((id) => !placed.has(id)).length;
      if (missing !== unlabelled) {
        unlabelled = missing;
        report(missing);
      }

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

      for (const { point, screen } of projected) {
        const line = leaders.querySelector<SVGLineElement>(`[data-leader="${point.id}"]`);
        if (!line) {
          continue;
        }
        const spot = placed.get(point.id);
        const show = spot?.leader && screen.visible;
        write(line, `leader:${point.id}`, 'display', show ? '' : 'none');
        if (show && spot.leader) {
          line.setAttribute('x1', screen.x.toFixed(1));
          line.setAttribute('y1', screen.y.toFixed(1));
          line.setAttribute('x2', spot.leader.x.toFixed(1));
          line.setAttribute('y2', spot.leader.y.toFixed(1));
        }
      }

      drawExit({ globe, size, altitude, points, exit });
    },
  };

  /** The exit tag: where the nearest possible path leaves the disc, while the purchase is out of view. */
  function drawExit({
    globe,
    size,
    altitude,
    points,
    exit,
  }: {
    globe: GlobeMethods;
    size: StageSize;
    altitude: number;
    points: readonly GlobePoint[];
    exit: GlobeExit | null;
  }): void {
    const purchase = points.find((point) => point.purchase);
    const hidden =
      exit !== null &&
      purchase !== undefined &&
      !projectToScreen(globe, purchase.lat, purchase.lon).visible;
    const view = globe.pointOfView();
    const cap = visibleCapDeg(altitude);
    // The first path, shortest first, that starts in view: its own leaving point is the tag's.
    let crossing: { point: { lat: number; lon: number }; km: number } | null = null;
    if (exit !== null && hidden) {
      for (const path of exit.paths) {
        const point = horizonCrossing(path.from, exit.to, { lat: view.lat, lon: view.lng }, cap);
        if (point !== null) {
          crossing = { point, km: path.km };
          break;
        }
      }
    }
    if (exit === null || crossing === null) {
      write(tagElement, 'exit', 'display', 'none');
      return;
    }
    const text = `to ${exit.name}, ${formatKm(crossing.km)}`;
    if (exitSize.text !== text) {
      exitSize.text = text;
      tagElement.textContent = text;
      tagElement.style.display = '';
      exitSize.width = tagElement.offsetWidth;
      exitSize.height = tagElement.offsetHeight;
    }
    const exitPoint = projectToScreen(globe, crossing.point.lat, crossing.point.lon);
    const dx = exitPoint.x - size.width / 2;
    const dy = exitPoint.y - size.height / 2;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    // The tag stays inside the box: it moves inward rather than being clipped at the edge.
    const left = clamp(
      exitPoint.x + ux * EXIT_GAP_PX - (ux < 0 ? exitSize.width : 0),
      4,
      size.width - exitSize.width - 4,
    );
    const top = clamp(
      exitPoint.y + uy * EXIT_GAP_PX - exitSize.height / 2,
      4,
      size.height - exitSize.height - 4,
    );
    write(tagElement, 'exit', 'display', '');
    write(tagElement, 'exit', 'transform', `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`);
  }
}
