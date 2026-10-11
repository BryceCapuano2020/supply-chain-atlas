import { supplyChainFor } from './supply';

import type { Bundle, Gap } from '../contract/types';

/** Open questions shown first when a list is limited. */
export const GAP_PREVIEW_COUNT = 3;
export const WHOLE_PRODUCT_LABEL = 'Whole product';

export interface GapGroup {
  /** The node the group is named after, or null for gaps that name no part. */
  nodeId: string | null;
  label: string;
  gaps: Gap[];
}

/** The open questions filed under one node. */
export function gapsForNode(bundle: Bundle, nodeId: string): Gap[] {
  return bundle.gaps.filter((gap) => gap.node_ids.includes(nodeId));
}

/** The open questions that name at least one of the given nodes. */
export function gapsTouching(bundle: Bundle, nodeIds: ReadonlySet<string>): Gap[] {
  return bundle.gaps.filter((gap) => gap.node_ids.some((id) => nodeIds.has(id)));
}

/** Questions related to one part through its own claims, upstream materials, or makers. */
export function openQuestionsFor(
  bundle: Bundle,
  nodeId: string,
  beat: 'who' | 'what' = 'who',
): Gap[] {
  const chain = supplyChainFor(bundle, nodeId);
  const componentIds = new Set(
    bundle.nodes
      .filter((node) => node.kind === 'component' && node.id !== nodeId)
      .map((node) => node.id),
  );
  const direct = new Set([nodeId]);
  const materials = new Set(chain.materials.map((node) => node.id));
  const shared = new Set(chain.makers.map((node) => node.id));
  return gapsTouching(bundle, new Set([...direct, ...materials, ...shared]))
    .filter((gap) => !gap.node_ids.some((id) => componentIds.has(id)))
    .sort((a, b) => {
      const rank = (gap: Gap) => {
        if (gap.node_ids.some((id) => direct.has(id))) return 0;
        if (beat === 'what' && gap.node_ids.some((id) => materials.has(id))) return 1;
        if (beat === 'who' && /factory|maker|manufacturer|supplier/i.test(gap.title)) return 1;
        if (gap.node_ids.some((id) => materials.has(id))) return 2;
        return 3;
      };
      return rank(a) - rank(b);
    });
}

/**
 * Open questions grouped by the part they are filed under: the first node a gap names. Gaps that
 * name no node form a whole-product group. Groups are the largest first, then by label. Every
 * gap appears in exactly one group.
 */
export function groupGaps(bundle: Bundle): GapGroup[] {
  const labels = new Map(bundle.nodes.map((node) => [node.id, node.label] as const));
  const groups = new Map<string, GapGroup>();
  for (const gap of bundle.gaps) {
    // The first node the gap names that the bundle holds, with its label.
    const named = gap.node_ids.flatMap((id) => {
      const label = labels.get(id);
      return label === undefined ? [] : [{ id, label }];
    })[0];
    const key = named?.id ?? '';
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, {
        nodeId: named?.id ?? null,
        label: named?.label ?? WHOLE_PRODUCT_LABEL,
        gaps: [gap],
      });
    } else {
      existing.gaps.push(gap);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.gaps.length - a.gaps.length || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
  );
}
