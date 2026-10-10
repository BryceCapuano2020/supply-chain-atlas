import type {
  Bundle,
  BundleNode,
  Claim,
  Edge,
  Place,
  ProcessStep,
  RouteLeg,
  Tier,
} from '../../contract/types';
import { indexBundle, processesForNode } from '../../data/selectors';
import type { BundleIndex } from '../../data/selectors';
import { supplyChainFor, supplyEdges } from './supply';
import { captionLines, completeSentences, type CaptionLine } from './statements';

/** The explode caption shows the product scope's first whole sentences, as the masthead does. */
const STANDFIRST_CHARS = 200;

export type StepKind = 'intro' | 'explode' | 'part' | 'materials' | 'overview';

export interface JourneyStep {
  id: string;
  kind: StepKind;
  nodeId: string | null;
  eyebrow: string;
  title: string;
  body: string[];
  /** Complete caption statements, with the tier of each. Never truncated. */
  lines: CaptionLine[];
  claimIds: string[];
  nodeIds: string[];
  placeIds: string[];
  routeIds: string[];
  tier: Tier | null;
}

export const NO_SOURCE_LINE = 'No source in this bundle covers this step.';

const MAX_BODY_CLAIMS = 3;
const GAP_EYEBROW = 'What we could not find out';

interface StepHead {
  id: string;
  kind: StepKind;
  nodeId: string | null;
  eyebrow: string;
  title: string;
}

interface Selection {
  nodes: BundleNode[];
  edges: Edge[];
  places: Place[];
  routes: RouteLeg[];
  processes: ProcessStep[];
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}

function resolve<T>(ids: readonly string[], lookup: ReadonlyMap<string, T>): T[] {
  const found: T[] = [];
  for (const id of ids) {
    const item = lookup.get(id);
    if (item !== undefined) {
      found.push(item);
    }
  }
  return found;
}

function labelsOf(nodes: readonly BundleNode[]): string {
  return nodes.map((node) => node.label).join(', ');
}

/**
 * Collects what touches the given nodes: edges between them (plus `edgeNodeIds` as the
 * downstream end), places and routes that mention them. Routes and places pull in their own
 * endpoints and claims when the step is built.
 */
function select(
  bundle: Bundle,
  nodes: readonly BundleNode[],
  options: { processes?: ProcessStep[]; edgeNodeIds?: readonly string[] } = {},
): Selection {
  const scope = new Set(nodes.map((node) => node.id));
  const edgeScope = new Set([...scope, ...(options.edgeNodeIds ?? [])]);
  return {
    nodes: [...nodes],
    edges: supplyEdges(bundle).filter(
      (edge) => edgeScope.has(edge.source) && edgeScope.has(edge.target),
    ),
    places: bundle.places.filter((place) => place.node_ids.some((id) => scope.has(id))),
    routes: bundle.routes.filter((route) => route.node_ids.some((id) => scope.has(id))),
    processes: options.processes ?? [],
  };
}

function statementsFor(claims: readonly Claim[]): string[] {
  const ordered = [
    ...claims.filter((claim) => claim.tier === 'cited'),
    ...claims.filter((claim) => claim.tier === 'probable'),
  ];
  return ordered.slice(0, MAX_BODY_CLAIMS).map((claim) => claim.statement);
}

function gapTitles(bundle: Bundle, nodeIds: readonly string[]): string[] {
  const scope = new Set(nodeIds);
  return bundle.gaps
    .filter((gap) => gap.node_ids.some((id) => scope.has(id)))
    .map((gap) => gap.title);
}

function bodyFor(
  bundle: Bundle,
  claims: readonly Claim[],
  nodeIds: readonly string[],
  explainGaps: boolean,
): string[] {
  const lines = statementsFor(claims);
  if (explainGaps || lines.length === 0) {
    lines.push(...gapTitles(bundle, nodeIds));
  }
  return lines.length > 0 ? lines : [NO_SOURCE_LINE];
}

/** Caption lines: complete statements first, then open questions when there are none to show. */
function linesFor(
  bundle: Bundle,
  claims: readonly Claim[],
  nodeIds: readonly string[],
  explainGaps: boolean,
): CaptionLine[] {
  const lines = captionLines(claims);
  if (explainGaps || lines.length === 0) {
    const gaps = gapTitles(bundle, nodeIds).map((text) => ({ text, tier: null }));
    lines.push(...gaps.slice(0, Math.max(0, 2 - lines.length)));
  }
  return lines.length > 0 ? lines : [{ text: NO_SOURCE_LINE, tier: null }];
}

function tierOf(claims: readonly Claim[]): Tier | null {
  if (claims.length === 0) {
    return null;
  }
  return claims.some((claim) => claim.tier === 'probable') ? 'probable' : 'cited';
}

function buildStep(
  bundle: Bundle,
  index: BundleIndex,
  head: StepHead,
  selection: Selection,
  explainGaps: boolean,
): JourneyStep {
  const nodeIds = unique(selection.nodes.map((node) => node.id));
  const routeIds = unique(selection.routes.map((route) => route.id));
  const placeIds = unique([
    ...selection.places.map((place) => place.id),
    ...selection.routes.flatMap((route) => [route.from_place_id, route.to_place_id]),
    ...selection.processes.flatMap((step) => (step.place_id === null ? [] : [step.place_id])),
  ]);
  const places = resolve(placeIds, index.places);
  const claims = resolve(
    unique([
      ...selection.nodes.flatMap((node) => node.claim_ids),
      ...selection.edges.flatMap((edge) => edge.claim_ids),
      ...selection.routes.flatMap((route) => route.claim_ids),
      ...selection.processes.flatMap((step) => step.claim_ids),
      ...places.flatMap((place) => place.claim_ids),
    ]),
    index.claims,
  );

  return {
    ...head,
    body: bodyFor(bundle, claims, nodeIds, explainGaps),
    lines: linesFor(bundle, claims, nodeIds, explainGaps),
    claimIds: claims.map((claim) => claim.id),
    nodeIds,
    placeIds: places.map((place) => place.id),
    routeIds,
    tier: tierOf(claims),
  };
}

function textBody(...parts: readonly string[]): string[] {
  const lines = parts.filter((part) => part.trim().length > 0);
  return lines.length > 0 ? lines : [NO_SOURCE_LINE];
}

function partStep(
  bundle: Bundle,
  index: BundleIndex,
  hero: BundleNode,
  upstream: readonly BundleNode[],
  position: number,
  total: number,
): JourneyStep {
  const step = buildStep(
    bundle,
    index,
    {
      id: `part-${hero.id}`,
      kind: 'part',
      nodeId: hero.id,
      eyebrow: `Part ${position} of ${total}`,
      title: hero.label,
    },
    select(bundle, [hero, ...upstream]),
    upstream.length === 0,
  );
  if (upstream.length > 0 || step.claimIds.length > 0) {
    return step;
  }
  return { ...step, eyebrow: `${step.eyebrow} · ${GAP_EYEBROW}` };
}

function materialsStep(
  bundle: Bundle,
  index: BundleIndex,
  hero: BundleNode,
  materials: readonly BundleNode[],
): JourneyStep {
  return buildStep(
    bundle,
    index,
    {
      id: `materials-${hero.id}`,
      kind: 'materials',
      nodeId: hero.id,
      eyebrow: 'Materials',
      // The title names the part; the materials are listed in the body and the evidence.
      title: hero.label,
    },
    select(bundle, materials, {
      processes: processesForNode(bundle, hero.id),
      edgeNodeIds: [hero.id],
    }),
    false,
  );
}

function overviewStep(bundle: Bundle, index: BundleIndex): JourneyStep {
  return buildStep(
    bundle,
    index,
    { id: 'overview', kind: 'overview', nodeId: null, eyebrow: 'Overview', title: bundle.title },
    {
      nodes: bundle.nodes,
      edges: supplyEdges(bundle),
      places: bundle.places,
      routes: bundle.routes,
      processes: bundle.processes,
    },
    false,
  );
}

/**
 * The ordered story for a bundle: intro, exploded view, then for each hero component a `part`
 * step (who makes it, candidate sites and where) and, when there is a tier-3 chain, a `materials`
 * step, then an overview. Context-only relationships are not supply links and are left out. Every string shown comes from bundle content.
 */
export function buildJourney(bundle: Bundle): JourneyStep[] {
  const index = indexBundle(bundle);
  const heroes = unique(bundle.hero_node_ids).flatMap((id) => {
    const node = index.nodes.get(id);
    return node ? [node] : [];
  });

  const steps: JourneyStep[] = [
    {
      id: 'intro',
      kind: 'intro',
      nodeId: null,
      eyebrow: 'Introduction',
      title: bundle.title,
      body: textBody(bundle.subtitle),
      lines: textBody(bundle.subtitle).map((text) => ({ text, tier: null })),
      claimIds: [],
      nodeIds: [],
      placeIds: [],
      routeIds: [],
      tier: null,
    },
    {
      id: 'explode',
      kind: 'explode',
      nodeId: null,
      eyebrow: 'Exploded view',
      title: labelsOf(heroes) || bundle.title,
      body: textBody(bundle.product_scope),
      lines: [
        {
          text: completeSentences(bundle.product_scope, STANDFIRST_CHARS) ?? NO_SOURCE_LINE,
          tier: null,
        },
      ],
      claimIds: [],
      nodeIds: heroes.map((node) => node.id),
      placeIds: [],
      routeIds: [],
      tier: null,
    },
  ];

  heroes.forEach((hero, position) => {
    const chain = supplyChainFor(bundle, hero.id);
    steps.push(
      partStep(bundle, index, hero, [...chain.makers, ...chain.sites], position + 1, heroes.length),
    );
    if (chain.materials.length > 0) {
      steps.push(materialsStep(bundle, index, hero, chain.materials));
    }
  });

  steps.push(overviewStep(bundle, index));
  return steps;
}
