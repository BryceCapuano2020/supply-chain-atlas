import { CONFLICT_VALUE_MAX_CHARS } from './schema';

import type { Bundle, Claim, Edge, Place, Snapshot, Source, Tier } from './types';

/**
 * Checks that need more than one entity, which the zod schema cannot express. Returns one message
 * per problem, prefixed with the path, or an empty list. It ports the integrity gate's rules across
 * entities (packages/validator, rules_v1 to rules_v5), so that the app and the gate reach the same
 * verdict on every bundle the parity corpus holds (tests/corpus).
 *
 * Two rules stay in the gate only. snapshot_hash_mismatch needs SHA-256, which is asynchronous in
 * the browser, and the gate is the authority for it; the app checks that a snapshot is present and
 * its quote is in it. The warning snapshot_unverified_capture is reported by the gate alone.
 */
export function validateBundle(bundle: Bundle): string[] {
  return validateBundleAt(bundle, Date.now());
}

/** validateBundle with the validation moment given, so a test can fix it. */
export function validateBundleAt(bundle: Bundle, now: number): string[] {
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
    if (timestampInFuture(source.retrieved_at, now)) {
      report(
        `sources.${i}.retrieved_at`,
        'timestamp is later than the validation time plus one day',
      );
    }
  });

  bundle.snapshots.forEach((snapshot, i) => {
    const source = sources.get(snapshot.source_id);
    if (!source) {
      report(`snapshots.${i}.source_id`, `unknown source "${snapshot.source_id}"`);
    } else if (snapshot.original_url !== source.url) {
      report(`snapshots.${i}.original_url`, 'must equal the url of its source');
    }
    if (Array.from(snapshot.content).length > MAX_SNAPSHOT_CHARS) {
      report(`snapshots.${i}.content`, `must be at most ${MAX_SNAPSHOT_CHARS} characters`);
    }
    if (timestampInFuture(snapshot.retrieved_at, now)) {
      report(
        `snapshots.${i}.retrieved_at`,
        'timestamp is later than the validation time plus one day',
      );
    }
  });

  if (timestampInFuture(bundle.researched_at, now)) {
    report('researched_at', 'timestamp is later than the validation time plus one day');
  }
  if (bundle.revised_at !== undefined && timestampInFuture(bundle.revised_at, now)) {
    report('revised_at', 'timestamp is later than the validation time plus one day');
  }

  bundle.nodes.forEach((node, i) => {
    if (!chainTierMatchesKind(node.kind, node.chain_tier)) {
      report(`nodes.${i}.chain_tier`, CHAIN_TIER_HINTS[node.kind]);
    }
    node.claim_ids.forEach((claimId, j) => {
      const claim = claims.get(claimId);
      if (!claim) {
        report(`nodes.${i}.claim_ids.${j}`, `unknown claim "${claimId}"`);
      } else if (claim.subject_id !== node.id) {
        report(
          `nodes.${i}.claim_ids.${j}`,
          'a node may list only claims whose subject is that node',
        );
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
  checkConflictPairs(bundle, report);

  bundle.edges.forEach((edge, i) => {
    checkEdge(edge, i, { nodes, claims, report });
  });
  checkEdgeCycles(bundle, report);

  const reached = claimsReachingPlaces(bundle);
  bundle.places.forEach((place, i) => {
    checkPlace(place, i, { nodes, claims, report });
    checkPlacePrecision(place, i, reached.get(place.id) ?? [], claims, report);
  });
  checkPlacesToFirms(bundle, report);

  bundle.processes.forEach((step, i) => {
    if (!hasNode(step.node_id)) {
      report(`processes.${i}.node_id`, `unknown node "${step.node_id}"`);
    }
    if (step.place_id !== null && !places.has(step.place_id)) {
      report(`processes.${i}.place_id`, `unknown place "${step.place_id}"`);
    }
    checkRefs(report, `processes.${i}.claim_ids`, step.claim_ids, hasClaim, 'claim', true);
    if (FIRM_KINDS.has(nodes.get(step.node_id)?.kind ?? '')) {
      checkProbableRefs(report, `processes.${i}.claim_ids`, step.claim_ids, claims);
    }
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
  checkRegistry(bundle, report);
  checkPremiseCycles(bundle, report);
  checkInferredFromProbable(bundle, report);

  return problems;
}

type Report = (path: string, message: string) => void;

const OWNER_KINDS = new Set<Source['kind']>(['owner_statement', 'owner_anecdote']);
const FIRM_KINDS = new Set<string>(['actor', 'facility']);
const INDUSTRY_KINDS = new Set<string>([
  'industry_reporting',
  'industry_data',
  'trade_statistics',
  'government_data',
]);
const MANUFACTURER_KINDS = new Set<string>(['manufacturer', 'manufacturer_catalog']);
const MANUFACTURER_OR_OWNER_KINDS = new Set<string>([
  'manufacturer',
  'manufacturer_catalog',
  'owner_anecdote',
  'owner_statement',
]);
const MAX_SNAPSHOT_CHARS = 20_000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const UNKNOWN_TERMS = [
  'unknown',
  'unverified',
  'not established',
  'unresolved',
  'cannot determine',
  'not identified',
  'not specified',
  'no source',
  'not confirmed',
  'unclear',
];
const ORIGIN_TERMS = [
  'origin',
  'manufactur',
  'factory',
  'assembl',
  'plant',
  'made in',
  'made by',
  'built in',
  'built by',
  'produced',
  'production',
  'sourced',
  'shipped from',
  'country',
];
const CHAIN_TIER_HINTS: Record<Bundle['nodes'][number]['kind'], string> = {
  product: 'a product node must have chain_tier 0',
  component: 'a component node must have chain_tier 1',
  material: 'a material node must have chain_tier 3',
  facility: 'a facility node must have chain_tier 2 or 3',
  actor: 'an actor node must have chain_tier null or 0 to 3',
};
const CHAIN_TIERS_BY_KIND: Record<Bundle['nodes'][number]['kind'], readonly (number | null)[]> = {
  product: [0],
  component: [1],
  material: [3],
  facility: [2, 3],
  actor: [null, 0, 1, 2, 3],
};

function isContextRelationship(relationship: string): boolean {
  return relationship.endsWith('_context') || relationship.endsWith('_context_only');
}

/** True when the timestamp is later than the validation moment plus one day (rule timestamp_in_future). */
function timestampInFuture(value: string, now: number): boolean {
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && parsed > now + ONE_DAY_MS;
}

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

/** Two ids that differ only by letter case are duplicates (duplicate_id_case). */
function reportDuplicates(
  name: string,
  items: readonly { id: string }[],
  report: Report,
  field = 'id',
): void {
  // Entity ids are also compared without case; SVG group ids are compared exactly (D4).
  const caseInsensitive = field === 'id';
  const seen = new Set<string>();
  const folded = new Set<string>();
  items.forEach((item, i) => {
    if (seen.has(item.id)) {
      report(`${name}.${i}.${field}`, `duplicate ${field} "${item.id}"`);
    } else if (caseInsensitive && folded.has(item.id.toLowerCase())) {
      report(`${name}.${i}.${field}`, `${field} "${item.id}" differs only by case from another`);
    }
    seen.add(item.id);
    folded.add(item.id.toLowerCase());
  });
}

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

  const kinds = new Set<string>();
  const industry: boolean[] = [];
  claim.citations.forEach((citation, j) => {
    const cpath = `${path}.citations.${j}`;
    const source = ctx.sources.get(citation.source_id);
    if (!source) {
      report(`${cpath}.source_id`, `unknown source "${citation.source_id}"`);
    } else {
      kinds.add(source.kind);
      industry.push(INDUSTRY_KINDS.has(source.kind));
    }
    const snapshot = ctx.snapshots.get(citation.snapshot_id);
    if (!snapshot) {
      report(`${cpath}.snapshot_id`, `unknown snapshot "${citation.snapshot_id}"`);
    } else if (snapshot.source_id !== citation.source_id) {
      report(`${cpath}.snapshot_id`, 'snapshot belongs to a different source than the citation');
    } else if (!normalised(snapshot.content).includes(normalised(citation.quote))) {
      report(`${cpath}.quote`, `quote is not found in snapshot "${snapshot.id}"`);
    }
  });

  if (industry.length > 0 && industry.every(Boolean) && !probable) {
    report(
      `${path}.tier`,
      "every citation of this claim is an industry or statistics source, so the claim must be tier 'probable'",
    );
  }
  checkStatusSources(claim, kinds, path, report);
  if (
    claim.status === 'unknown' &&
    !UNKNOWN_TERMS.some((term) => claim.statement.toLowerCase().includes(term))
  ) {
    report(
      `${path}.statement`,
      'unknown claims must explicitly state uncertainty or missing evidence',
    );
  }
  if (
    claim.scope === 'owner_unit' &&
    claim.status !== 'unknown' &&
    [claim.predicate, claim.value, claim.statement].some((text) =>
      ORIGIN_TERMS.some((term) => text.toLowerCase().includes(term)),
    ) &&
    !kinds.has('owner_statement')
  ) {
    report(
      `${path}.scope`,
      "company context and other-owner anecdotes cannot establish origin for this owner's unit",
    );
  }
  if (claim.status === 'inferred' && claim.premise_claim_ids.length === 0) {
    report(`${path}.premise_claim_ids`, 'inferences must identify at least one premise claim');
  }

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

/** NFC normalisation, as the gate compares quotes and snapshots (R17). */
function normalised(text: string): string {
  return text.normalize('NFC');
}

function checkStatusSources(claim: Claim, kinds: Set<string>, path: string, report: Report): void {
  if (
    claim.status === 'manufacturer_claim' &&
    ![...kinds].some((kind) => MANUFACTURER_KINDS.has(kind))
  ) {
    report(
      `${path}.citations`,
      'manufacturer_claim must cite a manufacturer or manufacturer_catalog source',
    );
  }
  if (claim.status === 'anecdotal' && !kinds.has('owner_anecdote')) {
    report(`${path}.citations`, 'anecdotal claims must cite an owner_anecdote source');
  }
  if (claim.status === 'owner_reported' && !kinds.has('owner_statement')) {
    report(`${path}.citations`, 'owner_reported claims must cite an owner_statement source');
  }
  if (
    claim.status === 'documented' &&
    kinds.size > 0 &&
    [...kinds].every((kind) => MANUFACTURER_OR_OWNER_KINDS.has(kind))
  ) {
    report(
      `${path}.status`,
      'manufacturer and owner evidence cannot be the sole support for a documented claim',
    );
  }
}

/** K1 (M5): claims linked by conflicts_with share a subject and a predicate, and each value is short. */
function checkConflictPairs(bundle: Bundle, report: Report): void {
  const claims = firstById(bundle.claims);
  bundle.claims.forEach((claim, i) => {
    if (claim.conflicts_with.length === 0) {
      return;
    }
    const path = `claims.${i}`;
    if (claim.value.length > CONFLICT_VALUE_MAX_CHARS) {
      report(
        `${path}.value`,
        `a conflicting value may be at most ${CONFLICT_VALUE_MAX_CHARS} characters`,
      );
    }
    claim.conflicts_with.forEach((otherId, j) => {
      const other = claims.get(otherId);
      if (!other || otherId === claim.id || claim.id > otherId) {
        return;
      }
      if (other.subject_id !== claim.subject_id) {
        report(`${path}.conflicts_with.${j}`, 'conflicting claims must have the same subject_id');
      }
      if (other.predicate !== claim.predicate) {
        report(`${path}.conflicts_with.${j}`, 'conflicting claims must have the same predicate');
      }
    });
  });
}

/** Every node's direct upstream nodes, through every supply edge (context edges are not supply). */
function supplyParents(bundle: Bundle): Map<string, string[]> {
  const parents = new Map<string, string[]>();
  for (const edge of bundle.edges) {
    if (isContextRelationship(edge.relationship)) {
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

interface LeadContext {
  nodes: Map<string, Bundle['nodes'][number]>;
  claims: Map<string, Claim>;
  report: Report;
}

/**
 * Schema 2.1 and 2.2 (N5, N6): each lead claim resolves, is about its node or an upstream node, is
 * not unknown, and for an upstream claim is named by a supply edge, a process or a chapter of the
 * node's chain. Each hero node has at least one lead claim.
 */
function checkLeadClaims(bundle: Bundle, ctx: LeadContext): void {
  if (bundle.schema_version === '2.0') {
    return;
  }
  const parents = supplyParents(bundle);
  bundle.nodes.forEach((node, i) => {
    const leads = node.lead_claim_ids;
    if (leads === undefined) {
      return;
    }
    const reach = upstreamOf(node.id, parents);
    const chain = new Set(reach);
    chain.add(node.id);
    const attached = attachedToChain(bundle, chain);
    leads.forEach((claimId, j) => {
      const path = `nodes.${i}.lead_claim_ids.${j}`;
      const claim = ctx.claims.get(claimId);
      if (!claim) {
        ctx.report(path, `unknown claim "${claimId}"`);
        return;
      }
      if (claim.subject_id !== node.id && !reach.has(claim.subject_id)) {
        ctx.report(path, 'a lead claim must be about its node or a node in its supply chain');
      } else if (claim.subject_id !== node.id && !attached.has(claim.id)) {
        ctx.report(
          path,
          "a lead claim about an upstream node must be named by a supply edge, a process or a chapter of this node's chain",
        );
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

/** Claims named by a supply edge that touches the chain, a process of it, or a chapter of it. */
function attachedToChain(bundle: Bundle, chain: ReadonlySet<string>): Set<string> {
  const named = new Set<string>();
  for (const edge of bundle.edges) {
    if (
      !isContextRelationship(edge.relationship) &&
      (chain.has(edge.source) || chain.has(edge.target))
    ) {
      edge.claim_ids.forEach((claimId) => named.add(claimId));
    }
  }
  for (const step of bundle.processes) {
    if (chain.has(step.node_id)) {
      step.claim_ids.forEach((claimId) => named.add(claimId));
    }
  }
  for (const chapter of bundle.chapters) {
    if (chapter.node_ids.some((nodeId) => chain.has(nodeId))) {
      chapter.claim_ids.forEach((claimId) => named.add(claimId));
    }
  }
  return named;
}

/** Schema 2.0 and later: revised_at is not earlier than researched_at (N4). */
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
    if (claim.status === 'unknown') {
      report(`${path}.claim_ids.${j}`, 'an unknown claim is a gap and may not support an edge');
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

interface EntityContext {
  nodes: Map<string, Bundle['nodes'][number]>;
  claims: Map<string, Claim>;
  report: Report;
}

/** R19b: the supply edge graph, without context edges or self-loops, has no cycle. */
function checkEdgeCycles(bundle: Bundle, report: Report): void {
  const nodes = new Set(bundle.nodes.map((node) => node.id));
  const graph = new Map<string, string[]>();
  for (const id of nodes) {
    graph.set(id, []);
  }
  for (const edge of bundle.edges) {
    if (
      isContextRelationship(edge.relationship) ||
      edge.source === edge.target ||
      !nodes.has(edge.source) ||
      !nodes.has(edge.target)
    ) {
      continue;
    }
    graph.get(edge.source)?.push(edge.target);
  }
  if (hasCycle(graph)) {
    report('edges', 'the supply edges form a cycle; supply edges must not loop back');
  }
}

/** R16b: an inference may not rest, directly or through its premises, on a probable claim. */
function checkInferredFromProbable(bundle: Bundle, report: Report): void {
  const claims = firstById(bundle.claims);
  bundle.claims.forEach((claim, i) => {
    if (claim.status !== 'inferred') {
      return;
    }
    const seen = new Set<string>([claim.id]);
    const queue = [...claim.premise_claim_ids];
    for (const premiseId of queue) {
      if (seen.has(premiseId)) {
        continue;
      }
      seen.add(premiseId);
      const premise = claims.get(premiseId);
      if (premise === undefined) {
        continue;
      }
      if (premise.tier === 'probable') {
        report(
          `claims.${i}.premise_claim_ids`,
          'an inference may not rest on a probable claim, directly or through its premises',
        );
        return;
      }
      queue.push(...premise.premise_claim_ids);
    }
  });
}

/** R15 for premise chains: the premise graph of claims has no cycle (premise_cycle). */
function checkPremiseCycles(bundle: Bundle, report: Report): void {
  const claims = new Set(bundle.claims.map((claim) => claim.id));
  const graph = new Map<string, string[]>();
  for (const claim of bundle.claims) {
    graph.set(
      claim.id,
      claim.premise_claim_ids.filter((premise) => claims.has(premise)),
    );
  }
  if (hasCycle(graph)) {
    report('claims', 'the premise graph of inferences contains a cycle');
  }
}

/** True when a directed graph has a cycle, found with an iterative depth-first search. */
function hasCycle(graph: ReadonlyMap<string, readonly string[]>): boolean {
  const state = new Map<string, 'open' | 'done'>();
  for (const start of graph.keys()) {
    if (state.has(start)) {
      continue;
    }
    const stack: { node: string; next: number }[] = [{ node: start, next: 0 }];
    state.set(start, 'open');
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (frame === undefined) {
        break;
      }
      const successors = graph.get(frame.node) ?? [];
      if (frame.next < successors.length) {
        const successor = successors[frame.next] ?? '';
        frame.next += 1;
        const seen = state.get(successor);
        if (seen === 'open') {
          return true;
        }
        if (seen === undefined) {
          state.set(successor, 'open');
          stack.push({ node: successor, next: 0 });
        }
      } else {
        state.set(frame.node, 'done');
        stack.pop();
      }
    }
  }
  return false;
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

/** R15b for places: a place that names a firm may not carry probable claims. */
function checkPlacesToFirms(bundle: Bundle, report: Report): void {
  const nodes = firstById(bundle.nodes);
  const claims = firstById(bundle.claims);
  bundle.places.forEach((place, i) => {
    const namesFirm = place.node_ids.some((nodeId) =>
      FIRM_KINDS.has(nodes.get(nodeId)?.kind ?? ''),
    );
    if (namesFirm) {
      checkProbableRefs(report, `places.${i}.claim_ids`, place.claim_ids, claims);
    }
  });
}

/** R15b: a probable claim is not referenced through a firm (process, route or place). */
function checkProbableRefs(
  report: Report,
  path: string,
  refs: readonly string[],
  claims: Map<string, Claim>,
): void {
  refs.forEach((ref, j) => {
    if (claims.get(ref)?.tier === 'probable') {
      report(`${path}.${j}`, 'a probable claim may not be referenced through an actor or facility');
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
  const namesFirm = route.node_ids.some((nodeId) =>
    FIRM_KINDS.has(ctx.nodes.get(nodeId)?.kind ?? ''),
  );
  if (namesFirm) {
    checkProbableRefs(report, `${path}.claim_ids`, route.claim_ids, ctx.claims);
  }
  for (const ref of route.claim_ids) {
    if (ctx.claims.get(ref)?.status === 'unknown') {
      report(`${path}.claim_ids`, 'an unknown claim is a gap and may not support a route');
    }
  }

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

/**
 * Schema 2.2 registry rules (rules_v5.check_registry_fields). An actor needs a maker record, and
 * every place needs a place record, unless it is local with a reason. Only an actor or a facility
 * carries a maker id; only a facility carries a place id. The catalogue checks are in the gate.
 */
function checkRegistry(bundle: Bundle, report: Report): void {
  if (bundle.schema_version !== '2.2') {
    return;
  }
  bundle.nodes.forEach((node, i) => {
    const path = `nodes.${i}`;
    if (node.registry_id !== undefined && node.kind !== 'actor' && node.kind !== 'facility') {
      report(`${path}.registry_id`, 'registry_id belongs on an actor or facility node');
    }
    if (node.place_registry_id !== undefined && node.kind !== 'facility') {
      report(`${path}.place_registry_id`, 'place_registry_id belongs on a facility node');
    }
    if (
      (node.registry !== undefined || node.registry_reason !== undefined) &&
      node.kind !== 'actor'
    ) {
      report(`${path}.registry`, 'the registry marker belongs on an actor node or a place');
    }
    checkMarker(path, node, report);
    if (node.kind === 'actor' && node.registry_id === undefined && node.registry !== 'local') {
      report(path, "an actor needs a registry_id, or registry 'local' with a registry_reason");
    }
  });
  bundle.places.forEach((place, i) => {
    const path = `places.${i}`;
    checkMarker(path, place, report);
    if (place.registry_id === undefined && place.registry !== 'local') {
      report(path, "a place needs a registry_id, or registry 'local' with a registry_reason");
    }
  });
}

function checkMarker(
  path: string,
  record: {
    registry?: 'local' | undefined;
    registry_id?: string | undefined;
    registry_reason?: string | undefined;
  },
  report: Report,
): void {
  if (record.registry_reason !== undefined && record.registry !== 'local') {
    report(`${path}.registry_reason`, "registry_reason belongs with registry 'local'");
  }
  if (record.registry === 'local') {
    if (record.registry_id !== undefined) {
      report(path, 'an entity has a registry id or is local, not both');
    }
    if (record.registry_reason === undefined || record.registry_reason.trim() === '') {
      report(`${path}.registry_reason`, 'a local entity needs a registry_reason');
    }
  }
}
