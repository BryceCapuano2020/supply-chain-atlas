import { useEffect, useId, useRef, type RefObject } from 'react';
import type { BikeHandle } from '../features/bike';
import type { GlobeHandle } from '../features/globe';
import {
  chooseConnectors,
  connectorPath,
  CONNECTOR_MIN_WIDTH_PX,
  leaderEnd,
  leaderStart,
  MAX_CONNECTORS,
  ringRadius,
  type Box,
  type ConnectorCandidate,
  type Point,
} from './geometry';
import styles from './Connectors.module.css';

const LINE_CLASS = styles.line ?? '';
const PROBABLE_CLASS = styles.probable ?? '';
const SITE_CLASS = styles.site ?? '';
const RING_CLASS = styles.ring ?? '';
const SITE_RING_CLASS = styles.ringSite ?? '';

/** Stagger between the lines of one step, and the time each takes to draw. */
export const STAGGER_MS = 50;
export const DRAW_MS = 500;

/**
 * How a leader is drawn: a solid orange line for a cited place, a dashed ink line for a probable
 * one, and a dotted orange line to a hollow ring for a candidate site (E1). Never solid for a site.
 */
export type ConnectorKind = 'cited' | 'probable' | 'site';

export interface ConnectorTarget {
  id: string;
  lat: number;
  lon: number;
  kind: ConnectorKind;
}

interface ConnectorsProps {
  /** The box the connectors are drawn in. Lines never leave it, so they stay above the caption. */
  stageRef: RefObject<HTMLElement | null>;
  bikeRef: RefObject<BikeHandle | null>;
  globeRef: RefObject<GlobeHandle | null>;
  globeBoxRef: RefObject<HTMLElement | null>;
  /** The part on the bike to draw leaders from. Null hides every leader. */
  originNodeId: string | null;
  targets: readonly ConnectorTarget[];
  /** Candidate sites for the part. Above one, the bike end is tagged with the count. */
  siteCount?: number;
  /** False when the stage is off screen or the tab is hidden: no frames are scheduled. */
  active?: boolean;
}

interface PartGroup {
  box: Box;
  centre: Point;
}

/**
 * Where the leader to `target` starts: on the outline of the part group nearest the target, or
 * at the origin when the part has no group to leave from.
 */
function leaderFrom(groups: readonly PartGroup[], origin: Point, target: Point): Point {
  if (groups.length === 0) {
    return origin;
  }
  const group = nearestGroup(groups, target);
  return leaderStart(group.box, group.centre, target);
}

/**
 * The origin of a part's leaders: the centre of the group nearest the mean of the chosen places, so
 * the dot and its leaders leave the same part. Without groups it is the first group's centre.
 */
function originPoint(
  groups: readonly PartGroup[],
  chosen: readonly { x: number; y: number }[],
  first: DOMRect | null,
  stageRect: DOMRect,
): Point {
  if (groups.length === 0) {
    return first === null
      ? { x: 0, y: 0 }
      : {
          x: first.left + first.width / 2 - stageRect.left,
          y: first.top + first.height / 2 - stageRect.top,
        };
  }
  if (chosen.length === 0) {
    return groups[0]?.centre ?? { x: 0, y: 0 };
  }
  const mean = {
    x: chosen.reduce((sum, target) => sum + target.x, 0) / chosen.length,
    y: chosen.reduce((sum, target) => sum + target.y, 0) / chosen.length,
  };
  return nearestGroup(groups, mean).centre;
}

function nearestGroup(groups: readonly PartGroup[], target: Point): PartGroup {
  let nearest = groups[0] as PartGroup;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    const distance = Math.hypot(group.centre.x - target.x, group.centre.y - target.y);
    if (distance < nearestDistance) {
      nearest = group;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/** The text and positions of one frame, compared with the last one so unchanged frames write nothing. */
function signatureOf(parts: readonly (string | number)[]): string {
  return parts.join('|');
}

/**
 * Leader lines from the highlighted part on the bike to the places on the globe. Positions are
 * read on every animation frame while the stage is on screen, so they follow the globe as it turns
 * and the layout as it moves. The lines are written straight to the DOM, not through React state,
 * and only when something has changed. The component is keyed by step, so each step draws its
 * lines in again, one after another.
 */
export function Connectors({
  stageRef,
  bikeRef,
  globeRef,
  globeBoxRef,
  originNodeId,
  targets,
  siteCount = 0,
  active = true,
}: ConnectorsProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const maskPrefix = useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !active) {
      return;
    }
    const slots = Array.from(svg.querySelectorAll<SVGGElement>('g[data-slot]'));
    const origin = svg.querySelector<SVGCircleElement>('circle[data-role="origin"]');
    const tag = tagRef.current;
    let frame = 0;
    let width = 0;
    let height = 0;
    let last = '';

    const hideAll = () => {
      if (last === 'hidden') {
        return;
      }
      last = 'hidden';
      for (const slot of slots) {
        slot.style.display = 'none';
      }
      if (origin) {
        origin.style.display = 'none';
      }
      if (tag) {
        tag.style.display = 'none';
      }
    };

    const draw = () => {
      frame = requestAnimationFrame(draw);
      // Reads first: every rectangle and projection this frame needs.
      const stage = stageRef.current;
      const bike = bikeRef.current;
      const globe = globeRef.current;
      const box = globeBoxRef.current;
      if (!stage || !bike || !globe || !box || originNodeId === null) {
        hideAll();
        return;
      }
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width < CONNECTOR_MIN_WIDTH_PX) {
        hideAll();
        return;
      }
      const first = bike.partRects?.(originNodeId)[0] ?? bike.partRect(originNodeId);
      const boxRect = box.getBoundingClientRect();
      // The part's groups in stage px. A part of two groups (a wheelset) is led from the group
      // nearest the places it joins, so the leaders start on the object, never in the gap between.
      const groups = (bike.partRects?.(originNodeId) ?? []).map((rect) => {
        const groupBox = {
          left: rect.left - stageRect.left,
          top: rect.top - stageRect.top,
          width: rect.width,
          height: rect.height,
        };
        return {
          box: groupBox,
          centre: { x: groupBox.left + groupBox.width / 2, y: groupBox.top + groupBox.height / 2 },
        };
      });
      if (groups.length === 0 && !first) {
        hideAll();
        return;
      }
      const offsetX = boxRect.left - stageRect.left;
      const offsetY = boxRect.top - stageRect.top;

      const candidates: (ConnectorCandidate & { kind: ConnectorKind })[] = [];
      for (const target of targets) {
        const projected = globe.project(target.lat, target.lon);
        if (projected === null) {
          continue;
        }
        candidates.push({
          id: target.id,
          x: offsetX + projected.x,
          y: offsetY + projected.y,
          visible: projected.visible,
          facing: projected.facing,
          kind: target.kind,
        });
      }
      const chosen = chooseConnectors(candidates, MAX_CONNECTORS);
      const from = originPoint(groups, chosen, first, stageRect);

      // Writes: only what changed since the last frame.
      const tagText = chosen.length > 0 && siteCount > 1 ? `${siteCount} sites` : '';
      const signature = signatureOf([
        Math.round(stageRect.width),
        Math.round(stageRect.height),
        from.x.toFixed(1),
        from.y.toFixed(1),
        tagText,
        ...chosen.flatMap((target) => [
          target.id,
          target.kind,
          target.x.toFixed(1),
          target.y.toFixed(1),
        ]),
      ]);
      if (signature === last) {
        return;
      }
      last = signature;

      if (stageRect.width !== width || stageRect.height !== height) {
        width = stageRect.width;
        height = stageRect.height;
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      }
      if (origin) {
        origin.style.display = chosen.length > 0 ? '' : 'none';
        origin.setAttribute('cx', String(from.x));
        origin.setAttribute('cy', String(from.y));
      }
      if (tag) {
        tag.style.display = tagText === '' ? 'none' : '';
        if (tagText !== '') {
          tag.textContent = tagText;
          // The count stays inside the plate, beside the part's origin.
          const tagWidth = tag.offsetWidth;
          const tagHeight = tag.offsetHeight;
          tag.style.left = `${clamp(from.x + 10, 4, width - tagWidth - 4)}px`;
          tag.style.top = `${clamp(from.y + 12, 4, height - tagHeight - 4)}px`;
        }
      }
      slots.forEach((slot, index) => {
        const target = chosen[index];
        if (target === undefined) {
          slot.style.display = 'none';
          return;
        }
        slot.style.display = '';
        const radius = ringRadius(target.kind);
        const start = leaderFrom(groups, from, { x: target.x, y: target.y });
        const end = leaderEnd({ x: target.x, y: target.y }, start, radius);
        const d = connectorPath(start, end);
        slot.querySelector('[data-role="reveal"]')?.setAttribute('d', d);
        const line = slot.querySelector('[data-role="line"]');
        line?.setAttribute('d', d);
        line?.setAttribute(
          'class',
          [
            LINE_CLASS,
            target.kind === 'probable' ? PROBABLE_CLASS : '',
            target.kind === 'site' ? SITE_CLASS : '',
          ]
            .filter(Boolean)
            .join(' '),
        );
        const ring = slot.querySelector('[data-role="ring"]');
        ring?.setAttribute('cx', String(target.x));
        ring?.setAttribute('cy', String(target.y));
        ring?.setAttribute('r', String(radius));
        ring?.setAttribute('class', target.kind === 'site' ? SITE_RING_CLASS : RING_CLASS);
      });
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [stageRef, bikeRef, globeRef, globeBoxRef, originNodeId, targets, siteCount, active]);

  return (
    <>
      <svg ref={svgRef} className={styles.overlay} aria-hidden="true" focusable="false">
        <circle data-role="origin" className={styles.origin} r={2.5} style={{ display: 'none' }} />
        {Array.from({ length: MAX_CONNECTORS }, (_, index) => (
          <g
            key={index}
            data-slot={index}
            style={{ display: 'none', animationDelay: `${index * STAGGER_MS}ms` }}
          >
            <mask
              id={`${maskPrefix}-reveal-${index}`}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="100%"
              height="100%"
            >
              <path
                data-role="reveal"
                className={styles.reveal}
                pathLength={1}
                fill="none"
                stroke="#fff"
                strokeWidth={6}
              />
            </mask>
            <path
              data-role="line"
              className={styles.line}
              fill="none"
              mask={`url(#${maskPrefix}-reveal-${index})`}
            />
            <circle data-role="ring" className={styles.ring} r={4.5} />
          </g>
        ))}
      </svg>
      <span ref={tagRef} className={styles.sitesTag} style={{ display: 'none' }}>
        {siteCount} sites
      </span>
    </>
  );
}
