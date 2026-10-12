import { formatKmRange, siteCountWords } from '../../data';

export interface LabelCandidate {
  id: string;
  /** Anchor of the place, in px relative to the globe container. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Lower sorts first and wins a collision. Ties fall back to id. */
  priority: number;
}

export interface LabelCircle {
  cx: number;
  cy: number;
  r: number;
}

export interface LabelBox {
  width: number;
  height: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlacedLabel {
  left: number;
  top: number;
  /**
   * Set when the label had to move away from its dot: the point on the label nearest the dot, where
   * a leader tick joins it. Null when the label sits beside its dot.
   */
  leader: { x: number; y: number } | null;
}

/** Space a label keeps from its own dot when it sits beside it, in px. */
export const DOT_GAP_PX = 7;
/** A label may sit no further than this from its dot. A label with no free spot here is dropped. */
export const LABEL_REACH_PX = 40;
/** Places closer than this on screen share one label, in px. */
export const MERGE_PX = 14;
/** Space kept between two labels, in px. */
const LABEL_PADDING_PX = 3;
/** Space kept between a label and the frame edge or the limb, in px. */
const EDGE_MARGIN_PX = 3;
/**
 * Space kept between a label and any mark on the globe (ring, dot or diamond), in px. Every label keeps it, in
 * the recording and on the page, so no label touches a ring.
 */
export const MARK_CLEARANCE_PX = 6;
/** A label drawn further than this from its dot gets a leader; nearer ones sit beside it unjoined. */
export const LEADER_AFTER_PX = 18;

/** Distances from the dot tried in turn, in px. The first ring is beside the dot. */
const RINGS_PX = [DOT_GAP_PX, 14, 22, 31, LABEL_REACH_PX] as const;
/**
 * Directions tried on the first ring, in screen degrees (y runs down): right, left, above, below,
 * then the corners. Later rings take every 30 degrees.
 */
const FIRST_RING_DEG = [0, 180, 270, 90, 315, 225, 135, 45] as const;
/** A direction within this of an axis centres the label on that axis, so cardinal labels stay level. */
const AXIS_SNAP = 0.25;

function rectFor(left: number, top: number, box: LabelBox): Rect {
  return { left, top, right: left + box.width, bottom: top + box.height };
}

function overlaps(a: Rect, b: Rect, padding: number): boolean {
  return (
    a.left < b.right + padding &&
    a.right + padding > b.left &&
    a.top < b.bottom + padding &&
    a.bottom + padding > b.top
  );
}

/** A rectangle lies inside the limb disc when all four corners do. */
function insideCircle(rect: Rect, circle: LabelCircle, margin: number): boolean {
  const radius = circle.r - margin;
  return [
    [rect.left, rect.top],
    [rect.right, rect.top],
    [rect.left, rect.bottom],
    [rect.right, rect.bottom],
  ].every(([x = 0, y = 0]) => Math.hypot(x - circle.cx, y - circle.cy) <= radius);
}

/** The point of a rectangle nearest to a dot. */
function nearestPoint(rect: Rect, x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(rect.right, Math.max(rect.left, x)),
    y: Math.min(rect.bottom, Math.max(rect.top, y)),
  };
}

interface Spot {
  left: number;
  top: number;
  ring: number;
  /** How far the label's nearest point is from its dot, in px. */
  distance: number;
}

/**
 * Every spot a label may take around its dot, nearest first. In a direction `u`, the point `ring
 * distance` from the dot is where the label's near corner goes, so the label lies away from the
 * dot and its nearest point is that distance away. Cardinal directions centre the label on the
 * dot's axis, which gives the usual side positions.
 */
export function spotsAround(x: number, y: number, box: LabelBox): Spot[] {
  const spots: Spot[] = [];
  RINGS_PX.forEach((distance, ring) => {
    const angles =
      ring === 0 ? FIRST_RING_DEG : Array.from({ length: 12 }, (_, index) => index * 30);
    for (const angle of angles) {
      const ux = Math.cos((angle * Math.PI) / 180);
      const uy = Math.sin((angle * Math.PI) / 180);
      const nearX = x + ux * distance;
      const nearY = y + uy * distance;
      const left =
        Math.abs(ux) < AXIS_SNAP ? nearX - box.width / 2 : ux > 0 ? nearX : nearX - box.width;
      const top =
        Math.abs(uy) < AXIS_SNAP ? nearY - box.height / 2 : uy > 0 ? nearY : nearY - box.height;
      spots.push({ left, top, ring, distance: distance });
    }
  });
  return spots;
}

/** Whether a rectangle comes within `clearance` px of a circle, the circle's edge included. */
function rectNearCircle(rect: Rect, circle: LabelCircle, clearance: number): boolean {
  const nearX = Math.min(rect.right, Math.max(rect.left, circle.cx));
  const nearY = Math.min(rect.bottom, Math.max(rect.top, circle.cy));
  return Math.hypot(nearX - circle.cx, nearY - circle.cy) < circle.r + clearance;
}

/**
 * Places labels next to their dots without overlap. Candidates are taken in priority order. Each
 * label tries the spots around its dot, nearest first, and takes the first one that is clear of
 * the other labels, of every mark on the globe (`marks`: rings, dots and diamonds, including its
 * own), inside the frame and inside the limb. A label drawn further than LEADER_AFTER_PX from its
 * dot gets a leader. A label with no clear spot within LABEL_REACH_PX is left out of the result, so
 * the caller can count it. Deterministic for a given input.
 */
export function layoutLabels(
  candidates: readonly LabelCandidate[],
  frame: LabelBox,
  limb: LabelCircle | null,
  marks: readonly LabelCircle[] = [],
  markClearance: number = MARK_CLEARANCE_PX,
  exclusions: readonly Rect[] = [],
): Map<string, PlacedLabel> {
  const ordered = [...candidates].sort((a, b) => a.priority - b.priority || compareIds(a.id, b.id));
  const placed = new Map<string, PlacedLabel>();
  const rects: Rect[] = [...exclusions];
  for (const candidate of ordered) {
    const box = { width: candidate.width, height: candidate.height };
    for (const spot of spotsAround(candidate.x, candidate.y, box)) {
      const rect = rectFor(spot.left, spot.top, box);
      if (rect.left < EDGE_MARGIN_PX || rect.top < EDGE_MARGIN_PX) {
        continue;
      }
      if (
        rect.right > frame.width - EDGE_MARGIN_PX ||
        rect.bottom > frame.height - EDGE_MARGIN_PX
      ) {
        continue;
      }
      if (limb !== null && !insideCircle(rect, limb, EDGE_MARGIN_PX)) {
        continue;
      }
      if (rects.some((other) => overlaps(rect, other, LABEL_PADDING_PX))) {
        continue;
      }
      if (marks.some((mark) => rectNearCircle(rect, mark, markClearance))) {
        continue;
      }
      rects.push(rect);
      placed.set(candidate.id, {
        left: spot.left,
        top: spot.top,
        leader:
          spot.distance > LEADER_AFTER_PX ? nearestPoint(rect, candidate.x, candidate.y) : null,
      });
      break;
    }
  }
  return placed;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Label priority for a place: active places first, then cited over probable, then the more
 * precise places. Lower wins.
 */
export function labelPriority(input: {
  active: boolean;
  cited: boolean;
  precisionRank: number;
}): number {
  return (input.active ? 0 : 1000) + (input.cited ? 0 : 100) + input.precisionRank * 10;
}

/**
 * Groups items that lie within `threshold` px of each other, directly or through a chain of others.
 * Each group keeps the order its members were given in; groups come out in the order of their first
 * member. Pure and deterministic.
 */
export function mergeCoLocated<T extends { x: number; y: number }>(
  items: readonly T[],
  threshold: number = MERGE_PX,
): T[][] {
  const parent = items.map((_, index) => index);
  const root = (index: number): number => {
    let current = index;
    while ((parent[current] ?? current) !== current) {
      const next = parent[current] ?? current;
      parent[current] = parent[next] ?? next;
      current = parent[current] ?? next;
    }
    return current;
  };
  items.forEach((a, i) => {
    items.forEach((b, j) => {
      if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < threshold) {
        const ra = root(i);
        const rb = root(j);
        if (ra !== rb) {
          parent[Math.max(ra, rb)] = Math.min(ra, rb);
        }
      }
    });
  });
  const groups = new Map<number, T[]>();
  items.forEach((item, index) => {
    const key = root(index);
    const members = groups.get(key);
    if (members) {
      members.push(item);
    } else {
      groups.set(key, [item]);
    }
  });
  return [...groups.values()];
}

/** A place as a label: its name, its straight-line distance from the shop, and its anchor on screen. */
export interface PointLabel {
  id: string;
  x: number;
  y: number;
  name: string;
  /** Straight-line kilometres from the shop, or null when there is no shop. */
  km: number | null;
  /** The second line the place prints on its own, when it is not merged. */
  detail: string | null;
  active: boolean;
  priority: number;
  /** A candidate site (E1). A merged label counts only its candidate sites. */
  site?: boolean | undefined;
  /** A company address, which is never a site and is named only where no site shares its spot. */
  company?: boolean | undefined;
}

/** One label on the globe: a place, or several places that share one spot on screen. */
export interface GroupedLabel {
  key: string;
  name: string;
  detail: string | null;
  x: number;
  y: number;
  active: boolean;
  priority: number;
  members: string[];
}

/**
 * One label per spot. Places closer than MERGE_PX share a label: its name is the place that ranks first, with
 * the count of the others ("Harbor Town +1"), and its second line is the distance range of the places it holds,
 * shown only while the spot is active. A merged label shows the distances of its nearest and farthest places.
 */
export function groupLabels(
  items: readonly PointLabel[],
  threshold = MERGE_PX,
  nameEveryMember = false,
): GroupedLabel[] {
  // A company address on the spot of a candidate site is not named: the site is the place the reader needs,
  // and the address is still drawn as its own square.
  const sites = items.filter((item) => item.site === true);
  const shown = items.filter(
    (item) =>
      item.company !== true ||
      !sites.some((site) => Math.hypot(site.x - item.x, site.y - item.y) < threshold),
  );
  return mergeCoLocated(shown, threshold).map((members) => {
    const ranked = [...members].sort((a, b) => a.priority - b.priority || compareIds(a.id, b.id));
    const first = ranked[0];
    if (first === undefined) {
      throw new Error('a label group has no members');
    }
    const x = members.reduce((sum, member) => sum + member.x, 0) / members.length;
    const y = members.reduce((sum, member) => sum + member.y, 0) / members.length;
    const base = {
      x,
      y,
      active: members.some((member) => member.active),
      priority: first.priority,
      members: ranked.map((member) => member.id),
    };
    if (members.length === 1) {
      return { ...base, key: first.id, name: first.name, detail: first.detail };
    }
    const measured = members.map((member) => member.km).filter((km): km is number => km !== null);
    return {
      ...base,
      key: base.members.join('+'),
      name: nameEveryMember
        ? [...members]
            .sort((a, b) => a.x - b.x || a.y - b.y || compareIds(a.id, b.id))
            .map((member) => member.name)
            .join(' / ')
        : `${first.name} +${members.length - 1}`,
      detail:
        base.active && measured.length > 0
          ? kmRange(Math.min(...measured), Math.max(...measured))
          : null,
    };
  });
}

/** A distance range, in km: "about 11,100–11,200 km", or one distance when the two round alike. */
export function kmRange(low: number, high: number): string {
  return formatKmRange(low, high);
}

/**
 * The country a place is in, read from its bundle label: "Harbor Town, Ruritania" gives "Ruritania", and a
 * label with no comma is its own country.
 */
export function countryOf(label: string): string {
  const head = label.split(' · ')[0] ?? label;
  const parts = head
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return parts[parts.length - 1] ?? label;
}

/**
 * The label of a cluster of sites on record, from the country of each of its sites: "Seven sites on record
 * in China", or "10 sites on record in five countries". The count is the number of sites, and nothing else is
 * said about the cluster, so the label never implies that a country is the origin of the part.
 */
export function clusterCaption(countries: readonly string[]): string {
  const counts = new Set(countries);
  const total = countries.length;
  const sites = total === 1 ? 'One site on record' : `${siteCountWords(total)} sites on record`;
  if (counts.size === 1) {
    return `${sites} in ${[...counts][0] ?? ''}`;
  }
  return `${sites} in ${siteCountWords(counts.size, false)} countries`;
}
