import { isContextRelationship } from '../../data';

import type { Bundle, Edge, Place } from '../../contract/types';

/**
 * How a located place is drawn on the globe.
 *
 * - `purchase`: where the product was sold.
 * - `site`: a facility. It is drawn as a candidate site only when it is one for the step (E1, see
 *   `GlobeOptions.sitePlaceIds`); otherwise it is a quiet dot.
 * - `company`: a maker's own address. It is a small grey square, never a candidate site, never
 *   joined to a part, and never counted.
 * - `context`: a place reached only through context relationships (E3). Never joined to a part.
 * - `industry`: a country total for industry statistics.
 * - `place`: any other located place.
 */
export type GlobeRole = 'purchase' | 'site' | 'company' | 'context' | 'industry' | 'place';

/** The role of every place in the bundle. Purchase wins, then context, then industry totals, then sites, then company addresses. */
export function globeRoles(bundle: Bundle): Map<string, GlobeRole> {
  const kinds = new Map(bundle.nodes.map((node) => [node.id, node.kind]));
  const products = new Set(bundle.nodes.filter((node) => node.kind === 'product').map((n) => n.id));
  const touching = new Map<string, Edge[]>();
  for (const edge of bundle.edges) {
    for (const id of [edge.source, edge.target]) {
      touching.set(id, [...(touching.get(id) ?? []), edge]);
    }
  }
  // A place is context when every one of its nodes is reached only through context relationships.
  const onlyContext = (nodeIds: readonly string[]): boolean =>
    nodeIds.length > 0 &&
    nodeIds.every((nodeId) => {
      const edges = touching.get(nodeId) ?? [];
      return edges.length > 0 && edges.every((edge) => isContextRelationship(edge.relationship));
    });

  const roleOf = (place: Place): GlobeRole => {
    if (place.node_ids.some((id) => products.has(id))) {
      return 'purchase';
    }
    if (onlyContext(place.node_ids)) {
      return 'context';
    }
    if (place.precision === 'country') {
      return 'industry';
    }
    const nodeKinds = place.node_ids.map((id) => kinds.get(id));
    if (nodeKinds.includes('facility')) {
      return 'site';
    }
    if (nodeKinds.includes('actor')) {
      // A place a source gives as company context (its role ends in `_context`) is context, not an address.
      return place.role.endsWith('_context') ? 'context' : 'company';
    }
    return 'place';
  };
  return new Map(bundle.places.map((place) => [place.id, roleOf(place)]));
}

/** The maker a company address belongs to, by its label, for "{maker}: company address". */
export function companyLabelOf(bundle: Bundle, place: Place): string {
  const actor = bundle.nodes.find(
    (node) => node.kind === 'actor' && place.node_ids.includes(node.id),
  );
  return actor?.label ?? place.label;
}
