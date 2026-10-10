import { statementCounts } from '../../data/statements';

import { testBikeBundle } from './bundle';
import { testKettleBundle } from './kettle';

import type { CatalogEntry } from '../../contract/schema';
import type { Bundle } from '../../contract/types';

/**
 * TEST FIXTURE. The catalog entry of a test bundle, derived from the bundle with the same rules as
 * scripts/sync_products.py (catalog_entry), so a number, title or count in a test always agrees with the
 * bundle it stands for. The kettle's number is the one in its bundle.
 */
export function catalogEntryOf(bundle: Bundle): CatalogEntry {
  const labels = new Map(bundle.nodes.map((node) => [node.id, node.label]));
  const statements = statementCounts(bundle);
  return {
    id: bundle.id,
    title: bundle.title,
    subtitle: bundle.subtitle,
    schema_version: bundle.schema_version,
    number: bundle.number,
    category: bundle.category,
    summary: bundle.summary,
    researched_at: bundle.researched_at,
    revised_at: bundle.revised_at,
    counts: {
      parts: new Set(bundle.illustration.parts.map((part) => part.node_id)).size,
      sources: bundle.sources.length,
      cited: bundle.claims.filter((claim) => claim.tier === 'cited').length,
      probable: bundle.claims.filter((claim) => claim.tier === 'probable').length,
      open_questions: bundle.gaps.length,
      places: bundle.places.length,
      object_cited: statements.object.cited,
      object_probable: statements.object.probable,
      context_cited: statements.context.cited,
      context_probable: statements.context.probable,
    },
    hero_labels: bundle.hero_node_ids.map((id) => labels.get(id) ?? id),
    illustration_path: `${bundle.id}/${bundle.illustration.asset}`,
    illustration_view_box: bundle.illustration.view_box,
    maker_registry_ids: [
      ...new Set(bundle.nodes.flatMap((node) => (node.registry_id ? [node.registry_id] : []))),
    ].sort(),
  };
}

export const testBikeEntry: CatalogEntry = catalogEntryOf(testBikeBundle);
export const testKettleEntry: CatalogEntry = catalogEntryOf(testKettleBundle);
