import { useEffect, type RefObject } from 'react';

import styles from './Connectors.module.css';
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
import { candidateSitesPhrase } from './stageCopy';

import type { ConnectorKind, ConnectorTarget } from './Connectors';
import type { GlobeHandle } from '../features/globe';
import type { IllustrationHandle } from '../features/illustration';

const LINE_CLASS = styles['line'] ?? '';
const PROBABLE_CLASS = styles['probable'] ?? '';
const SITE_CLASS = styles['site'] ?? '';
const RING_CLASS = styles['ring'] ?? '';
const SITE_RING_CLASS = styles['ringSite'] ?? '';

/** The elements and sources the leaders are drawn between. Read on every frame, never copied. */
export interface ConnectorSources {
  stage: RefObject<HTMLElement | null>;
  illustration: RefObject<IllustrationHandle | null>;
  globe: RefObject<GlobeHandle | null>;
  globeBox: RefObject<HTMLElement | null>;
}

export interface ConnectorLayerInput {
  svg: RefObject<SVGSVGElement | null>;
  tag: RefObject<HTMLSpanElement | null>;
  sources: ConnectorSources;
  /** The part on the illustration to draw leaders from. Null hides every leader. */
  originNodeId: string | null;
  targets: readonly ConnectorTarget[];
  siteCount: number;
  /** False when the stage is off screen or the tab is hidden: no frames are scheduled. */
  active: boolean;
  /** The recording's curve: the leaders bow further (see connectorPath). */
  record?: boolean | undefined;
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
  const group = nearestGroup(groups, target);
  return group === undefined ? origin : leaderStart(group.box, group.centre, target);
}

/** The group whose centre is nearest the point, or undefined when there are no groups. */
function nearestGroup(groups: readonly PartGroup[], target: Point): PartGroup | undefined {
  let nearest: PartGroup | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    const distance = Math.hypot(group.centre.x - target.x, group.centre.y - target.y);
    if (nearest === undefined || distance < nearestDistance) {
      nearest = group;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * The origin of a part's leaders: the centre of the group nearest the mean of the chosen places, so
 * the dot and its leaders leave the same part. Without groups it is the first rectangle's centre.
 */
function originPoint(
  groups: readonly PartGroup[],
  chosen: readonly Point[],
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
  return nearestGroup(groups, mean)?.centre ?? { x: 0, y: 0 };
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/**
 * Leader lines from the highlighted part on the illustration to the places on the globe. The
 * positions are read on every animation frame while the stage is on screen, so they follow the
 * globe as it turns and the layout as it moves. The lines are written straight to the DOM, not
 * through React state, and only when something has changed. Stops with the frame when inactive or
 * unmounted.
 */
export function useConnectorLayer({
  svg,
  tag,
  sources,
  originNodeId,
  targets,
  siteCount,
  active,
  record = false,
}: ConnectorLayerInput): void {
  useEffect(() => {
    const svgElement = svg.current;
    if (!svgElement || !active) {
      return;
    }
    const slots = Array.from(svgElement.querySelectorAll<SVGGElement>('g[data-slot]'));
    const origin = svgElement.querySelector<SVGCircleElement>('circle[data-role="origin"]');
    const tagElement = tag.current;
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
      if (tagElement) {
        tagElement.style.display = 'none';
      }
    };

    const draw = () => {
      frame = requestAnimationFrame(draw);
      // Reads first: every rectangle and projection this frame needs.
      const stage = sources.stage.current;
      const illustration = sources.illustration.current;
      const globe = sources.globe.current;
      const box = sources.globeBox.current;
      if (!stage || !illustration || !globe || !box || originNodeId === null) {
        hideAll();
        return;
      }
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width < CONNECTOR_MIN_WIDTH_PX) {
        hideAll();
        return;
      }
      const rects = illustration.partRects(originNodeId);
      const first = rects[0] ?? illustration.partRect(originNodeId);
      const boxRect = box.getBoundingClientRect();
      // The part's groups in stage px. A part of two groups (a pair of wheels) is led from the group
      // nearest the places it joins, so the leaders start on the part, never in the gap between.
      const groups = rects.map((rect) => {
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
      const tagText = chosen.length > 0 && siteCount > 1 ? candidateSitesPhrase(siteCount) : '';
      const signature = [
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
      ].join('|');
      if (signature === last) {
        return;
      }
      last = signature;

      if (stageRect.width !== width || stageRect.height !== height) {
        width = stageRect.width;
        height = stageRect.height;
        svgElement.setAttribute('viewBox', `0 0 ${width} ${height}`);
      }
      if (origin) {
        origin.style.display = chosen.length > 0 ? '' : 'none';
        origin.setAttribute('cx', String(from.x));
        origin.setAttribute('cy', String(from.y));
      }
      if (tagElement) {
        tagElement.style.display = tagText === '' ? 'none' : '';
        if (tagText !== '') {
          tagElement.textContent = tagText;
          // The count stays inside the plate, beside the part's origin.
          const tagWidth = tagElement.offsetWidth;
          const tagHeight = tagElement.offsetHeight;
          tagElement.style.left = `${clamp(from.x + 10, 4, width - tagWidth - 4)}px`;
          tagElement.style.top = `${clamp(from.y + 12, 4, height - tagHeight - 4)}px`;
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
        const d = connectorPath(start, end, record);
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
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [svg, tag, sources, originNodeId, targets, siteCount, active, record]);
}
