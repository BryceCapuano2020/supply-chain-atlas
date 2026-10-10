import type { Bundle, Claim, Edge, Place, Snapshot, Source, Tier } from './types';

/**
 * Checks that need more than one entity, which the zod schema cannot express. Returns one
 * message per problem, prefixed with the path, or an empty list. It ports the integrity gate's
 * uniqueness, reference, tier, and self-link rules, and the schema 2.1 lead-claim, hero-lead and
 * revision rules (N4 to N6). The Python gate (packages/validator) stays the authority: it also
 * checks evidence semantics (R14 to R16), node-claim subjects (R15a), supply graph cycles (R19b)
 * and snapshot hashes, none of which are repeated here.
 */
export function validateBundle(bundle: Bundle): string[] {
  const problems: string[] = [];
  const report = (path: string, message: string) => problems.push(`${path}: ${message}`);

  checkDuplicateIds(bundle, report);

  const nodes = firstById(bundle.nodes);
  const claims = firstById(bundle.claims);
  const sources = firstById(bundle.sources);
  const snapshots = firstById(bundle.snapshots);
  const places = firstById(bundle.places);
  const hasNode = (id: string) => nodes.has(id);
  const hasClaim = (id: string) => claims.has(id);

  bundle.sources.forEach((source, i) => {
    if (source.url === null && !OWNER_KINDS.has(source.kind)) {
      report(`sources.${i}.url`, 'url may be null only for owner_statement and owner_anecdote');
    }
  });

  bundle.snapshots.forEach((snapshot, i) => {
    const source = sources.get(snapshot.source_id);
    if (!source) {
      report(`snapshots.${i}.source_id`, `unknown source "${snapshot.source_id}"`);
    } else if (snapshot.original_url !== source.url) {
      report(`snapshots.${i}.original_url`, 'must equal the url of its source');
    }
  });

  bundle.nodes.forEach((node, i) => {
    if (!chainTierMatchesKind(node.kind, node.chain_tier)) {
      report(`nodes.${i}.chain_tier`, CHAIN_TIER_HINTS[node.kind]);
    }
    node.claim_ids.forEach((claimId, j) => {
      if (!claims.has(claimId)) {
        report(`nodes.${i}.claim_ids.${j}`, `unknown claim "${claimId}"`);
      }
    });
  });

  if (bundle.hero_node_ids.length === 0) {
    report('hero_node_ids', 'must list at least one component node');
  }
  bundle.hero_node_ids.forEach((nodeId, j) => {
    const node = nodes.get(nodeId);
    if (!node) {
      report(`hero_node_ids.${j}`, `unknown node "${nodeId}"`);
    } else if (node.kind !== 'component') {
      report(`hero_node_ids.${j}`, 'hero nodes must be component nodes');
    }
  });

  const partNodeIds = new Set(bundle.illustration.parts.map((part) => part.node_id));
  if (partNodeIds.size > 0) {
    bundle.hero_node_ids.forEach((nodeId, j) => {
      if (!partNodeIds.has(nodeId)) {
        report(`hero_node_ids.${j}`, `hero node "${nodeId}" needs at least one illustration part`);
      }
    });
  }

  bundle.illustration.parts.forEach((part, j) => {
    const node = nodes.get(part.node_id);
    if (!node) {
      report(`illustration.parts.${j}.node_id`, `unknown node "${part.node_id}"`);
    } else if (node.kind !== 'product' && node.kind !== 'component') {
      report(`illustration.parts.${j}.node_id`, 'parts must belong to a product or component');
    }
  });

  bundle.claims.forEach((claim, i) => {
    checkClaim(claim, i, { nodes, sources, snapshots, claims, report });
  });

  bundle.edges.forEach((edge, i) => {
    checkEdge(edge, i, { nodes, claims, report });
  });

  const reached = claimsReachingPlaces(bundle);
  bundle.places.forEach((place, i) => {
    checkPlace(place, i, { nodes, claims, report });
    checkPlacePrecision(place, i, reached.get(place.id) ?? [], claims, report);
  });

  bundle.processes.forEach((step, i) => {
    if (!hasNode(step.node_id)) {
      report(`processes.${i}.node_id`, `unknown node "${step.node_id}"`);
    }
    if (step.place_id !== null && !places.has(step.place_id)) {
      report(`processes.${i}.place_id`, `unknown place "${step.place_id}"`);
    }
    checkRefs(report, `processes.${i}.claim_ids`, step.claim_ids, hasClaim, 'claim', true);
  });
  checkUniqueOrders(bundle, report);

  bundle.routes.forEach((route, i) => {
    checkRoute(route, i, { places, nodes, claims, report });
  });

  bundle.chapters.forEach((chapter, i) => {
    checkRefs(report, `chapters.${i}.node_ids`, chapter.node_ids, hasNode, 'node', false);
    checkRefs(report, `chapters.${i}.claim_ids`, chapter.claim_ids, hasClaim, 'claim', false);
  });

  bundle.gaps.forEach((gap, i) => {
    checkRefs(report, `gaps.${i}.node_ids`, gap.node_ids, hasNode, 'node', false);
  });

  checkLeadClaims(bundle, { nodes, claims, report });
  checkRevision(bundle, report);

  return problems;
}

type Report = (path: string, message: string) => void;

interface LeadContext {
  nodes: Map<string, Bundle['nodes'][number]>;
  claims: Map<string, Claim>;
  report: Report;
}

/**
 * Schema 2.1 (N5, N6): each lead claim resolves, is about its node or an upstream node, and is not
 * unknown; each hero node has at least one lead claim. Context edges are not supply and are skipped.
 */
function checkLeadClaims(bundle: Bundle, ctx: LeadContext): void {
  if (bundle.schema_version !== '2.1') {
    return;
  }
  const parents = supplyParents(bundle);
  bundle.nodes.forEach((node, i) => {
    const leads = node.lead_claim_ids;
    if (leads === undefined) {
      return;
    }
    const reach = upstreamOf(node.id, parents);
    reach.add(node.id);
    leads.forEach((claimId, j) => {
      const path = `nodes.${i}.lead_claim_ids.${j}`;
      const claim = ctx.claims.get(claimId);
      if (!claim) {
        ctx.report(path, `unknown claim "${claimId}"`);
        return;
      }
      if (!reach.has(claim.subject_id)) {
        ctx.report(path, 'a lead claim must be about its node or a node in its supply chain');
      }
      if (claim.status === 'unknown') {
        ctx.report(path, 'a lead claim may not have status unknown');
      }
    });
  });
  bundle.hero_node_ids.forEach((nodeId, j) => {
    const node = ctx.nodes.get(nodeId);
    if (node && (node.lead_claim_ids ?? []).length === 0) {
      ctx.report(`hero_node_ids.${j}`, `hero node "${nodeId}" needs at least one lead claim`);
    }
  });
}

/** Each node's direct upstream nodes, through every supply edge (context edges are skipped). */
function supplyParents(bundle: Bundle): Map<string, string[]> {
  const parents = new Map<string, string[]>();
  for (const edge of bundle.edges) {
    if (edge.relationship.endsWith('_context') || edge.relationship.endsWith('_context_only')) {
      continue;
    }
    parents.set(edge.target, [...(parents.get(edge.target) ?? []), edge.source]);
  }
  return parents;
}

/** Every node upstream of `nodeId`, cycle-safe. The start node is not included. */
function upstreamOf(nodeId: string, parents: ReadonlyMap<string, readonly string[]>): Set<string> {
  const found = new Set<string>();
  const queue = [nodeId];
  for (const current of queue) {
    for (const parent of parents.get(current) ?? []) {
      if (parent !== nodeId && !found.has(parent)) {
        found.add(parent);
        queue.push(parent);
      }
    }
  }
  return found;
}

/** N4: revised_at is not earlier than researched_at. Both are ISO timestamps with an offset. */
function checkRevision(bundle: Bundle, report: Report): void {
  if (bundle.revised_at === undefined) {
    return;
  }
  const revised = Date.parse(bundle.revised_at);
  const researched = Date.parse(bundle.researched_at);
  if (!Number.isNaN(revised) && !Number.isNaN(researched) && revised < researched) {
    report('revised_at', 'may not be earlier than researched_at');
  }
}

const OWNER_KINDS = new Set<Source['kind']>(['owner_statement', 'owner_anecdote']);
const FIRM_KINDS = new Set<string>(['actor', 'facility']);
const CHAIN_TIER_HINTS: Record<Bundle['nodes'][number]['kind'], string> = {
  product: 'a product node must have chain_tier 0',
  component: 'a component node must have chain_tier 1',
  material: 'a material node must have chain_tier 3',
  facility: 'a facility node must have chain_tier 2 or 3',
  actor: 'an actor node must have chain_tier null or 0 to 3',
};

function firstById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (!map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return map;
}

function checkDuplicateIds(bundle: Bundle, report: Report): void {
  const collections = {
    sources: bundle.sources,
    snapshots: bundle.snapshots,
    nodes: bundle.nodes,
    claims: bundle.claims,
    edges: bundle.edges,
    places: bundle.places,
    processes: bundle.processes,
    routes: bundle.routes,
    chapters: bundle.chapters,
    gaps: bundle.gaps,
  };
  for (const [name, items] of Object.entries(collections)) {
    reportDuplicates(name, items, report);
  }
  reportDuplicates(
    'illustration.parts',
    bundle.illustration.parts.map((part) => ({ id: part.group_id })),
    report,
    'group_id',
  );
}

function reportDuplicates(
  name: string,
  items: readonly { id: string }[],
  report: Report,
  field = 'id',
): void {
  const seen = new Set<string>();
  items.forEach((item, i) => {
    if (seen.has(item.id)) {
      report(`${name}.${i}.${field}`, `duplicate ${field} "${item.id}"`);
    }
    seen.add(item.id);
  });
}

const CHAIN_TIERS_BY_KIND: Record<Bundle['nodes'][number]['kind'], readonly (number | null)[]> = {
  product: [0],
  component: [1],
  material: [3],
  facility: [2, 3],
  actor: [null, 0, 1, 2, 3],
};

function chainTierMatchesKind(
  kind: Bundle['nodes'][number]['kind'],
  chainTier: Bundle['nodes'][number]['chain_tier'],
): boolean {
  return CHAIN_TIERS_BY_KIND[kind].includes(chainTier);
}

function checkRefs(
  report: Report,
  path: string,
  refs: readonly string[],
  exists: (id: string) => boolean,
  noun: string,
  nonEmpty: boolean,
): void {
  if (nonEmpty && refs.length === 0) {
    report(path, `must list at least one ${noun}`);
  }
  refs.forEach((ref, j) => {
    if (!exists(ref)) {
      report(`${path}.${j}`, `unknown ${noun} "${ref}"`);
    }
  });
}

interface ClaimContext {
  nodes: Map<string, Bundle['nodes'][number]>;
  sources: Map<string, Source>;
  snapshots: Map<string, Snapshot>;
  claims: Map<string, Claim>;
  report: Report;
}

function checkClaim(claim: Claim, i: number, ctx: ClaimContext): void {
  const { report } = ctx;
  const path = `claims.${i}`;

  const subject = ctx.nodes.get(claim.subject_id);
  if (!subject) {
    report(`${path}.subject_id`, `unknown node "${claim.subject_id}"`);
  } else if (!subject.claim_ids.includes(claim.id)) {
    report(`${path}.subject_id`, 'subject node must list this claim in claim_ids');
  }

  const probable = claim.tier === 'probable';
  if (probable !== (claim.status === 'industry_typical')) {
    report(`${path}.tier`, "tier 'probable' must coincide with status 'industry_typical'");
  }
  if (probable !== (claim.scope === 'industry_context')) {
    report(`${path}.tier`, "tier 'probable' must coincide with scope 'industry_context'");
  }
  if (probable && subject && FIRM_KINDS.has(subject.kind)) {
    report(`${path}.subject_id`, 'industry-level (probable) claims may not sit on a firm or plant');
  }

  if (claim.status !== 'unknown' && claim.citations.length === 0) {
    report(`${path}.citations`, 'a sourced claim must cite at least one source');
  }
  claim.citations.forEach((citation, j) => {
    const cpath = `${path}.citations.${j}`;
    const source = ctx.sources.get(citation.source_id);
    if (!source) {
      report(`${cpath}.source_id`, `unknown source "${citation.source_id}"`);
    }
    const snapshot = ctx.snapshots.get(citation.snapshot_id);
    if (!snapshot) {
      report(`${cpath}.snapshot_id`, `unknown snapshot "${citation.snapshot_id}"`);
    } else if (snapshot.source_id !== citation.source_id) {
      report(`${cpath}.snapshot_id`, 'snapshot belongs to a different source than the citation');
    } else if (!snapshot.content.includes(citation.quote)) {
      report(`${cpath}.quote`, `quote is not found in snapshot "${snapshot.id}"`);
    }
  });

  checkRefs(
    report,
    `${path}.premise_claim_ids`,
    claim.premise_claim_ids,
    (id) => ctx.claims.has(id),
    'claim',
    false,
  );
  claim.conflicts_with.forEach((otherId, j) => {
    const other = ctx.claims.get(otherId);
    if (otherId === claim.id) {
      report(`${path}.conflicts_with.${j}`, 'a claim may not conflict with itself');
    } else if (!other) {
      report(`${path}.conflicts_with.${j}`, `unknown claim "${otherId}"`);
    } else if (!other.conflicts_with.includes(claim.id)) {
      report(`${path}.conflicts_with.${j}`, 'conflict links must be reciprocal');
    }
  });
}

interface EntityContext {
  nodes: Map<string, Bundle['nodes'][number]>;
  claims: Map<string, Claim>;
  report: Report;
}

function checkEdge(edge: Edge, i: number, ctx: EntityContext): void {
  const { report } = ctx;
  const path = `edges.${i}`;
  for (const field of ['source', 'target'] as const) {
    if (!ctx.nodes.has(edge[field])) {
      report(`${path}.${field}`, `unknown node "${edge[field]}"`);
    }
  }
  if (edge.source === edge.target) {
    report(path, 'an edge may not point at its own node');
  }
  if (edge.claim_ids.length === 0) {
    report(`${path}.claim_ids`, 'every edge must link at least one supporting claim');
  }

  const endpoints = new Set([edge.source, edge.target]);
  edge.claim_ids.forEach((claimId, j) => {
    const claim = ctx.claims.get(claimId);
    if (!claim) {
      report(`${path}.claim_ids.${j}`, `unknown claim "${claimId}"`);
      return;
    }
    if (!endpoints.has(claim.subject_id)) {
      report(`${path}.claim_ids.${j}`, 'an edge may only link claims about its endpoint nodes');
    }
  });

  const anyProbable = edge.claim_ids.some(
    (claimId) => ctx.claims.get(claimId)?.tier === 'probable',
  );
  if (anyProbable) {
    const firmEndpoint = [edge.source, edge.target].some((nodeId) => {
      const kind = ctx.nodes.get(nodeId)?.kind;
      return kind !== undefined && FIRM_KINDS.has(kind);
    });
    if (firmEndpoint) {
      report(path, 'an edge with any probable claim may not join an actor or facility');
    }
  }
}

function checkPlace(place: Place, i: number, ctx: EntityContext): void {
  const { report } = ctx;
  const path = `places.${i}`;
  const nodeRefs = place.node_ids.filter((nodeId) => ctx.nodes.has(nodeId));
  if (nodeRefs.length === 0) {
    report(`${path}.node_ids`, 'every place must list at least one existing node');
  }
  place.node_ids.forEach((nodeId, j) => {
    if (!ctx.nodes.has(nodeId)) {
      report(`${path}.node_ids.${j}`, `unknown node "${nodeId}"`);
    }
  });
  place.claim_ids.forEach((claimId, j) => {
    if (!ctx.claims.has(claimId)) {
      report(`${path}.claim_ids.${j}`, `unknown claim "${claimId}"`);
    }
  });
}

/** Claim ids that reach each place: its own, plus those of processes and routes that name it. */
function claimsReachingPlaces(bundle: Bundle): Map<string, string[]> {
  const reached = new Map<string, string[]>();
  const reach = (placeId: string, claimIds: readonly string[]) => {
    reached.set(placeId, [...(reached.get(placeId) ?? []), ...claimIds]);
  };
  for (const place of bundle.places) {
    reach(place.id, place.claim_ids);
  }
  for (const step of bundle.processes) {
    if (step.place_id !== null) {
      reach(step.place_id, step.claim_ids);
    }
  }
  for (const route of bundle.routes) {
    reach(route.from_place_id, route.claim_ids);
    reach(route.to_place_id, route.claim_ids);
  }
  return reached;
}

/** R13: a place reached only by probable claims may be pinned no finer than country or region. */
function checkPlacePrecision(
  place: Place,
  i: number,
  claimIds: readonly string[],
  claims: Map<string, Claim>,
  report: Report,
): void {
  const tiers = claimIds.flatMap((claimId) => {
    const claim = claims.get(claimId);
    return claim ? [claim.tier] : [];
  });
  const probableOnly = tiers.length > 0 && tiers.every((tier) => tier === 'probable');
  if (probableOnly && place.precision !== 'country' && place.precision !== 'region') {
    report(
      `places.${i}.precision`,
      "a place reached only by probable claims must have precision 'country' or 'region'",
    );
  }
}

function checkUniqueOrders(bundle: Bundle, report: Report): void {
  const seen = new Set<string>();
  bundle.processes.forEach((step, i) => {
    const key = `${step.node_id}#${step.order}`;
    if (seen.has(key)) {
      report(
        `processes.${i}.order`,
        `order ${step.order} is used twice for node "${step.node_id}"`,
      );
    }
    seen.add(key);
  });
}

interface RouteContext {
  places: Map<string, Place>;
  nodes: Map<string, Bundle['nodes'][number]>;
  claims: Map<string, Claim>;
  report: Report;
}

function checkRoute(route: Bundle['routes'][number], i: number, ctx: RouteContext): void {
  const { report } = ctx;
  const path = `routes.${i}`;
  const endpoints: string[] = [];
  for (const field of ['from_place_id', 'to_place_id'] as const) {
    const placeId = route[field];
    if (ctx.places.has(placeId)) {
      endpoints.push(placeId);
    } else {
      report(`${path}.${field}`, `unknown place "${placeId}"`);
    }
  }
  if (endpoints.length === 2 && endpoints[0] === endpoints[1]) {
    report(path, 'a route must join two different places');
  }
  checkRefs(report, `${path}.node_ids`, route.node_ids, (id) => ctx.nodes.has(id), 'node', true);
  checkRefs(
    report,
    `${path}.claim_ids`,
    route.claim_ids,
    (id) => ctx.claims.has(id),
    'claim',
    true,
  );

  const claims = route.claim_ids.flatMap((claimId) => {
    const claim = ctx.claims.get(claimId);
    return claim ? [claim] : [];
  });
  if (claims.length > 0 && claims.length === route.claim_ids.length) {
    const expected: Tier = claims.every((claim) => claim.tier === 'cited') ? 'cited' : 'probable';
    if (route.tier !== expected) {
      report(
        `${path}.tier`,
        `must be '${expected}': a route is cited only when every claim is cited`,
      );
    }
  }
}
