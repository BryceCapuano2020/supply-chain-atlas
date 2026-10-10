import {
  chainTree,
  indexBundle,
  leadClaims,
  lineTier,
  supplyChainFor,
  unique,
  type ChainTree,
} from '../../data';
import {
  bundleCounts,
  candidateSiteCount,
  categoryNoun,
  countWords,
  joinNames,
  overviewLeadSentence,
  prose,
  unknownStatement,
  whoSentenceFor,
  type JourneyStep,
} from '../../features/journey';

import type { BeatKind } from './timeline';
import type { Bundle, Claim } from '../../contract/types';

/** What the beat's figure shows beside the object: the globe, the chain, or the object alone. */
export type BeatFigure = 'art' | 'globe' | 'chain' | 'overview';

/** One beat of the recording, from the bundle: its words, its basis, and what it shows. */
export interface RecordBeat {
  id: string;
  kind: BeatKind;
  /** The part the beat is about, or null for a beat about the whole object. */
  partNodeId: string | null;
  /** The journey step whose globe, chain or summary the beat draws, or null. */
  stepId: string | null;
  /** The small mono line over the statement: where the beat sits. */
  eyebrow: string;
  /** The one large statement. */
  statement: string;
  /** A smaller line of serif text under the statement, when the beat has one. */
  deck: string | null;
  /** A ruled list under the statement, when the beat has one. */
  list: string[];
  /** The basis of the statement, in one mono line: "Cited: ...", "Probable: ...", or "No source". */
  basis: string;
  figure: BeatFigure;
  /** The characters the beat shows, which set how long it is held. */
  textLength: number;
}

/** The first claim's basis, as a reader can check it: its source, or its tier, or that there is none. */
export function basisFor(bundle: Bundle, claims: readonly Claim[]): string {
  const first = claims[0];
  if (first === undefined) {
    return 'No source';
  }
  if (first.tier === 'probable') {
    return 'Probable: industry-level sources';
  }
  const citation = first.citations[0];
  const source = bundle.sources.find((candidate) => candidate.id === citation?.source_id);
  return source === undefined ? 'No source' : `Cited: ${source.title}`;
}

/** The depth of a chain: its longest path of materials below the part. */
function depthOf(tree: ChainTree): number {
  return 1 + Math.max(0, ...tree.children.map((child) => depthOf(child)));
}

/**
 * What a part is made of, in one short line for the chain beat. The part's own steps and the steps of its
 * materials are counted apart, as the caption counts them, so a material's production is never the part's.
 */
export function chainLine(bundle: Bundle, nodeId: string): string {
  const index = indexBundle(bundle);
  const tree = chainTree(bundle, nodeId);
  const chainIds = new Set<string>();
  const collect = (node: ChainTree) => {
    chainIds.add(node.node.id);
    node.children.forEach(collect);
  };
  if (tree !== null) {
    collect(tree);
  }
  const processes = bundle.processes.filter((step) => chainIds.has(step.node_id));
  const own = processes.filter((step) => step.node_id === nodeId);
  const inputs = processes.filter((step) => step.node_id !== nodeId);
  const isProbable = (claimIds: readonly string[]) =>
    lineTier(claimIds, index.claims) === 'probable';
  const materials = (tree?.children ?? [])
    .filter((child) => child.kind === 'material')
    .map((child) => child.node.label);
  const made =
    materials.length === 0
      ? 'No material is named for this part.'
      : `Made from ${joinNames(materials.map(prose))}.`;
  const ownLine =
    own.length === 0
      ? "No step is described for the part's own process."
      : `The part's own process: ${countWords(own.length, false)} ${own.length === 1 ? 'step' : 'steps'}.`;
  if (inputs.length === 0) {
    return `${made} ${ownLine}`.trim();
  }
  const only = materials.length === 1 ? materials[0] : undefined;
  const noun = only === undefined ? 'Materials' : `${only.charAt(0).toUpperCase()}${only.slice(1)}`;
  const probable = inputs.filter((step) => isProbable(step.claim_ids)).length;
  const tail =
    probable === 0
      ? ''
      : probable === inputs.length
        ? ', from industry-level sources'
        : `, ${countWords(probable, false)} from industry-level sources`;
  return `${made} ${ownLine} ${noun}: ${countWords(inputs.length, false)} ${inputs.length === 1 ? 'step' : 'steps'}${tail}.`;
}

/** The claims a part's beats lean on: its lead claims, in the order the editor chose. */
function leadsOf(bundle: Bundle, nodeId: string): Claim[] {
  return leadClaims(bundle, nodeId);
}

/**
 * The recording's beats, from the bundle and its journey: the title card, the explode, then for each traced
 * part its "who makes it" beat, then one chain beat (the traced part with the deepest chain), then the closing
 * card. Every word comes from the bundle or from a count of it.
 */
export function recordBeats(bundle: Bundle, steps: readonly JourneyStep[]): RecordBeat[] {
  const index = indexBundle(bundle);
  const product = bundle.nodes.find((node) => node.kind === 'product');
  const productBasis = basisFor(bundle, product === undefined ? [] : leadsOf(bundle, product.id));
  const counts = bundleCounts(bundle);
  const noun = categoryNoun(bundle.category);
  const heroes = unique(bundle.hero_node_ids).flatMap((id) => {
    const node = index.nodes.get(id);
    return node === undefined ? [] : [node];
  });

  const title: RecordBeat = {
    id: 'title',
    kind: 'title',
    partNodeId: null,
    stepId: null,
    eyebrow: bundle.category ?? 'Study',
    statement: bundle.title,
    deck: bundle.summary ?? null,
    list: [],
    basis: productBasis,
    figure: 'art',
    textLength: bundle.title.length + (bundle.summary ?? '').length,
  };
  const explodeStatement =
    bundle.journey?.explode_title ?? heroes.map((node) => node.label).join(', ');
  const explode: RecordBeat = {
    id: 'explode',
    kind: 'explode',
    partNodeId: null,
    stepId: null,
    eyebrow: 'Exploded view',
    statement: explodeStatement,
    deck: null,
    list: [],
    basis: productBasis,
    figure: 'art',
    textLength: explodeStatement.length,
  };

  const beats: RecordBeat[] = [title, explode];
  const partSteps = new Map(
    steps.filter((step) => step.kind === 'part').map((step) => [step.nodeId, step]),
  );
  heroes.forEach((hero, position) => {
    const sites = candidateSiteCount(bundle, [hero.id]);
    const statement =
      sites > 0
        ? (whoSentenceFor(bundle, hero.id) ?? '')
        : unknownStatement(bundle, hero.id, 'who');
    const step = partSteps.get(hero.id);
    beats.push({
      id: `who-${hero.id}`,
      kind: 'who',
      partNodeId: hero.id,
      stepId: step?.id ?? null,
      eyebrow: `Part ${position + 1} of ${heroes.length} · Who makes it`,
      statement,
      deck: null,
      list: [],
      basis: basisFor(bundle, leadsOf(bundle, hero.id)),
      figure: sites > 0 ? 'globe' : 'art',
      textLength: statement.length,
    });
  });

  // The chain beat: the traced part with the deepest chain of materials. None when no part has one.
  let deepest: { node: (typeof heroes)[number]; depth: number } | null = null;
  for (const hero of heroes) {
    const tree = chainTree(bundle, hero.id);
    const depth = tree === null ? 0 : depthOf(tree);
    if (depth > 1 && (deepest === null || depth > deepest.depth)) {
      deepest = { node: hero, depth };
    }
  }
  if (deepest !== null) {
    const hero = deepest.node;
    const statement = chainLine(bundle, hero.id);
    const chainClaims = supplyChainFor(bundle, hero.id).materials.flatMap((node) =>
      leadsOf(bundle, node.id),
    );
    const step = steps.find((item) => item.kind === 'materials' && item.nodeId === hero.id);
    beats.push({
      id: `chain-${hero.id}`,
      kind: 'chain',
      partNodeId: hero.id,
      stepId: step?.id ?? null,
      eyebrow: `${hero.label} · What it is made of`,
      statement,
      deck: null,
      list: [],
      basis: basisFor(bundle, chainClaims),
      figure: 'chain',
      textLength: statement.length,
    });
  }

  const overviewStatement = overviewLeadSentence({
    traced: counts.traced,
    sites: candidateSiteCount(bundle, bundle.hero_node_ids),
    questions: counts.openQuestions,
    noun,
  });
  const list = bundle.gaps.slice(0, 3).map((gap) => gap.title);
  beats.push({
    id: 'closing',
    kind: 'closing',
    partNodeId: null,
    stepId: steps.find((item) => item.kind === 'overview')?.id ?? null,
    eyebrow: 'The study',
    statement: overviewStatement,
    deck: null,
    list,
    basis: productBasis,
    figure: 'overview',
    textLength: overviewStatement.length + list.join(' ').length,
  });
  return beats;
}
