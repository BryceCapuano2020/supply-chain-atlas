import { chainTree, indexBundle, lineTier, placeRoles, type ChainTree } from '../../data';

import type { Bundle, Tier } from '../../contract/types';

/** The longest a step's title reads on its chip before it is cut at a word, in characters. */
export const STEP_TITLE_CHARS = 22;

/** One manufacturing step, numbered in the order the bundle gives it. */
export interface ChainStep {
  id: string;
  order: number;
  /** The full title, as the bundle has it. */
  title: string;
  /** The title as a plate shows it: up to its first parenthesis or comma, at most STEP_TITLE_CHARS. */
  short: string;
  tier: Tier;
  claimIds: string[];
}

/**
 * One plate of the diagram: the traced part at the top, then its materials, and each material's own
 * inputs. `children` are the materials that feed this node. Makers and their sites are not drawn
 * here (they belong to the "who makes it" beat). `tier` is the tier of the node and of the link into
 * it: cited only when every claim behind them is cited (D2). `more` counts the materials below this
 * node that the diagram does not draw; the layout shows them as one "+N more" plate.
 */
export interface ChainNode {
  id: string;
  label: string;
  tier: Tier;
  /** Every claim behind the plate: its own, its link, and its manufacturing steps. */
  claimIds: string[];
  /** A material that has a country-level world production marker: a note, never a pin. */
  worldNote: boolean;
  steps: ChainStep[];
  /** The one source that describes the steps, by its publisher, when the steps have one. */
  stepsBy: string | null;
  children: ChainNode[];
  more: number;
}

export interface ChainModel {
  root: ChainNode;
}

/**
 * A step's title as its chip shows it: the words before its first parenthesis or comma, cut at a word
 * boundary to `max` characters, ellipsis included, when it is still longer.
 */
export function shortStepTitle(title: string, max = STEP_TITLE_CHARS): string {
  const trimmed = title.trim();
  const head = (trimmed.split(/[(,]/)[0] ?? trimmed).trim();
  const base = head === '' ? trimmed : head;
  if (base.length <= max) {
    return base;
  }
  const cut = base
    .slice(0, max - 1)
    .replace(/\s+\S*$/, '')
    .trimEnd();
  return `${cut}…`;
}

/**
 * The materials of one part as a diagram model, from `chainTree`. Makers and their company sites are
 * dropped with their branch, so the diagram is materials only. Null when the node is not in the
 * bundle.
 */
export function buildChainModel(bundle: Bundle, nodeId: string): ChainModel | null {
  const tree = chainTree(bundle, nodeId);
  if (tree === null) {
    return null;
  }
  const { claims } = indexBundle(bundle);
  const roles = placeRoles(bundle);
  const worldNodes = new Set(
    bundle.places
      .filter((place) => roles.get(place.id) === 'industry')
      .flatMap((place) => place.node_ids),
  );
  const publisherOf = new Map(bundle.sources.map((source) => [source.id, source.publisher]));

  const stepsByOf = (claimIds: readonly string[]): string | null => {
    const publishers = new Set<string>();
    for (const id of claimIds) {
      for (const citation of claims.get(id)?.citations ?? []) {
        const publisher = publisherOf.get(citation.source_id);
        if (publisher !== undefined) {
          publishers.add(publisher);
        }
      }
    }
    return publishers.size === 1 ? ([...publishers][0] ?? null) : null;
  };

  const convert = (item: ChainTree, isRoot: boolean): ChainNode => {
    const own = item.node.claim_ids;
    const via = item.viaEdge?.claim_ids ?? [];
    const steps: ChainStep[] = [...item.processes]
      .sort((a, b) => a.order - b.order)
      .map((step) => ({
        id: step.id,
        order: step.order,
        title: step.title,
        short: shortStepTitle(step.title),
        tier: lineTier(step.claim_ids, claims),
        claimIds: [...step.claim_ids],
      }));
    const stepClaims = steps.flatMap((step) => step.claimIds);
    return {
      id: item.node.id,
      label: item.node.label,
      tier: lineTier([...own, ...via], claims),
      claimIds: [...new Set([...own, ...via, ...stepClaims])],
      worldNote: !isRoot && worldNodes.has(item.node.id),
      steps,
      stepsBy: steps.length === 0 ? null : stepsByOf(stepClaims),
      children: item.children
        .filter((child) => child.kind === 'material')
        .map((child) => convert(child, false)),
      more: 0,
    };
  };

  return { root: convert(tree, true) };
}

/** The tiers of the plates a chain draws, cited and probable, in that order. Never a maker or a site. */
export function chainTiers(model: ChainModel): Tier[] {
  const tiers = new Set<Tier>();
  const walk = (node: ChainNode) => {
    for (const child of node.children) {
      tiers.add(child.tier);
      walk(child);
    }
  };
  walk(model.root);
  return (['cited', 'probable'] as const).filter((tier) => tiers.has(tier));
}
