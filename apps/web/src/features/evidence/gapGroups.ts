import type { Bundle, Gap } from '../../contract/types';

export interface GapGroup {
  /** The node the group is named after, or null for gaps that name no part. */
  nodeId: string | null;
  label: string;
  gaps: Gap[];
}

export const WHOLE_PRODUCT_LABEL = 'Whole product';

/**
 * Open questions grouped by the part they are filed under: the first node a gap names. Gaps that
 * name no node form a whole-product group. Groups are the largest first, then by label. Every
 * gap appears in exactly one group.
 */
export function groupGaps(bundle: Bundle): GapGroup[] {
  const labels = new Map(bundle.nodes.map((node) => [node.id, node.label] as const));
  const groups = new Map<string, GapGroup>();
  for (const gap of bundle.gaps) {
    const nodeId = gap.node_ids.find((id) => labels.has(id)) ?? null;
    const key = nodeId ?? '';
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, {
        nodeId,
        label: nodeId === null ? WHOLE_PRODUCT_LABEL : (labels.get(nodeId) ?? nodeId),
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

/** Open questions shown first when a list is limited. */
export const GAP_PREVIEW_COUNT = 3;
