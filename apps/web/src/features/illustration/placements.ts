import { anchorAt, type Point } from './layout';
import { clockProgress, explodeTravel, partOffset } from './motion';

import type { Frame } from './frame';
import type { BundleNode, Illustration, IllustrationPart } from '../../contract/types';

/** A part group in the mounted SVG, with its own bounding box centre in view box units. */
export interface MountedPart {
  element: Element;
  /** The group's own transform attribute, kept so the explode offset is added to it. */
  base: string;
  /** Centre of the group's own bounding box, in view box units. Absent outside a browser. */
  center: Point | null;
}

/** Where a node's hotspot and label sit in the plate, in percent of the frame. */
export interface Placement {
  nodeId: string;
  home: Point;
  current: Point;
}

function roundPercent(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function centreOf(element: Element): Point | null {
  const graphic = element as Partial<SVGGraphicsElement>;
  if (typeof graphic.getBBox !== 'function') {
    return null;
  }
  const box = graphic.getBBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The part groups of a mounted illustration, by group id. The ids were prefixed when the SVG was
 * mounted, so the prefix is removed again here.
 */
export function collectParts(svg: SVGSVGElement, idPrefix: string): Map<string, MountedPart> {
  const parts = new Map<string, MountedPart>();
  svg.querySelectorAll('[id]').forEach((element) => {
    if (element.id.startsWith(idPrefix)) {
      parts.set(element.id.slice(idPrefix.length), {
        element,
        base: element.getAttribute('transform') ?? '',
        center: centreOf(element),
      });
    }
  });
  return parts;
}

/**
 * The frame that holds every part in its assembled place and at the far end of its explode travel,
 * with a small margin, so the drawing fills the plate instead of the empty space around it.
 */
export function frameFor(
  illustration: Illustration,
  parts: ReadonlyMap<string, MountedPart>,
  fallback: Frame,
  travel: boolean,
): Frame {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const part of illustration.parts) {
    const mounted = parts.get(part.group_id);
    const graphic = mounted?.element as Partial<SVGGraphicsElement> | undefined;
    if (!graphic || typeof graphic.getBBox !== 'function') {
      continue;
    }
    const box = graphic.getBBox();
    // Each state is cropped to its own positions, so the drawing fills the plate in both states.
    const { dx, dy } = travel ? explodeTravel(part) : { dx: 0, dy: 0 };
    left = Math.min(left, box.x + dx);
    top = Math.min(top, box.y + dy);
    right = Math.max(right, box.x + box.width + dx);
    bottom = Math.max(bottom, box.y + box.height + dy);
  }
  if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) {
    return fallback;
  }
  const pad = Math.max(right - left, bottom - top) * 0.015;
  return {
    x: left - pad,
    y: top - pad,
    width: right - left + pad * 2,
    height: bottom - top + pad * 2,
  };
}

/**
 * Where every node's hotspot and label sit at this clock, for this frame. A node with no place to
 * put its hotspot (no hotspot in the bundle and no mounted part) is left out.
 */
export function buildPlacements(
  nodes: readonly BundleNode[],
  partsByNode: ReadonlyMap<string, readonly IllustrationPart[]>,
  parts: ReadonlyMap<string, MountedPart>,
  offsets: ReadonlyMap<string, number>,
  clock: number,
  fullViewBox: readonly [number, number],
  frame: Frame,
): Placement[] {
  const [fullWidth, fullHeight] = fullViewBox;
  // Hotspots are percent of the full view box. Positions are moved into the cropped frame.
  const intoFrame = (x: number, y: number): Point => ({
    x: roundPercent(((x - frame.x) / frame.width) * 100),
    y: roundPercent(((y - frame.y) / frame.height) * 100),
  });
  const placements: Placement[] = [];
  for (const node of nodes) {
    const nodeParts = partsByNode.get(node.id) ?? [];
    const first = nodeParts[0];
    if (!first) {
      continue;
    }
    const centre = parts.get(first.group_id)?.center;
    let home: Point | null = null;
    if (node.hotspot) {
      home = intoFrame((node.hotspot.x / 100) * fullWidth, (node.hotspot.y / 100) * fullHeight);
    } else if (centre) {
      home = intoFrame(centre.x, centre.y);
    }
    if (!home) {
      continue;
    }
    const offsetsForNode = nodeParts.map((part) =>
      partOffset(part, clockProgress(clock, offsets.get(part.group_id) ?? 0)),
    );
    placements.push({
      nodeId: node.id,
      home,
      current: anchorAt(home, offsetsForNode, [frame.width, frame.height]),
    });
  }
  return placements;
}

/**
 * Where a part's label sits against its hotspot: above it, centred, unless that would leave the
 * plate; then below it, or pinned to the plate's side. Keeps every label inside the plate.
 */
export function labelTransform(point: Point): string {
  const x = point.x < 16 ? '0' : point.x > 84 ? '-100%' : '-50%';
  const y = point.y < 20 ? '12px' : 'calc(-100% - 12px)';
  return `translate(${x}, ${y})`;
}
