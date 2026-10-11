import {
  brandsNamedFor,
  chainTree,
  gapsTouching,
  processesForNode,
  supplyChainFor,
  unique,
  type ChainTree,
} from '../../data';

import type { Bundle, Gap, Place } from '../../contract/types';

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

/** The open questions filed under a part, its makers and its materials, in the bundle's order. */
export function openQuestionsFor(bundle: Bundle, nodeId: string): Gap[] {
  const chain = supplyChainFor(bundle, nodeId);
  const scope = new Set(
    unique([
      nodeId,
      ...chain.makers.map((node) => node.id),
      ...chain.materials.map((node) => node.id),
    ]),
  );
  return gapsTouching(bundle, scope);
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? '';
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The large statement of an unknown plate, generated from the bundle. A named maker with no located place is
 * named as the maker. A brand named on the listing, with no maker, is named as a brand: the listing names it, and
 * no source says who makes the part. Otherwise the plate says that no source names who makes the part. The
 * "what" beat says what it is not known to be made of. A part with neither beat says both.
 */
export function unknownStatement(
  bundle: Bundle,
  nodeId: string,
  beat: 'who' | 'what' | 'both',
): string {
  const makers = supplyChainFor(bundle, nodeId).makers.filter((node) => node.kind === 'actor');
  const brands = brandsNamedFor(bundle, nodeId);
  if (beat === 'what') {
    return 'No source says what this part is made of.';
  }
  if (makers.length > 0) {
    const names = joinNames(makers.map((node) => node.label));
    if (beat === 'both') {
      return `${names} is named as a maker. No source says where, or what it is made of.`;
    }
    return makers.length === 1
      ? `${names} is named as the maker. No source gives a place for it.`
      : `${names} are named as makers. No source gives a place for them.`;
  }
  if (brands.length > 0) {
    const names = joinNames(brands.map((node) => node.label));
    const verb = brands.length === 1 ? 'is' : 'are';
    return beat === 'both'
      ? `${names} ${verb} named on the listing. No source says who makes this part, or what it is made of.`
      : `${names} ${verb} named on the listing. No source says who makes this part.`;
  }
  return beat === 'both'
    ? 'No source names who makes this part, or what it is made of.'
    : 'No source names who makes this part.';
}

/**
 * The plate of a study-level step (intro, explode, overview). It says what is missing from the study: a
 * named maker with no place, or no maker named for the traced parts. A study with a located place never gets
 * this plate (see `figureModeFor`), so the note never claims that nothing can be located.
 */
function studyPlate(bundle: Bundle, questions: string[]): UnknownPlate {
  const makers = new Map<string, string>();
  const brands = new Map<string, string>();
  for (const id of unique(bundle.hero_node_ids)) {
    for (const node of supplyChainFor(bundle, id).makers) {
      if (node.kind === 'actor') {
        makers.set(node.id, node.label);
      }
    }
    for (const node of brandsNamedFor(bundle, id)) {
      brands.set(node.id, node.label);
    }
  }
  const names = [...makers.values()];
  if (names.length === 0) {
    const brandNames = [...brands.values()];
    return {
      kicker: 'No maker is named',
      statement:
        brandNames.length > 0
          ? `${joinNames(brandNames)} ${brandNames.length === 1 ? 'is' : 'are'} named on the listing. No source says who makes the traced parts.`
          : 'No source names who makes the traced parts.',
      note: 'Nothing is drawn. No maker of a traced part has a place in any source.',
      questions,
    };
  }
  return {
    kicker: 'No place is located',
    statement: `${joinNames(names)} ${names.length === 1 ? 'is named as a maker' : 'are named as makers'}. No source gives a place for ${names.length === 1 ? 'it' : 'them'}.`,
    note: 'Nothing is drawn. No maker of a traced part has a located place in this study.',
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
    step.nodeId === null ? bundle.gaps : openQuestionsFor(bundle, step.nodeId)
  ).map((gap) => gap.title);
  if (step.nodeId === null || (step.kind !== 'part' && step.kind !== 'materials')) {
    return studyPlate(bundle, questions);
  }
  if (step.kind === 'materials') {
    return {
      kicker: 'No material or process is recorded',
      statement: unknownStatement(bundle, step.nodeId, 'what'),
      note: 'Nothing is drawn. No source names a material or process for this part.',
      questions,
    };
  }
  const beat = chainHasContent(bundle, step.nodeId) ? 'who' : 'both';
  const named = supplyChainFor(bundle, step.nodeId).makers.some((node) => node.kind === 'actor');
  return {
    kicker: beat === 'who' ? 'No place is located' : 'Nothing located, nothing recorded',
    statement: unknownStatement(bundle, step.nodeId, beat),
    note: named
      ? "Nothing is drawn. No source gives a location for this part's maker."
      : 'Nothing is drawn. No source names a maker of this part to locate.',
    questions,
  };
}
