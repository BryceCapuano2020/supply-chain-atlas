import type { ChainNode, ChainStep } from './model';
import type { Tier } from '../../contract/types';

/**
 * The sizes of the diagram, in px. Serif and mono advances are estimates set on the wide side, so a
 * line that is measured at its estimate never runs past its box.
 */
export const CHAIN_METRICS = {
  /** The column of the row labels, at the left edge of the plate. */
  gutter: 84,
  /** Space kept free on the right of the plate. */
  edge: 4,
  /** Space between two boxes in a row. */
  gap: 12,
  /** The widest box. */
  maxWidth: 190,
  /** Real boxes side by side in a row. A fifth and later box collapse into one "+N more" box. */
  maxNodes: 4,
  /** One row per level of the chain, from the part down. Deeper levels are not drawn. */
  maxRows: 5,
  /** The least height of a row. */
  minRow: 64,
  /** Below this plate width the rows wrap two boxes across. */
  narrowBelow: 440,
  narrowPerLine: 2,
  /** The rule at the top of a row to the top of its boxes. */
  boxTop: 6,
  boxPadX: 9,
  /** The mono line that names the tier, and the gap under it. */
  tierLine: 13,
  nameGap: 2,
  /** A serif name line. */
  nameLine: 18,
  boxPadBottom: 6,
  /** A mono note line in a box. */
  noteLine: 13,
  /** A step chip: its height, the gap between two lines of chips, and its side padding. */
  chipHeight: 24,
  /** A chip whose text wraps takes one line of this height for each line of text, and its padding. */
  chipTextLine: 13,
  chipTextPad: 10,
  chipLineGap: 3,
  chipPadX: 6,
  /** The room a thin arrow takes between two chips. */
  chipArrow: 14,
  /** Box bottom to the top of its rail. */
  railGap: 5,
  /** A box with children has its trunk down its centre, so its rail starts this far to the right of it. */
  railIndent: 10,
  /** The bus of a row's elbows sits this far below its lowest rail, or box. */
  busGap: 4,
  /** The bottom of a row, below its bus. */
  rowBottom: 6,
  /** The line height of a row label. */
  labelLine: 13,
  /** Average advance of a 16 px serif character, and of an 11 px mono character (estimates). */
  nameChar: 7.6,
  monoChar: 6.7,
} as const;

/** The mono label that names each row, one line per entry. Deeper rows share the last one. */
const ROW_LABEL: readonly (readonly string[])[] = [
  ['THE PART'],
  ['MATERIALS'],
  ['MATERIAL', 'INPUTS'],
  ['AND', 'BEFORE', 'THAT'],
];

/** The lines of a row's label in the gutter. */
export function rowLabelLines(depth: number): readonly string[] {
  return ROW_LABEL[Math.min(depth, ROW_LABEL.length - 1)] ?? ['AND', 'BEFORE', 'THAT'];
}

const WORLD_NOTE = 'world production data';

/**
 * Greedy word wrap at `maxChars` characters per line. A word longer than a line is split, so no text is
 * ever clipped. Empty input gives one empty line.
 */
export function wrapText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    let rest = word;
    while (rest.length > maxChars) {
      if (line !== '') {
        lines.push(line);
        line = '';
      }
      lines.push(rest.slice(0, maxChars));
      rest = rest.slice(maxChars);
    }
    const candidate = line === '' ? rest : `${line} ${rest}`;
    if (candidate.length > maxChars && line !== '') {
      lines.push(line);
      line = rest;
    } else {
      line = candidate;
    }
  }
  if (line !== '' || lines.length === 0) {
    lines.push(line);
  }
  return lines;
}

/** The mono width, in px, of a text at 11 px. */
export function monoWidth(text: string): number {
  return text.length * CHAIN_METRICS.monoChar;
}

/** The serif width, in px, of a text at 16 px. */
export function nameWidth(text: string): number {
  return text.length * CHAIN_METRICS.nameChar;
}

/** "+1 more material", or "+N more materials". */
export function moreLabel(count: number): string {
  return `+${count} more ${count === 1 ? 'material' : 'materials'}`;
}

/** A plate's label in words: its tier, lower case, as the figure and the readout say it. */

export interface ChainChip {
  id: string;
  boxId: string;
  number: number;
  /** The step as the chip shows it, in one string. */
  label: string;
  /** The chip's text, one entry per line, when a long step wraps inside the chip. */
  lines: string[];
  /** The step's full title, for the accessible name. */
  title: string;
  tier: Tier;
  claimIds: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChainBox {
  id: string;
  kind: 'part' | 'material' | 'more';
  depth: number;
  /** The node's name, or "+N more materials" for a collapsed box. */
  label: string;
  nameLines: string[];
  /** The tier in words, "part", "cited", "probable" or "not drawn". */
  tierText: string;
  tier: Tier | null;
  /** Mono lines under the name: the world note, and what the chain leaves undrawn below. */
  notes: string[];
  claimIds: string[];
  steps: ChainStep[];
  /** The publisher of the steps, when one source describes them all. */
  stepsBy: string | null;
  /** True when the rail's "as described by" line is not drawn, so it lives in the accessible name. */
  noteHidden: boolean;
  parentId: string | null;
  /** Materials this box stands for and the layout does not draw (the "+N more" count, or below). */
  undrawn: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The line the rail names in full, as an accessible description. */
  railNote: string | null;
}

export interface ChainRailNote {
  boxId: string;
  text: string;
  x: number;
  y: number;
}

export interface ChainTrunk {
  id: string;
  parentId: string;
  /** A stem from the parent's bottom centre to the bus, and the bus across its children. */
  d: string;
}

export interface ChainDrop {
  id: string;
  parentId: string;
  childId: string;
  /** The tier the child carries. Null for a collapsed "+N more" box. */
  tier: Tier | null;
  more: boolean;
  /** The drop from the bus to the child's top centre. */
  d: string;
}

export interface ChainLabel {
  depth: number;
  lines: readonly string[];
  x: number;
  y: number;
}

export interface ChainLayout {
  /** True when the rows wrap two boxes across, for a narrow plate. */
  narrow: boolean;
  width: number;
  height: number;
  boxes: ChainBox[];
  chips: ChainChip[];
  notes: ChainRailNote[];
  /** Arrow paths between the chips of one rail line, in px. */
  arrows: string[];
  trunks: ChainTrunk[];
  drops: ChainDrop[];
  /** The y of the hairline between two rows. */
  rules: number[];
  labels: ChainLabel[];
  /** The reading order of the focusable plates and chips, box then its chips. */
  order: string[];
  /** Materials drawn, and materials that the diagram leaves out. */
  drawn: number;
  hidden: number;
}

/** A box in the tree as the layout lays it out: one entry per drawn position in a row. */
interface Entry {
  key: string;
  kind: 'part' | 'material' | 'more';
  depth: number;
  node: ChainNode;
  parentKey: string | null;
  /** The materials this entry stands for that are not drawn below it, or for a collapsed box, all of them. */
  undrawn: number;
  claimIds: string[];
  label: string;
  tier: Tier | null;
  steps: ChainStep[];
  stepsBy: string | null;
  worldNote: boolean;
}

/** The materials under a node, the node's own included when `self` is set. */
function undrawnBelow(node: ChainNode): number {
  return node.more + node.children.reduce((total, child) => total + 1 + undrawnBelow(child), 0);
}

function entryOf(node: ChainNode, depth: number, parentKey: string | null, key: string): Entry {
  return {
    key,
    kind: depth === 0 ? 'part' : 'material',
    depth,
    node,
    parentKey,
    undrawn: 0,
    claimIds: node.claimIds,
    label: node.label,
    tier: depth === 0 ? null : node.tier,
    steps: node.steps,
    stepsBy: node.stepsBy,
    worldNote: depth > 0 && node.worldNote,
  };
}

/**
 * The rows of the chain, top down. Row 0 is the part. Each row holds the children of the row above, in
 * the order the model gives them. A row keeps its first four boxes; a fifth and later collapse into one
 * "+N more" box at the end of the row, hanging from the parent of the first box it hides. Rows below the
 * fifth are not drawn; a box above them says how much lies beneath it.
 */
function buildRows(root: ChainNode): Entry[][] {
  const m = CHAIN_METRICS;
  const first = entryOf(root, 0, null, root.id);
  const rows: Entry[][] = [[first]];
  let frontier: Entry[] = [first];
  for (let depth = 1; depth < m.maxRows; depth += 1) {
    const candidates = frontier.flatMap((parent) =>
      parent.node.children.map((child) => ({ child, parent })),
    );
    if (candidates.length === 0) {
      break;
    }
    const kept = candidates
      .slice(0, m.maxNodes)
      .map(({ child, parent }) => entryOf(child, depth, parent.key, `${parent.key}/${child.id}`));
    const hidden = candidates.slice(m.maxNodes);
    const row = [...kept];
    if (hidden.length > 0) {
      const hiddenNodes = hidden.map(({ child }) => child);
      row.push({
        key: `${hidden[0]?.parent.key ?? ''}/more-${depth}`,
        kind: 'more',
        depth,
        node: hidden[0]?.child ?? root,
        parentKey: hidden[0]?.parent.key ?? null,
        undrawn: hidden.length,
        claimIds: hiddenNodes.flatMap((node) => node.claimIds),
        label: moreLabel(hidden.length),
        tier: null,
        steps: [],
        stepsBy: null,
        worldNote: false,
      });
    }
    rows.push(row);
    frontier = kept;
  }
  // The last row's boxes say how much lies beneath them, which the figure does not draw.
  const lastRow = rows[rows.length - 1] ?? [];
  for (const entry of lastRow) {
    if (entry.kind === 'material') {
      entry.undrawn = undrawnBelow(entry.node);
    }
  }
  return rows;
}

/** The keys of the boxes that stand in each row, and how many real materials the layout draws. */
function countDrawn(rows: readonly Entry[][]): number {
  return rows.reduce(
    (total, row) => total + row.filter((entry) => entry.kind === 'material').length,
    0,
  );
}

/** Every material under the part, drawn or not. */
function countMaterials(node: ChainNode): number {
  return node.children.reduce((total, child) => total + 1 + countMaterials(child), node.more);
}

interface RailChip {
  step: ChainStep;
  /** The chip's text, one entry per line. A step that fits its rail is one line; a longer one wraps. */
  lines: string[];
  width: number;
  height: number;
}

interface RailPlan {
  chips: RailChip[];
  lines: RailChip[][];
  /** The height of each line of chips: the tallest chip on it. */
  lineHeights: number[];
  noteText: string | null;
  noteOnLine: boolean;
  /** The rail's left edge and width, in layout px. */
  x: number;
  width: number;
}

/**
 * The chips of a rail, wrapped into lines within `width`, with its publisher note when it fits. A chip
 * whose text is wider than the rail wraps its text onto more lines inside the chip. It is never cut.
 */
function planRail(steps: readonly ChainStep[], stepsBy: string | null, x: number, width: number) {
  const m = CHAIN_METRICS;
  const inner = width - m.chipPadX * 2 - 2;
  const chips: RailChip[] = steps.map((step) => {
    const full = `${step.order} ${step.short}`;
    const lines =
      monoWidth(full) <= inner
        ? [full]
        : wrapText(full, Math.max(4, Math.floor(inner / m.monoChar)));
    const longest = Math.max(...lines.map((line) => line.length));
    const height =
      lines.length === 1
        ? m.chipHeight
        : Math.max(m.chipHeight, lines.length * m.chipTextLine + m.chipTextPad);
    return {
      step,
      lines,
      width: Math.min(width, monoWidth('0'.repeat(longest)) + m.chipPadX * 2 + 2),
      height,
    };
  });
  const lines: RailChip[][] = [];
  let line: RailChip[] = [];
  let used = 0;
  for (const chip of chips) {
    const needed = line.length === 0 ? chip.width : m.chipArrow + chip.width;
    if (line.length > 0 && used + needed > width) {
      lines.push(line);
      line = [];
      used = 0;
    }
    used += line.length === 0 ? chip.width : m.chipArrow + chip.width;
    line.push(chip);
  }
  if (line.length > 0) {
    lines.push(line);
  }
  const lineHeights = lines.map((entry) =>
    Math.max(m.chipHeight, ...entry.map((chip) => chip.height)),
  );
  let noteText: string | null = null;
  let noteOnLine = false;
  if (stepsBy !== null && lines.length > 0) {
    const text = `as described by ${stepsBy}`;
    const last = lines[lines.length - 1] ?? [];
    const lastUsed = last.reduce(
      (total, chip, index) => total + chip.width + (index > 0 ? m.chipArrow : 0),
      0,
    );
    if (lastUsed + m.chipArrow * 2 + monoWidth(text) <= width) {
      noteText = text;
      noteOnLine = true;
    } else {
      noteText = text;
    }
  }
  return { chips, lines, lineHeights, noteText, noteOnLine, x, width };
}

/** The text of a box at its width: the name in lines, and the mono notes beneath it. */
function boxText(entry: Entry, width: number) {
  const m = CHAIN_METRICS;
  const inner = width - m.boxPadX * 2;
  const nameLines = wrapText(entry.label, Math.max(4, Math.floor(inner / m.nameChar)));
  const notes: string[] = [];
  if (entry.kind === 'part' && entry.node.processScope !== null) {
    notes.push(...wrapText(entry.node.processScope, Math.max(6, Math.floor(inner / m.monoChar))));
  }
  if (entry.worldNote) {
    notes.push(...wrapText(WORLD_NOTE, Math.max(6, Math.floor(inner / m.monoChar))));
  }
  if (entry.kind === 'material' && entry.undrawn > 0) {
    notes.push(`${entry.undrawn} further ${entry.undrawn === 1 ? 'input' : 'inputs'}`);
  }
  const tierText =
    entry.kind === 'part'
      ? 'part'
      : entry.kind === 'more'
        ? 'not drawn'
        : entry.tier === null
          ? 'probable'
          : entry.node.scopeLabel;
  return { nameLines, notes, tierText };
}

function boxHeightOf(nameLines: number, notes: number): number {
  const m = CHAIN_METRICS;
  return (
    m.boxTop + m.tierLine + m.nameGap + nameLines * m.nameLine + notes * m.noteLine + m.boxPadBottom
  );
}

/**
 * Centres for a row of boxes, each `pitch` apart, that stay in [lo, hi]. Each box wants its ideal
 * centre (its parent's), and the order of the row is kept. Two passes: push right, then pull back.
 */
export function spreadCentres(
  ideals: readonly number[],
  width: number,
  lo: number,
  hi: number,
): number[] {
  const pitch = width + CHAIN_METRICS.gap;
  const count = ideals.length;
  const c = ideals.map((ideal) => Math.min(hi, Math.max(lo, ideal)));
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 1; i < count; i += 1) {
      c[i] = Math.max(c[i] ?? lo, (c[i - 1] ?? lo) + pitch);
    }
    if ((c[count - 1] ?? lo) > hi) {
      c[count - 1] = hi;
      for (let i = count - 2; i >= 0; i -= 1) {
        c[i] = Math.min(c[i] ?? hi, (c[i + 1] ?? hi) - pitch);
      }
    }
    if ((c[0] ?? lo) < lo) {
      c[0] = lo;
    }
  }
  return c;
}

/** One line of boxes in a row: all of a row on a plate wide enough, or two across on a narrow one. */
interface Band {
  depth: number;
  first: boolean;
  entries: Entry[];
  top: number;
  height: number;
  /** Set once the band is placed. */
  busY: number;
  boxHeight: number;
  railBlock: number;
  need: number;
}

/** The height a band needs for its boxes and rails, with the bus under them. */
function needOf(boxHeight: number, railBlock: number): number {
  const m = CHAIN_METRICS;
  return (
    m.boxTop + boxHeight + (railBlock > 0 ? m.railGap + railBlock : 0) + m.busGap + m.rowBottom
  );
}

/**
 * The heights of the rows on a plate of `total` px. Each row takes its share of the plate, a row that
 * needs more takes what it needs, and the rows that need less give up the difference. No row is below
 * CHAIN_METRICS.minRow, unless the plate cannot hold that.
 */
export function rowHeights(needs: readonly number[], total: number): number[] {
  const min = CHAIN_METRICS.minRow;
  const fill = (level: number) => needs.reduce((sum, need) => sum + Math.max(need, level), 0);
  if (fill(min) >= total) {
    return needs.map((need) => Math.max(need, min));
  }
  let lo: number = min;
  let hi = total;
  for (let step = 0; step < 60; step += 1) {
    const mid = (lo + hi) / 2;
    if (fill(mid) > total) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  const heights = needs.map((need) => Math.max(need, lo));
  const slack = total - heights.reduce((sum, height) => sum + height, 0);
  const last = heights.length - 1;
  if (last >= 0) {
    heights[last] = (heights[last] ?? 0) + Math.max(0, slack);
  }
  return heights;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * The chain laid out for a plate of `box` px. The part is the first row, its materials the next, and so
 * on down to CHAIN_METRICS.maxRows. A row takes as much height as its boxes and rails need; the rows of
 * a plate share its height, and a row that needs more than its share grows while the others shrink, to
 * no less than CHAIN_METRICS.minRow. On a narrow plate the rows wrap two boxes across and stack, each
 * row as tall as it needs, and the elbows are drawn only where they cannot cross a box.
 *
 * Boxes sit under their parents where the row allows it. Each parent has one trunk from its bottom
 * centre down to a bus, and each child one drop from the bus to its top centre. A parent's rail sits to
 * the right of its trunk, and a leaf's rail under its own box, so no line runs through a rail.
 *
 * Pure: the same model and box always give the same layout.
 */
export function layoutChain(
  model: { root: ChainNode },
  box: { width: number; height: number },
): ChainLayout {
  const m = CHAIN_METRICS;
  const narrow = box.width < m.narrowBelow;
  const rows = buildRows(model.root);
  const drawn = countDrawn(rows);
  const hidden = countMaterials(model.root) - drawn;

  const perLine = narrow ? m.narrowPerLine : m.maxNodes + 1;
  const bands: Band[] = [];
  rows.forEach((entries, depth) => {
    for (let index = 0; index < entries.length; index += perLine) {
      bands.push({
        depth,
        first: index === 0,
        entries: entries.slice(index, index + perLine),
        top: 0,
        height: 0,
        busY: 0,
        boxHeight: 0,
        railBlock: 0,
        need: 0,
      });
    }
  });

  const left = m.gutter + 4;
  const right = box.width - m.edge;
  const centreOf = new Map<string, number>();
  const xOf = new Map<string, { left: number; width: number }>();
  const boxes: ChainBox[] = [];
  const chips: ChainChip[] = [];
  const notes: ChainRailNote[] = [];
  const arrows: string[] = [];
  const order: string[] = [];

  // Pass one: x positions, box text and rail plans, band by band from the top.
  for (const band of bands) {
    const count = band.entries.length;
    const width = Math.min(m.maxWidth, (right - left - (count - 1) * m.gap) / count);
    const ideals = band.entries.map((entry) =>
      entry.parentKey !== null
        ? (centreOf.get(entry.parentKey) ?? (left + right) / 2)
        : (left + right) / 2,
    );
    const centres = spreadCentres(ideals, width, left + width / 2, right - width / 2);
    band.entries.forEach((entry, index) => {
      const cx = centres[index] ?? (left + right) / 2;
      centreOf.set(entry.key, cx);
      xOf.set(entry.key, { left: cx - width / 2, width });
    });
    const texts = band.entries.map((entry) => boxText(entry, width));
    band.boxHeight = Math.max(
      ...texts.map((text) => boxHeightOf(text.nameLines.length, text.notes.length)),
    );
  }

  const childKeys = new Map<string, string[]>();
  rows.forEach((row) => {
    row.forEach((entry) => {
      if (entry.parentKey !== null) {
        childKeys.set(entry.parentKey, [...(childKeys.get(entry.parentKey) ?? []), entry.key]);
      }
    });
  });

  // A trunk is drawn for a box with children: on a wide plate always; on a narrow one only when the
  // parent is the last line of its row and its children stand on one line, so no elbow crosses a box.
  const bandsOfRow = (depth: number) => bands.filter((item) => item.depth === depth);
  const drawsTrunk = (key: string, band: Band): boolean => {
    if ((childKeys.get(key) ?? []).length === 0) {
      return false;
    }
    if (!narrow) {
      return true;
    }
    const row = bandsOfRow(band.depth);
    return row.at(-1) === band && bandsOfRow(band.depth + 1).length === 1;
  };
  // Rails: a box's rail sits right of its trunk when it has children, otherwise under its own box.
  interface RailSpec {
    entry: Entry;
    plan: RailPlan;
  }
  const rails = new Map<string, RailSpec>();
  for (const band of bands) {
    band.entries.forEach((entry, index) => {
      if (entry.kind === 'more' || entry.steps.length === 0) {
        return;
      }
      const slot = xOf.get(entry.key);
      if (slot === undefined) {
        return;
      }
      const cx = centreOf.get(entry.key) ?? slot.left + slot.width / 2;
      const hasChildren = drawsTrunk(entry.key, band);
      const next = band.entries[index + 1];
      const nextLeft = next === undefined ? undefined : xOf.get(next.key)?.left;
      const start = hasChildren ? cx + m.railIndent : slot.left;
      const end = nextLeft === undefined ? right : nextLeft - m.gap;
      const span = Math.max(end - start, 60);
      const plan = planRail(entry.steps, entry.stepsBy, start, span);
      rails.set(entry.key, { entry, plan });
    });
  }

  // Band heights, from the boxes and their rails.
  for (const band of bands) {
    band.railBlock = Math.max(
      0,
      ...band.entries.map((entry) => {
        const spec = rails.get(entry.key);
        if (spec === undefined) {
          return 0;
        }
        const heights = spec.plan.lineHeights;
        return (
          heights.reduce((total, height) => total + height, 0) +
          (heights.length - 1) * m.chipLineGap
        );
      }),
    );
    band.need = needOf(band.boxHeight, band.railBlock);
  }

  if (narrow) {
    // A narrow plate has no height of its own: each line of boxes takes what it needs.
    let y = 0;
    for (const band of bands) {
      band.top = y;
      band.height = band.need;
      y += band.need;
    }
  } else {
    const heights = rowHeights(
      bands.map((band) => band.need),
      box.height,
    );
    let y = 0;
    bands.forEach((band, index) => {
      band.top = y;
      band.height = heights[index] ?? band.need;
      y += band.height;
    });
  }
  const last = bands[bands.length - 1];
  const totalHeight = last === undefined ? 0 : last.top + last.height;
  const layoutHeight = narrow ? totalHeight : Math.max(box.height, totalHeight);

  // Place boxes, rails and chips. The bus of a band sits near its bottom.
  for (const band of bands) {
    band.busY = band.top + band.height - m.rowBottom;
    const boxTop = band.top + m.boxTop;
    band.entries.forEach((entry) => {
      const slot = xOf.get(entry.key);
      if (slot === undefined) {
        return;
      }
      const texts = boxText(entry, slot.width);
      const box: ChainBox = {
        id: entry.key,
        kind: entry.kind,
        depth: entry.depth,
        label: entry.label,
        nameLines: texts.nameLines,
        tierText: texts.tierText,
        tier: entry.kind === 'part' ? null : entry.tier,
        notes: texts.notes,
        claimIds: entry.claimIds,
        steps: entry.steps,
        stepsBy: entry.stepsBy,
        noteHidden: false,
        parentId: entry.parentKey,
        undrawn: entry.undrawn,
        x: round(slot.left),
        y: round(boxTop),
        width: round(slot.width),
        height: round(band.boxHeight),
        railNote: null,
      };
      boxes.push(box);
      order.push(box.id);
      const spec = rails.get(entry.key);
      if (spec === undefined) {
        return;
      }
      const railTop = boxTop + band.boxHeight + m.railGap;
      let lineTop = railTop;
      spec.plan.lines.forEach((line, lineIndex) => {
        let cursor = spec.plan.x;
        const lineHeight = spec.plan.lineHeights[lineIndex] ?? m.chipHeight;
        const mid = lineTop + lineHeight / 2;
        line.forEach((chip, chipIndex) => {
          if (chipIndex > 0) {
            const from = cursor + 2;
            const to = cursor + m.chipArrow - 2;
            arrows.push(
              `M${round(from)} ${round(mid)} H${round(to)} M${round(to - 3)} ${round(mid - 3)} L${round(to)} ${round(mid)} L${round(to - 3)} ${round(mid + 3)}`,
            );
            cursor += m.chipArrow;
          }
          const placed: ChainChip = {
            id: `${entry.key}#${chip.step.id}`,
            boxId: entry.key,
            number: chip.step.order,
            label: chip.lines.join(' '),
            lines: chip.lines,
            title: chip.step.title,
            tier: chip.step.tier,
            claimIds: chip.step.claimIds,
            x: round(cursor),
            y: round(lineTop + (lineHeight - chip.height) / 2),
            width: round(chip.width),
            height: chip.height,
          };
          chips.push(placed);
          order.push(placed.id);
          cursor += chip.width;
        });
        if (
          lineIndex === spec.plan.lines.length - 1 &&
          spec.plan.noteOnLine &&
          spec.plan.noteText !== null
        ) {
          notes.push({
            boxId: entry.key,
            text: spec.plan.noteText,
            x: round(cursor + m.chipArrow),
            y: round(mid - 6),
          });
        }
        lineTop += lineHeight + m.chipLineGap;
      });
      if (spec.plan.noteText !== null && !spec.plan.noteOnLine) {
        box.noteHidden = true;
      }
      box.railNote = spec.plan.noteText;
    });
  }

  // The trunks and drops. Each row's bus is near its bottom; children hang from it.
  const trunks: ChainTrunk[] = [];
  const drops: ChainDrop[] = [];
  const boxById = new Map(boxes.map((box) => [box.id, box]));
  const bandOf = new Map<string, Band>();
  for (const band of bands) {
    band.entries.forEach((entry) => {
      bandOf.set(entry.key, band);
    });
  }
  const bandsOfDepth = (depth: number) => bands.filter((band) => band.depth === depth);
  for (const box of boxes) {
    const children = childKeys.get(box.id) ?? [];
    if (children.length === 0) {
      continue;
    }
    const parentBand = bandOf.get(box.id);
    if (parentBand === undefined) {
      continue;
    }
    if (narrow) {
      const lastOfRow = bandsOfDepth(box.depth).at(-1) === parentBand;
      const childRowLines = bandsOfDepth(box.depth + 1).length;
      if (!lastOfRow || childRowLines !== 1) {
        continue;
      }
    }
    const cxp = box.x + box.width / 2;
    const pBottom = box.y + box.height;
    const busY = parentBand.busY;
    const childBoxes = children
      .map((key) => boxById.get(key))
      .filter((child): child is ChainBox => child !== undefined);
    const xs = [cxp, ...childBoxes.map((child) => child.x + child.width / 2)];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    let d = `M${round(cxp)} ${round(pBottom)} V${round(busY)}`;
    if (childBoxes.length > 0) {
      d += ` M${round(minX)} ${round(busY)} H${round(maxX)}`;
    }
    trunks.push({ id: `${box.id}>trunk`, parentId: box.id, d });
    for (const child of childBoxes) {
      const cxc = child.x + child.width / 2;
      drops.push({
        id: `${box.id}>${child.id}`,
        parentId: box.id,
        childId: child.id,
        tier: child.kind === 'more' ? null : child.tier,
        more: child.kind === 'more',
        d: `M${round(cxc)} ${round(busY)} V${round(child.y)}`,
      });
    }
  }

  const rules = bands.filter((band) => band.first && band.depth > 0).map((band) => round(band.top));
  const labels: ChainLabel[] = bands
    .filter((band) => band.first)
    .map((band) => ({
      depth: band.depth,
      lines: rowLabelLines(band.depth),
      x: 0,
      y: round(band.top + m.boxTop),
    }));

  return {
    narrow,
    width: round(box.width),
    height: round(layoutHeight),
    boxes,
    chips,
    notes,
    arrows,
    trunks,
    drops,
    rules,
    labels,
    order,
    drawn,
    hidden,
  };
}
