import {
  brandsNamedFor,
  chainTree,
  openQuestionsFor,
  processesForNode,
  supplyChainFor,
  unique,
  type ChainTree,
} from '../../data';

export { openQuestionsFor } from '../../data';

import type { Bundle, Place } from '../../contract/types';

/**
 * What Fig. 2 shows for a step: the globe of located places, the chain diagram of what a part is
 * made of and how, or the plate that says nothing can be located or diagrammed.
 */
export type FigureMode = 'globe' | 'chain' | 'unknown';

/**
 * The part's own located places: the part, and the candidate sites of its makers (E1). A maker's company address
 * is where the company is, not where this part is made, so it does not make the "who" beat a globe.
 */
export function locatedPlacesFor(bundle: Bundle, nodeId: string): Place[] {
  const scope = new Set([nodeId, ...supplyChainFor(bundle, nodeId).sites.map((node) => node.id)]);
  return bundle.places.filter((place) => place.node_ids.some((id) => scope.has(id)));
}

/** Whether the "who makes it, and where" beat has a place to show. */
export function hasLocatedSources(bundle: Bundle, nodeId: string): boolean {
  return locatedPlacesFor(bundle, nodeId).length > 0;
}

/** Every node of a chain tree, the root included. */
function treeNodes(tree: ChainTree): ChainTree[] {
  return [tree, ...tree.children.flatMap(treeNodes)];
}

/** Whether the "what it is made of, and how" beat has a material or a process to draw. */
export function chainHasContent(bundle: Bundle, nodeId: string): boolean {
  const tree = chainTree(bundle, nodeId);
  if (tree === null) {
    return false;
  }
  return treeNodes(tree).some(
    (item) => item.kind === 'material' || processesForNode(bundle, item.node.id).length > 0,
  );
}

/**
 * The figure a step shows. A part's "who" beat shows the globe when a place is located for its
 * makers or sites, and the plate otherwise. Its "what" beat shows the chain when it has a material
 * or a process, and the plate otherwise. Intro, explode and overview show the globe whenever the
 * bundle has a place to show, and the plate when it has none.
 */
export function figureModeFor(
  bundle: Bundle,
  step: { kind: string; nodeId: string | null },
): FigureMode {
  if (step.kind === 'part') {
    return step.nodeId !== null && hasLocatedSources(bundle, step.nodeId) ? 'globe' : 'unknown';
  }
  if (step.kind === 'materials') {
    return step.nodeId !== null && chainHasContent(bundle, step.nodeId) ? 'chain' : 'unknown';
  }
  return bundle.places.length > 0 ? 'globe' : 'unknown';
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? '';
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function makerEvidence(
  bundle: Bundle,
  nodeId: string,
): {
  unitMakers: string[];
  companyContext: string[];
  listingNames: string[];
} {
  const tree = chainTree(bundle, nodeId);
  if (tree === null) return { unitMakers: [], companyContext: [], listingNames: [] };
  const claims = new Map(bundle.claims.map((claim) => [claim.id, claim]));
  const makers = treeNodes(tree).filter((item) => item.kind === 'maker' && item.viaEdge !== null);
  const unitMakers = new Set<string>();
  const companyContext = new Set<string>();
  const listingNames = new Set<string>();
  for (const maker of makers) {
    const relationshipClaims = (maker.viaEdge?.claim_ids ?? [])
      .map((id) => claims.get(id))
      .filter((claim) => claim !== undefined);
    if (
      relationshipClaims.some(
        (claim) =>
          (claim.scope === 'published_build' || claim.scope === 'owner_unit') &&
          /manufacturer|maker|^makes_/.test(claim.predicate),
      )
    ) {
      unitMakers.add(maker.node.label);
    }
    if (relationshipClaims.some((claim) => claim.scope === 'company_context')) {
      companyContext.add(maker.node.label);
    }
    if (
      relationshipClaims.some(
        (claim) =>
          claim.scope === 'published_build' && !/manufacturer|maker|^makes_/.test(claim.predicate),
      )
    ) {
      listingNames.add(maker.node.label);
    }
  }
  return {
    unitMakers: [...unitMakers],
    companyContext: [...companyContext],
    listingNames: [...listingNames],
  };
}

/**
 * The large statement of an unknown plate, generated from the bundle. A unit-specific maker claim is
 * named as the maker. Company-level manufacturing claims stay attributed to the company. A brand named on the listing is named as a brand: the listing names it, and
 * no source says who makes the part. Otherwise the plate says that no source names who makes the part. The
 * "what" beat says what it is not known to be made of. A part with neither beat says both.
 */
export function unknownStatement(
  bundle: Bundle,
  nodeId: string,
  beat: 'who' | 'what' | 'both',
): string {
  const { unitMakers, companyContext, listingNames } = makerEvidence(bundle, nodeId);
  const brands = brandsNamedFor(bundle, nodeId);
  if (beat === 'what') {
    return 'Material for this part is unconfirmed in the reviewed sources.';
  }
  if (unitMakers.length > 0) {
    const names = joinNames(unitMakers);
    if (beat === 'both') {
      return `${names} ${unitMakers.length === 1 ? 'is' : 'are'} named as ${unitMakers.length === 1 ? 'a maker' : 'makers'}. Factory and material are unconfirmed.`;
    }
    return `${names} ${unitMakers.length === 1 ? 'is' : 'are'} named as ${unitMakers.length === 1 ? 'a maker' : 'makers'}. Factory for this part is unconfirmed.`;
  }
  if (companyContext.length > 0) {
    const namedOnListing =
      listingNames.length > 0
        ? listingNames
        : brands.filter((node) => companyContext.includes(node.label)).map((node) => node.label);
    const attribution =
      namedOnListing.length > 0
        ? `The listing names ${joinNames(namedOnListing)}.`
        : `Company records name ${joinNames(companyContext)}.`;
    return beat === 'both'
      ? `${attribution} Maker, factory and material for this part are unconfirmed.`
      : `${attribution} The maker and factory for this part are unconfirmed.`;
  }
  if (brands.length > 0) {
    const names = joinNames(brands.map((node) => node.label));
    const verb = brands.length === 1 ? 'is' : 'are';
    return beat === 'both'
      ? `${names} ${verb} named on the listing. Manufacturer and material are unconfirmed.`
      : `${names} ${verb} named on the listing. Manufacturer is unconfirmed.`;
  }
  return beat === 'both'
    ? 'Maker and material are unconfirmed in the reviewed sources.'
    : 'Maker is unconfirmed in the reviewed sources.';
}

/**
 * The plate of a study-level step (intro, explode, overview). It says what is missing from the study: a
 * named maker with no place, or no maker named for the traced parts. A study with a located place never gets
 * this plate (see `figureModeFor`), so the note never claims that nothing can be located.
 */
function studyPlate(bundle: Bundle, questions: string[]): UnknownPlate {
  const makers = new Set<string>();
  const companyContext = new Set<string>();
  const brands = new Map<string, string>();
  for (const id of unique(bundle.hero_node_ids)) {
    const evidence = makerEvidence(bundle, id);
    evidence.unitMakers.forEach((name) => makers.add(name));
    evidence.companyContext.forEach((name) => companyContext.add(name));
    for (const node of brandsNamedFor(bundle, id)) {
      brands.set(node.id, node.label);
    }
  }
  const names = [...makers];
  if (names.length === 0) {
    const brandNames = [...brands.values()];
    return {
      kicker: 'Maker unconfirmed',
      statement:
        brandNames.length > 0
          ? `${joinNames(brandNames)} ${brandNames.length === 1 ? 'is' : 'are'} named on the listing; manufacturer is unconfirmed.`
          : companyContext.size > 0
            ? `${joinNames([...companyContext])} has company-level manufacturing sources; they do not identify who made the traced parts.`
            : 'Makers are unconfirmed in the reviewed sources.',
      note: 'Factory locations for traced parts are unconfirmed.',
      questions,
    };
  }
  return {
    kicker: 'Factory unconfirmed',
    statement: `${joinNames(names)} ${names.length === 1 ? 'is named as a maker' : 'are named as makers'}. Factory locations for traced parts are unconfirmed.`,
    note: 'Company locations do not identify the factory for a traced part.',
    questions,
  };
}

/** What an unknown plate says: its kicker, its large statement, and the open questions behind it. */
export interface UnknownPlate {
  kicker: string;
  statement: string;
  /** The quiet line in the plate's body: what is missing, in words for the reader. */
  note: string;
  /** Every open question filed under the step, in the bundle's order. */
  questions: string[];
}

/**
 * The content of an unknown plate, from the bundle. A part's plate names what is missing for its beat:
 * who makes it, or what it is made of, or both. Its questions are the open questions filed under the
 * part and its supply chain. The intro, explode and overview plates say that no place is recorded.
 */
export function unknownPlateFor(
  bundle: Bundle,
  step: { kind: string; nodeId: string | null },
): UnknownPlate {
  const questions = (
    step.nodeId === null
      ? bundle.gaps
      : openQuestionsFor(bundle, step.nodeId, step.kind === 'materials' ? 'what' : 'who')
  ).map((gap) => gap.title);
  if (step.nodeId === null || (step.kind !== 'part' && step.kind !== 'materials')) {
    return studyPlate(bundle, questions);
  }
  if (step.kind === 'materials') {
    return {
      kicker: 'Material specification unconfirmed',
      statement: unknownStatement(bundle, step.nodeId, 'what'),
      note: 'The reviewed sources do not establish this part’s material or manufacturing process.',
      questions,
    };
  }
  const beat = chainHasContent(bundle, step.nodeId) ? 'who' : 'both';
  const named = makerEvidence(bundle, step.nodeId).companyContext.length > 0;
  return {
    kicker: beat === 'who' ? 'Factory unconfirmed' : 'Maker and material unconfirmed',
    statement: unknownStatement(bundle, step.nodeId, beat),
    note: named
      ? 'Company locations do not identify the factory for this part.'
      : 'Maker is unconfirmed in the reviewed sources.',
    questions,
  };
}
