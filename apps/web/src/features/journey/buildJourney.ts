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
import { makerSites, supplyChainFor, supplyEdges } from './supply';
import { introStandfirst, overviewSitesSentence, partSitesSentence } from './sentences';
import {
  captionLines,
  CAPTION_BUDGET_CHARS,
  completeSentences,
  type CaptionLine,
} from './statements';

/** The explode caption shows the product scope's first whole sentences, as the masthead does. */
const STANDFIRST_CHARS = 200;

export type StepKind = 'intro' | 'explode' | 'part' | 'materials' | 'overview';

export interface JourneyStep {
  id: string;
  kind: StepKind;
  nodeId: string | null;
  eyebrow: string;
  title: string;
  /** The text of each caption line, in order. */
  body: string[];
  /** Complete caption lines, each with the tier of its statement. Never truncated. */
  lines: CaptionLine[];
  /** Every claim behind the step, for the evidence drawer. */
  claimIds: string[];
  nodeIds: string[];
  placeIds: string[];
  routeIds: string[];
  /** The tier of the statements the caption shows (not of every claim behind the step). */
  tier: Tier | null;
}

export const NO_SOURCE_LINE = 'No source in this bundle covers this step.';

const MAX_STATEMENTS = 2;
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

/**
 * Collects what touches the given nodes: edges between them (plus `edgeNodeIds` as the
 * downstream end), places and routes that mention them.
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

function gapTitles(bundle: Bundle, nodeIds: readonly string[]): string[] {
  const scope = new Set(nodeIds);
  return bundle.gaps
    .filter((gap) => gap.node_ids.some((id) => scope.has(id)))
    .map((gap) => gap.title);
}

/** The tier of the statements a caption shows: probable if any is probable, null with none. */
export function tierOfLines(lines: readonly CaptionLine[]): Tier | null {
  const statements = lines.filter((line) => line.tier !== null);
  if (statements.length === 0) {
    return null;
  }
  return statements.some((line) => line.tier === 'probable') ? 'probable' : 'cited';
}

/**
 * Caption lines: generated candidate-site sentences first, then up to two complete statements
 * within the budget left over, then open questions when the step has nothing else to show.
 */
function linesFor(
  bundle: Bundle,
  claims: readonly Claim[],
  nodeIds: readonly string[],
  sentences: readonly CaptionLine[],
  explainGaps: boolean,
): CaptionLine[] {
  const used = sentences.reduce((total, line) => total + line.text.length, 0);
  const statements = captionLines(claims, MAX_STATEMENTS, Math.max(0, CAPTION_BUDGET_CHARS - used));
  const lines: CaptionLine[] = [...sentences, ...statements];
  if (explainGaps || statements.length === 0) {
    const gaps = gapTitles(bundle, nodeIds).map((text) => ({ text, tier: null }));
    lines.push(...gaps.slice(0, Math.max(0, MAX_STATEMENTS + 1 - statements.length)));
  }
  return lines.length > 0 ? lines : [{ text: NO_SOURCE_LINE, tier: null }];
}

/** One candidate-site sentence for the makers of a part that operate sites (E1). */
function siteSentences(bundle: Bundle, nodeId: string): CaptionLine[] {
  const makers = makerSites(bundle, nodeId);
  if (makers.length === 0) {
    return [];
  }
  return [
    {
      text: partSitesSentence(
        makers.map(({ maker, sites }) => ({ label: maker.label, sites: sites.length })),
      ),
      tier: null,
      site: true,
    },
  ];
}

function buildStep(
  bundle: Bundle,
  index: BundleIndex,
  head: StepHead,
  selection: Selection,
  options: { explainGaps: boolean; sentences?: readonly CaptionLine[] },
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
  const lines = linesFor(bundle, claims, nodeIds, options.sentences ?? [], options.explainGaps);

  return {
    ...head,
    body: lines.map((line) => line.text),
    lines,
    claimIds: claims.map((claim) => claim.id),
    nodeIds,
    placeIds: places.map((place) => place.id),
    routeIds,
    tier: tierOfLines(lines),
  };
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
    { explainGaps: upstream.length === 0, sentences: siteSentences(bundle, hero.id) },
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
    { explainGaps: false, sentences: siteSentences(bundle, hero.id) },
  );
}

function overviewStep(
  bundle: Bundle,
  index: BundleIndex,
  heroes: readonly BundleNode[],
): JourneyStep {
  const siteKeys = new Set<string>();
  const makerIds = new Set<string>();
  for (const hero of heroes) {
    for (const { maker, sites } of makerSites(bundle, hero.id)) {
      makerIds.add(maker.id);
      for (const site of sites) {
        siteKeys.add(`${maker.id}:${site.id}`);
      }
    }
  }
  const summary: CaptionLine[] =
    siteKeys.size > 0
      ? [{ text: overviewSitesSentence(siteKeys.size, makerIds.size), tier: null, site: true }]
      : [];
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
    { explainGaps: false, sentences: summary },
  );
}

/**
 * The ordered story for a bundle: intro, exploded view, then for each hero component a `part`
 * step (who makes it, candidate sites and where) and, when there is a tier-3 chain, a `materials`
 * step, then an overview. Context-only relationships are not supply links and are left out.
 * Every string shown comes from bundle content, or is generated from its counts.
 */
export function buildJourney(bundle: Bundle): JourneyStep[] {
  const index = indexBundle(bundle);
  const heroes = unique(bundle.hero_node_ids).flatMap((id) => {
    const node = index.nodes.get(id);
    return node ? [node] : [];
  });
  const introText = introStandfirst({
    parts: bundle.nodes.filter((node) => node.kind === 'component').length,
    places: bundle.places.length,
    openQuestions: bundle.gaps.length,
  });
  const scope = completeSentences(bundle.product_scope, STANDFIRST_CHARS) ?? NO_SOURCE_LINE;

  const steps: JourneyStep[] = [
    {
      id: 'intro',
      kind: 'intro',
      nodeId: null,
      eyebrow: 'Introduction',
      title: bundle.title,
      body: [introText],
      lines: [{ text: introText, tier: null }],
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
      title: heroes.map((node) => node.label).join(', ') || bundle.title,
      body: [scope],
      lines: [{ text: scope, tier: null }],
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

  steps.push(overviewStep(bundle, index, heroes));
  return steps;
}
