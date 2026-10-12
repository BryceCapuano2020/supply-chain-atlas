import {
  chainTree,
  coverageFor,
  indexBundle,
  leadClaims,
  makerSites,
  unique,
  type ChainTree,
} from '../../data';
import { unknownStatement, whoSentenceFor, type JourneyStep } from '../../features/journey';
import { buildJourney } from '../../features/journey';

import {
  BASIS_MAX_CHARS,
  basisFromClaims,
  INDUSTRY_BASIS,
  quietLine,
  recordSourceLabel,
  siteClaimsFor,
  unknownBasis,
} from './basis';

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
  /** The small mono line above the list, when the list has one: what the list is. */
  listLabel: string | null;
  /**
   * The basis of the statement, in one mono line: the source of the claims the statement rests on ("Cited: ..."),
   * "Context: industry sources", or "No source ...". Null for a card that names no basis.
   */
  basis: string | null;
  /** A quiet line for a card with no basis: how much the study rests on. Null when the beat has a basis. */
  note: string | null;
  figure: BeatFigure;
  /** The characters the beat shows, which set how long it is held. */
  textLength: number;
}

/**
 * The chain beat uses the journey's scope-aware materials summary, keeping the recording and study copy aligned.
 */
export function chainLine(bundle: Bundle, nodeId: string): string {
  const step = buildJourney(bundle).find(
    (item) => item.kind === 'materials' && item.nodeId === nodeId,
  );
  return (
    step?.recordSummary ??
    step?.body[0] ??
    'The reviewed sources do not establish this part’s materials or manufacturing process.'
  );
}

/** Claims whose scopes or process counts feed the materials summary shown in the chain beat. */
export function materialSummaryClaims(bundle: Bundle, nodeId: string): Claim[] {
  const tree = chainTree(bundle, nodeId);
  const materials = (tree?.children ?? []).filter((child) => child.kind === 'material');
  const allMaterialIds = new Set(materials.flatMap((material) => treeNodeIds(material)));
  const claims = indexBundle(bundle).claims;
  const scopeOf = (id: string) => claims.get(id)?.scope;
  const ownProcesses = bundle.processes.filter(
    (process) =>
      process.node_id === nodeId &&
      process.claim_ids.some((id) => scopeOf(id) === 'published_build'),
  );
  const materialProcesses = bundle.processes.filter((process) =>
    allMaterialIds.has(process.node_id),
  );
  const materialLinkIds = materials.flatMap((material) => {
    const edgeIds = material.viaEdge?.claim_ids ?? [];
    const publishedLink = edgeIds.some((id) => scopeOf(id) === 'published_build');
    return publishedLink ? edgeIds : [...edgeIds, ...material.node.claim_ids];
  });
  const relevantIds = unique([
    ...materialLinkIds,
    ...ownProcesses.flatMap((process) => process.claim_ids),
    ...materialProcesses.flatMap((process) => process.claim_ids),
  ]);
  return relevantIds.flatMap((id) => {
    const claim = claims.get(id);
    return claim === undefined ? [] : [claim];
  });
}

function treeNodeIds(tree: ChainTree): string[] {
  return [tree.node.id, ...tree.children.flatMap((child) => treeNodeIds(child))];
}

/** Short source credit for video: keep the evidence label and add the recorded check year. */
function recordBasis(bundle: Bundle, claims: readonly Claim[]): string {
  if (claims.length === 0) return basisFromClaims(bundle, claims);
  const cited = claims.filter((claim) => claim.tier === 'cited');
  const sourceIds = new Set(
    claims.flatMap((claim) => claim.citations.map((citation) => citation.source_id)),
  );
  const years = [
    ...new Set(
      bundle.sources
        .filter((source) => sourceIds.has(source.id))
        .map((source) => source.retrieved_at.slice(0, 4))
        .filter((year) => /^\d{4}$/.test(year)),
    ),
  ].sort();
  const retrieved = years.length === 0 ? '' : ` · retrieved ${years.join('/')}`;
  if (cited.length === 0) {
    return `${INDUSTRY_BASIS}${retrieved}`;
  }

  const counts = new Map<string, number>();
  for (const claim of cited) {
    for (const sourceId of unique(claim.citations.map((citation) => citation.source_id))) {
      counts.set(sourceId, (counts.get(sourceId) ?? 0) + 1);
    }
  }
  const top = bundle.sources.reduce<(typeof bundle.sources)[number] | null>((best, source) => {
    const count = counts.get(source.id) ?? 0;
    return count > 0 && (best === null || count > (counts.get(best.id) ?? 0)) ? source : best;
  }, null);
  if (top === null) return 'No source';

  const context = cited.length < claims.length ? ' + industry' : '';
  const room = BASIS_MAX_CHARS - 'Cited: '.length - context.length - retrieved.length;
  return `Cited: ${recordSourceLabel(top, room)}${context}${retrieved}`;
}

function relevantQuestions(bundle: Bundle, heroIds: readonly string[]): string[] {
  const traced = new Set(heroIds);
  const specific = heroIds.flatMap((heroId) => {
    const question = bundle.gaps.find(
      (gap) =>
        gap.node_ids.includes(heroId) && gap.node_ids.filter((id) => traced.has(id)).length <= 2,
    );
    return question === undefined ? [] : [question.title];
  });
  return specific.filter((title, index) => specific.indexOf(title) === index).slice(0, 3);
}

/** Closing takeaway from the traced parts' actual, scope-aware coverage. */
function closingTakeaway(bundle: Bundle, heroIds: readonly string[]): string {
  if (heroIds.length === 0) {
    return 'The reviewed sources do not establish factory or material coverage for a traced part.';
  }
  const coverage = heroIds.map((id) => coverageFor(bundle, id));
  const confirmedFactories = coverage.filter((item) => item.factory === 'Confirmed').length;
  if (confirmedFactories === heroIds.length) {
    return 'The evidence identifies factories for every traced part.';
  }
  if (confirmedFactories > 0) {
    return 'The evidence identifies some factories; others remain unconfirmed.';
  }
  if (coverage.some((item) => item.materials === 'Specified')) {
    return 'The evidence identifies components and some materials; the factories remain unconfirmed.';
  }
  if (coverage.some((item) => item.materials === 'General context')) {
    return 'Material evidence is general context, and the factories remain unconfirmed.';
  }
  return 'The reviewed sources do not identify materials or factories for the traced parts.';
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
  const orderedHeroIds = unique([
    ...steps.flatMap((step) => (step.kind === 'part' && step.nodeId !== null ? [step.nodeId] : [])),
    ...bundle.hero_node_ids,
  ]);
  const heroes = orderedHeroIds.flatMap((id) => {
    const node = index.nodes.get(id);
    return node === undefined ? [] : [node];
  });
  const heroClaims = heroes.flatMap((node) => leadsOf(bundle, node.id));
  const quiet = quietLine(bundle);

  const title: RecordBeat = {
    id: 'title',
    kind: 'title',
    partNodeId: null,
    stepId: null,
    eyebrow: bundle.category ?? 'Study',
    statement: bundle.title,
    deck: bundle.summary ?? null,
    list: [],
    listLabel: null,
    basis: null,
    note: quiet,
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
    listLabel: null,
    basis: recordBasis(bundle, heroClaims),
    note: null,
    figure: 'art',
    textLength: explodeStatement.length,
  };

  const beats: RecordBeat[] = [title, explode];
  const partSteps = new Map(
    steps.filter((step) => step.kind === 'part').map((step) => [step.nodeId, step]),
  );
  heroes.forEach((hero, position) => {
    const siteGroups = makerSites(bundle, hero.id);
    const sites = siteGroups.flatMap(({ maker, sites: makerSites }) =>
      makerSites.map((site) =>
        siteGroups.length > 1 ? `${maker.label} · ${site.label}` : site.label,
      ),
    );
    const siteCount = sites.length;
    const statement =
      siteCount > 0
        ? (whoSentenceFor(bundle, hero.id) ?? '')
        : unknownStatement(bundle, hero.id, 'who');
    const step = partSteps.get(hero.id);
    beats.push({
      id: `who-${hero.id}`,
      kind: 'who',
      partNodeId: hero.id,
      stepId: step?.id ?? null,
      eyebrow: `${hero.label} · Part ${position + 1} of ${heroes.length} · Who makes it`,
      statement,
      deck: null,
      list: sites.length > 0 ? [sites.join(' · ')] : [],
      listLabel: sites.length > 0 ? 'Candidate sites on record · none confirmed' : null,
      basis:
        siteCount > 0
          ? recordBasis(bundle, siteClaimsFor(bundle, hero.id))
          : unknownBasis(bundle, hero.id, recordBasis),
      note: null,
      figure: siteCount > 0 ? 'globe' : 'art',
      textLength: statement.length + sites.join(' ').length,
    });
  });

  // The chain beat follows the study's first traced part with a materials beat.
  const firstMaterialsHero = heroes.find((hero) =>
    steps.some((item) => item.kind === 'materials' && item.nodeId === hero.id),
  );
  if (firstMaterialsHero !== undefined) {
    const hero = firstMaterialsHero;
    const statement = chainLine(bundle, hero.id);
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
      listLabel: null,
      basis: recordBasis(bundle, materialSummaryClaims(bundle, hero.id)),
      note: null,
      figure: 'chain',
      textLength: statement.length,
    });
  }

  // Give viewers questions tied to the traced parts, in the same order as the journey. Broad questions that
  // mention nearly every hero do not displace the part-specific questions at the end.
  const list = relevantQuestions(
    bundle,
    heroes.map((hero) => hero.id),
  );
  const overviewStatement = closingTakeaway(
    bundle,
    heroes.map((hero) => hero.id),
  );
  const centralFinding = 'Explore the evidence for each part.';
  beats.push({
    id: 'closing',
    kind: 'closing',
    partNodeId: null,
    stepId: steps.find((item) => item.kind === 'overview')?.id ?? null,
    eyebrow: 'The study',
    statement: overviewStatement,
    deck: centralFinding,
    list,
    listLabel: list.length > 0 ? 'Questions tied to traced parts' : null,
    basis: null,
    note: quiet,
    figure: 'overview',
    textLength: overviewStatement.length + centralFinding.length + list.join(' ').length,
  });
  return beats;
}
