import { chainTree, indexBundle, lineTier, placeRoles, type ChainTree } from '../../data';
import { isDirectProcessStep } from '../../data/processApplicability';

import type { Bundle, Tier } from '../../contract/types';

/** One manufacturing step, numbered in the order the bundle gives it. */
export interface ChainStep {
  id: string;
  order: number;
  /** The full title, as the bundle has it. */
  title: string;
  /** The title as a chip shows it: the words before its first parenthesis, comma or " at ". */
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
  /** Applicability of the link into this material, independent of source support. */
  scopeLabel: string;
  processScope: string | null;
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
 * A step's title as its chip shows it: the words before its first parenthesis, its first comma, or the
 * first " at ". A chip is never cut with an ellipsis, so a title that is still long wraps on its chip.
 */
export function shortStepTitle(title: string): string {
  const trimmed = title.trim();
  const head = (trimmed.split(/\(|,| at /)[0] ?? trimmed).trim();
  return head === '' ? trimmed : head;
}

/**
 * The materials of one part as a diagram model, from `chainTree`. Makers and their company sites are
 * dropped with their branch, so the diagram is materials only. Null when the node is not in the
 * bundle.
 */
export function buildChainModel(
  bundle: Bundle,
  nodeId: string,
  options: { readerContext?: boolean } = {},
): ChainModel | null {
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
    const linkClaims = (via.length > 0 ? via : own).flatMap((id) => {
      const claim = claims.get(id);
      return claim === undefined ? [] : [claim];
    });
    const scopeLabel =
      linkClaims.length > 0 &&
      linkClaims.every((claim) => claim.scope === 'published_build' || claim.scope === 'owner_unit')
        ? 'Specified'
        : linkClaims.some((claim) => claim.scope === 'company_context')
          ? 'Company context'
          : linkClaims.some((claim) => claim.scope === 'other_units')
            ? 'Other model'
            : 'General context';
    const steps: ChainStep[] = [...item.processes]
      .sort((a, b) => a.order - b.order)
      .filter((step) => !options.readerContext || isDirectProcessStep(step, claims))
      .map((step) => ({
        id: step.id,
        order: step.order,
        title: step.title,
        short: shortStepTitle(step.title),
        tier: lineTier(step.claim_ids, claims),
        claimIds: [...step.claim_ids],
      }));
    const stepClaims = steps.flatMap((step) => step.claimIds);
    const directOwnClaims = own.filter((id) => {
      const scope = claims.get(id)?.scope;
      return scope === 'published_build' || scope === 'owner_unit';
    });
    const directLinkClaims = (via.length > 0 ? via : own).filter((id) => {
      const scope = claims.get(id)?.scope;
      return scope === 'published_build' || scope === 'owner_unit';
    });
    const readerClaimIds = isRoot
      ? [...directOwnClaims, ...stepClaims]
      : [...directLinkClaims, ...stepClaims];
    const processScopes = new Set(stepClaims.map((id) => claims.get(id)?.scope));
    const processScope =
      steps.length === 0
        ? null
        : processScopes.has('industry_context')
          ? 'General process context'
          : processScopes.has('company_context')
            ? 'Company process context'
            : processScopes.has('other_units')
              ? 'Process of another model'
              : null;
    return {
      id: item.node.id,
      label: item.node.label,
      tier: options.readerContext
        ? lineTier(isRoot ? [...directOwnClaims, ...stepClaims] : directLinkClaims, claims)
        : lineTier([...own, ...via], claims),
      scopeLabel,
      processScope,
      claimIds: [
        ...new Set(options.readerContext ? readerClaimIds : [...own, ...via, ...stepClaims]),
      ],
      worldNote: !isRoot && worldNodes.has(item.node.id),
      steps,
      stepsBy: steps.length === 0 ? null : stepsByOf(stepClaims),
      children: item.children
        .filter((child) => child.kind === 'material')
        .filter((child) => {
          if (!options.readerContext) return true;
          const linkIds = child.viaEdge?.claim_ids ?? child.node.claim_ids;
          const linkScopes = linkIds.flatMap((id) => {
            const scope = claims.get(id)?.scope;
            return scope === undefined ? [] : [scope];
          });
          return (
            linkScopes.length > 0 &&
            linkScopes.every((scope) => scope === 'published_build' || scope === 'owner_unit')
          );
        })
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

/** The materials a node holds below it, counting the ones it already says are undrawn. */
function belowCount(node: ChainNode): number {
  return node.children.reduce((sum, child) => sum + 1 + child.more + belowCount(child), 0);
}

/**
 * A chain cut to `depth` levels below the part (the part is level 0), and with or without its manufacturing
 * steps. A material beyond the depth is not drawn: its parent says how many lie beneath it, as "+N more". The
 * recording uses it to keep a chain to three rows and to draw no step chips, so the chain reads at a glance.
 */
export function limitChain(model: ChainModel, depth: number, withSteps: boolean): ChainModel {
  const cut = (node: ChainNode, level: number): ChainNode => {
    const steps = withSteps ? node.steps : [];
    if (level >= depth) {
      return { ...node, steps, children: [], more: node.more + belowCount(node) };
    }
    return { ...node, steps, children: node.children.map((child) => cut(child, level + 1)) };
  };
  return { root: cut(model.root, 0) };
}
