import {
  chainTree,
  indexBundle,
  leadClaims,
  lineTier,
  makerSites,
  resolve,
  supplyChainFor,
  supplyEdges,
  unique,
  type BundleIndex,
  type ChainTree,
} from '../../data';
import { isDirectProcessStep } from '../../data/processApplicability';

import { bundleCounts, candidateSiteCount } from './counts';
import {
  chainHasContent,
  figureModeFor,
  hasLocatedSources,
  openQuestionsFor,
  type FigureMode,
} from './figure';
import {
  categoryNoun,
  materialsSentence,
  overviewLeadSentence,
  partSitesSentence,
  prose,
} from './sentences';
import {
  CAPTION_BUDGET_CHARS,
  completeSentences,
  completeStatement,
  type CaptionLine,
} from './statements';

import type {
  Bundle,
  BundleNode,
  Claim,
  ClaimScope,
  Edge,
  Place,
  ProcessStep,
  RouteLeg,
  Tier,
} from '../../contract/types';

/** A material link is direct only when every cited applicability scope covers this build or owner unit. */
export function isDirectMaterialLink(scopes: readonly ClaimScope[]): boolean {
  return (
    scopes.length > 0 &&
    scopes.every((scope) => scope === 'published_build' || scope === 'owner_unit')
  );
}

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
  /** What Fig. 2 shows for this step: the globe, the chain diagram, or the unknown plate. */
  figure: FigureMode;
  /** Full context count for the recording composition; the reader caption stays concise. */
  recordSummary?: string;
}

export const NO_SOURCE_LINE = 'No source in this bundle covers this step.';

/** Statements a caption shows, at most. Each beat leads with its own two. */
const MAX_STATEMENTS = 2;
const GAP_EYEBROW = 'Maker and material unconfirmed';
const WHO_EYEBROW = 'Who makes it';
const WHAT_EYEBROW = 'What it is made of';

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

/** The tier of the statements a caption shows: probable if any is probable, null with none. */
function tierOfLines(lines: readonly CaptionLine[]): Tier | null {
  const statements = lines.filter((line) => line.tier !== null);
  if (statements.length === 0) {
    return null;
  }
  return statements.some((line) => line.tier === 'probable') ? 'probable' : 'cited';
}

/** The open questions of a beat, as caption lines. They say what is missing when nothing else can. */
function questionLines(bundle: Bundle, nodeId: string, limit: number): CaptionLine[] {
  return openQuestionsFor(bundle, nodeId)
    .slice(0, limit)
    .map((gap) => ({ text: gap.title, tier: null }));
}

/** The candidate-site sentence for the makers of a part that operate sites (E1). */
function siteLines(bundle: Bundle, hero: BundleNode): CaptionLine[] {
  const makers = makerSites(bundle, hero.id);
  if (makers.length === 0) {
    return [];
  }
  return [
    {
      text: partSitesSentence(
        makers.map(({ maker, sites }) => ({ label: maker.label, sites: sites.length })),
        prose(hero.label),
      ),
      tier: null,
      site: true,
    },
  ];
}

/**
 * The "who makes it" sentence for one part, in the words the figure and the caption share: the candidate
 * sites of its makers when there are any (E1), otherwise null. Record mode uses the same sentence.
 */
export function whoSentenceFor(bundle: Bundle, nodeId: string): string | null {
  const hero = bundle.nodes.find((node) => node.id === nodeId);
  if (hero === undefined || candidateSiteCount(bundle, [nodeId]) === 0) {
    return null;
  }
  return siteLines(bundle, hero)[0]?.text ?? null;
}

/** Complete statements of claims, cited first, within the caption budget left after `used`. */
function statementLines(claims: readonly Claim[], used: number, max: number): CaptionLine[] {
  const seen = new Set<string>();
  const lines: CaptionLine[] = [];
  let total = used;
  for (const claim of claims) {
    const text = completeStatement(claim.statement);
    if (text === null || seen.has(text) || lines.length >= max) {
      continue;
    }
    if (lines.length > 0 && total + text.length > CAPTION_BUDGET_CHARS) {
      continue;
    }
    seen.add(text);
    lines.push({ text, tier: claim.tier, status: claim.status, scope: claim.scope });
    total += text.length;
  }
  return lines;
}

/** The claims of a list of nodes, each node's lead claims first, cited before probable. */
function leadsOf(bundle: Bundle, nodes: readonly BundleNode[]): Claim[] {
  return nodes
    .flatMap((node) => leadClaims(bundle, node.id))
    .sort((a, b) => Number(a.tier === 'probable') - Number(b.tier === 'probable'));
}

function buildStep(
  bundle: Bundle,
  index: BundleIndex,
  head: StepHead,
  selection: Selection,
  lines: CaptionLine[],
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
  const shown = lines.length > 0 ? lines : [{ text: NO_SOURCE_LINE, tier: null }];
  return {
    ...head,
    body: shown.map((line) => line.text),
    lines: shown,
    claimIds: claims.map((claim) => claim.id),
    nodeIds,
    placeIds: places.map((place) => place.id),
    routeIds,
    tier: tierOfLines(shown),
    figure: figureModeFor(bundle, head),
  };
}

/** Cited statements before probable ones, otherwise in the order given. */
function citedFirst(claims: readonly Claim[]): Claim[] {
  return [...claims].sort((a, b) => Number(a.tier === 'probable') - Number(b.tier === 'probable'));
}

/**
 * The "who makes it, and where" beat: the part's first two lead statements, in the order the editor
 * chose them. A part with fewer than two gets the generated sentence on its candidate sites (E1). The
 * globe is shown when a place is located for the part's makers or sites, and the plate otherwise.
 */
function whoStep(
  bundle: Bundle,
  index: BundleIndex,
  hero: BundleNode,
  eyebrow: string,
): JourneyStep {
  const chain = supplyChainFor(bundle, hero.id);
  const upstream = [...chain.makers, ...chain.sites];
  const leads = statementLines(leadClaims(bundle, hero.id), 0, MAX_STATEMENTS);
  // The site sentence is the second line whenever there are sites, so no caption hides it (E1).
  const lines = [...leads.slice(0, 1), ...siteLines(bundle, hero), ...leads.slice(1)].slice(
    0,
    MAX_STATEMENTS,
  );
  const shown = lines.length > 0 ? lines : questionLines(bundle, hero.id, MAX_STATEMENTS);
  return buildStep(
    bundle,
    index,
    { id: `part-${hero.id}`, kind: 'part', nodeId: hero.id, eyebrow, title: hero.label },
    select(bundle, [hero, ...upstream]),
    shown,
  );
}

/**
 * The "what it is made of, and how" beat. Its first line is a plain summary generated from the chain:
 * the materials the part is made from, and how many manufacturing steps are described. Its second
 * line is one claim: a claim about a material linked directly to the part first (cited before
 * probable), then a manufacturing step's claim. Open questions only when neither is on file.
 */
function whatStep(
  bundle: Bundle,
  index: BundleIndex,
  hero: BundleNode,
  tree: ChainTree | null,
  eyebrow: string,
): JourneyStep {
  const chainIds = new Set<string>(treeIds(tree));
  const processes = bundle.processes.filter((step) => chainIds.has(step.node_id));
  const claimsById = new Map(index.claims);
  const materialNodeIds = new Set(
    (tree?.children ?? [])
      .filter((child) => child.kind === 'material')
      .flatMap((child) => treeIds(child)),
  );
  const scopesFor = (claimIds: readonly string[]): ClaimScope[] =>
    unique(claimIds).flatMap((id) => {
      const claim = claimsById.get(id);
      return claim === undefined ? [] : [claim.scope];
    });
  const scopeRank: ClaimScope[] = [
    'published_build',
    'company_context',
    'other_units',
    'industry_context',
    'owner_unit',
  ];
  const applicableScope = (scopes: readonly ClaimScope[]): ClaimScope | undefined =>
    scopeRank.find((scope) => scopes.includes(scope));
  const ownSteps = processes.filter(
    (step) => step.node_id === hero.id && isDirectProcessStep(step, claimsById),
  );
  const ownProcessScopes = new Set(
    ownSteps.flatMap((step) =>
      step.claim_ids.flatMap((id) => {
        const scope = claimsById.get(id)?.scope;
        return scope === 'published_build' || scope === 'owner_unit' ? [scope] : [];
      }),
    ),
  );
  const partProcessScope =
    ownProcessScopes.has('published_build') && ownProcessScopes.has('owner_unit')
      ? 'published_build_and_owner_unit'
      : ownProcessScopes.has('owner_unit')
        ? 'owner_unit'
        : 'published_build';
  const materialSteps = processes.filter((step) => materialNodeIds.has(step.node_id));
  const isProbable = (step: ProcessStep) => lineTier(step.claim_ids, index.claims) === 'probable';
  const direct = (tree?.children ?? [])
    .filter((child) => child.kind === 'material')
    .map((child) => child.node);
  const contextualMaterials = (tree?.children ?? [])
    .filter((child) => child.kind === 'material')
    .flatMap((child) => {
      const edgeScopes = scopesFor(child.viaEdge?.claim_ids ?? []);
      const directEdge = isDirectMaterialLink(edgeScopes);
      if (directEdge) return [];
      const scopes = scopesFor([...child.node.claim_ids, ...(child.viaEdge?.claim_ids ?? [])]);
      const contextScope = applicableScope(scopes.filter((scope) => scope !== 'published_build'));
      const sourceClaims = [...(child.viaEdge?.claim_ids ?? []), ...child.node.claim_ids].flatMap(
        (id) => {
          const claim = index.claims.get(id);
          return claim === undefined ? [] : [claim.statement.toLowerCase()];
        },
      );
      const carTireContext =
        contextScope === 'industry_context' &&
        sourceClaims.some((statement) => /car[- ]tire|automotive tire/.test(statement));
      const context =
        contextScope === 'company_context'
          ? 'Company records'
          : contextScope === 'other_units'
            ? 'Sources for another model'
            : contextScope === 'industry_context'
              ? carTireContext
                ? 'Car-tire industry sources'
                : 'Industry sources'
              : contextScope === 'owner_unit'
                ? 'The owner’s account'
                : scopes.includes('published_build')
                  ? 'Published sources that do not establish the material link'
                  : 'Contextual sources';
      return [{ label: child.node.label, context }];
    });
  const directMaterialNodes = (tree?.children ?? [])
    .filter((child) => child.kind === 'material')
    .filter((child) => {
      const edgeScopes = scopesFor(child.viaEdge?.claim_ids ?? []);
      return isDirectMaterialLink(edgeScopes);
    });
  const sharedMaterials = directMaterialNodes
    .filter((child) => {
      const edgeScopes = scopesFor(child.viaEdge?.claim_ids ?? []);
      return edgeScopes.includes('published_build') && edgeScopes.includes('owner_unit');
    })
    .map((child) => child.node.label);
  const publishedMaterials = directMaterialNodes
    .filter((child) => {
      const edgeScopes = scopesFor(child.viaEdge?.claim_ids ?? []);
      return edgeScopes.includes('published_build') && !edgeScopes.includes('owner_unit');
    })
    .map((child) => child.node.label);
  const ownerMaterials = directMaterialNodes
    .filter((child) => {
      const edgeScopes = scopesFor(child.viaEdge?.claim_ids ?? []);
      return edgeScopes.includes('owner_unit') && !edgeScopes.includes('published_build');
    })
    .map((child) => child.node.label);
  const groupedContextualMaterials = [
    ...new Set(contextualMaterials.map(({ context }) => context)),
  ].map((context) => ({
    context,
    labels: contextualMaterials
      .filter((item) => item.context === context)
      .map((item) => item.label),
  }));
  const sentenceInput = {
    materials: publishedMaterials,
    ownerMaterials,
    sharedMaterials,
    materialApplicability: 'published_build',
    contextualMaterials: groupedContextualMaterials,
    partName: hero.label,
    partSteps: ownSteps.length,
    partProcessScope,
    partProbable: ownSteps.filter(isProbable).length,
    materialSteps: materialSteps.length,
    materialProbable: materialSteps.filter(isProbable).length,
  } as const;
  const summary = materialsSentence(sentenceInput);
  const recordSummary = materialsSentence({ ...sentenceInput, includeContextualProduction: true });
  const materialClaims = citedFirst(
    resolve(
      unique(
        direct.flatMap((node) => [
          ...leadClaims(bundle, node.id).map((claim) => claim.id),
          ...node.claim_ids,
        ]),
      ),
      index.claims,
    ),
  );
  const processClaims = citedFirst(
    resolve(
      unique(
        processes
          .filter((step) => isDirectProcessStep(step, claimsById))
          .flatMap((step) => step.claim_ids),
      ),
      index.claims,
    ),
  );
  const captionClaims = [...materialClaims, ...processClaims].filter(
    (claim) => claim.scope === 'published_build' || claim.scope === 'owner_unit',
  );
  const claimLines = statementLines(captionClaims, summary.length, 1);
  const lines: CaptionLine[] = [{ text: summary, tier: null }, ...claimLines];
  return {
    ...buildStep(
      bundle,
      index,
      {
        id: `materials-${hero.id}`,
        kind: 'materials',
        nodeId: hero.id,
        eyebrow,
        title: hero.label,
      },
      select(bundle, supplyChainFor(bundle, hero.id).materials, {
        processes,
        edgeNodeIds: [hero.id],
      }),
      lines,
    ),
    recordSummary,
  };
}

function treeIds(tree: ChainTree | null): string[] {
  if (tree === null) {
    return [];
  }
  return [tree.node.id, ...tree.children.flatMap((child) => treeIds(child))];
}

/** A part with neither beat's content: one unknown beat that says so. */
function unknownStep(
  bundle: Bundle,
  index: BundleIndex,
  hero: BundleNode,
  eyebrow: string,
): JourneyStep {
  const step = buildStep(
    bundle,
    index,
    { id: `part-${hero.id}`, kind: 'part', nodeId: hero.id, eyebrow, title: hero.label },
    select(bundle, [hero, ...supplyChainFor(bundle, hero.id).makers]),
    statementLines(leadsOf(bundle, [hero]), 0, MAX_STATEMENTS),
  );
  return { ...step, figure: 'unknown' };
}

function overviewStep(
  bundle: Bundle,
  index: BundleIndex,
  heroes: readonly BundleNode[],
  title: string,
): JourneyStep {
  const counts = bundleCounts(bundle);
  const lead: CaptionLine[] = [
    {
      text: overviewLeadSentence({
        traced: counts.traced,
        sites: candidateSiteCount(
          bundle,
          heroes.map((hero) => hero.id),
        ),
        questions: counts.openQuestions,
        noun: categoryNoun(bundle.category),
      }),
      tier: null,
    },
  ];
  return buildStep(
    bundle,
    index,
    { id: 'overview', kind: 'overview', nodeId: null, eyebrow: 'Overview', title },
    {
      nodes: bundle.nodes,
      edges: supplyEdges(bundle),
      places: bundle.places,
      routes: bundle.routes,
      processes: bundle.processes,
    },
    lead,
  );
}

/**
 * The ordered story for a bundle: an introduction, the exploded view, then for each hero part two
 * beats, "Who makes it, and where" (the globe, or the plate when nothing is located) and "What it is
 * made of, and how" (the chain diagram, or the plate when there is no material or process). A part
 * with neither beat's content gets one plate beat. Then the overview. Every string shown comes from
 * bundle content, or is generated from its counts.
 */
export function buildJourney(bundle: Bundle): JourneyStep[] {
  const index = indexBundle(bundle);
  const heroes = unique(bundle.hero_node_ids)
    .flatMap((id) => {
      const node = index.nodes.get(id);
      return node ? [node] : [];
    })
    .map((node, order) => ({ node, order, sites: candidateSiteCount(bundle, [node.id]) }))
    .sort((a, b) => b.sites - a.sites || a.order - b.order)
    .map(({ node }) => node);
  const introText =
    completeSentences(bundle.summary ?? '', STANDFIRST_CHARS) ??
    heroes.flatMap((hero) => leadClaims(bundle, hero.id))[0]?.statement ??
    `The reviewed sources document ${bundle.title}.`;
  const scope = completeSentences(bundle.product_scope, STANDFIRST_CHARS) ?? NO_SOURCE_LINE;
  const explodeTitle = bundle.journey?.explode_title ?? heroes.map((node) => node.label).join(', ');
  const overviewTitle = bundle.journey?.overview_title ?? bundle.title;

  const steps: JourneyStep[] = [
    buildStep(
      bundle,
      index,
      { id: 'intro', kind: 'intro', nodeId: null, eyebrow: 'Introduction', title: bundle.title },
      { nodes: [], edges: [], places: [], routes: [], processes: [] },
      [{ text: introText, tier: null }],
    ),
    buildStep(
      bundle,
      index,
      {
        id: 'explode',
        kind: 'explode',
        nodeId: null,
        eyebrow: 'Exploded view',
        title: explodeTitle || bundle.title,
      },
      { nodes: heroes, edges: [], places: [], routes: [], processes: [] },
      [{ text: scope, tier: null }],
    ),
  ];

  heroes.forEach((hero, position) => {
    const eyebrow = (name: string) => `Part ${position + 1} of ${heroes.length} · ${name}`;
    const tree = chainTree(bundle, hero.id);
    if (!hasLocatedSources(bundle, hero.id) && !chainHasContent(bundle, hero.id)) {
      steps.push(unknownStep(bundle, index, hero, eyebrow(GAP_EYEBROW)));
      return;
    }
    steps.push(whoStep(bundle, index, hero, eyebrow(WHO_EYEBROW)));
    steps.push(whatStep(bundle, index, hero, tree, eyebrow(WHAT_EYEBROW)));
  });

  steps.push(overviewStep(bundle, index, heroes, overviewTitle));
  return steps;
}
