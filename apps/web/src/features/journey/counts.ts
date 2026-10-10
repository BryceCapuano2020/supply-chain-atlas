import { supplyChainFor } from '../../data';

import type { Bundle, BundleNode } from '../../contract/types';

/**
 * Candidate sites (E1) for a set of parts: the distinct facility nodes that a maker of one of the parts
 * operates through an `operates_site` link. Every count of candidate sites on screen comes from this
 * function, so a number cannot differ between a caption, a label and the overview.
 */
export function candidateSiteNodes(bundle: Bundle, partNodeIds: readonly string[]): BundleNode[] {
  const seen = new Set<string>();
  const found: BundleNode[] = [];
  for (const partId of partNodeIds) {
    for (const site of supplyChainFor(bundle, partId).sites) {
      if (!seen.has(site.id)) {
        seen.add(site.id);
        found.push(site);
      }
    }
  }
  return found;
}

/** The number of candidate sites for a set of parts. See `candidateSiteNodes`. */
export function candidateSiteCount(bundle: Bundle, partNodeIds: readonly string[]): number {
  return candidateSiteNodes(bundle, partNodeIds).length;
}

/** The item's counts, each from one definition. The traced parts are the hero nodes. */
export interface BundleCounts {
  /** Every part the study lists: the component nodes. */
  parts: number;
  /** The parts traced in depth: the hero nodes. */
  traced: number;
  openQuestions: number;
  /** Candidate sites over the traced parts (the union, each site once). */
  candidateSites: number;
  /** Countries of the candidate sites that have a located place. */
  siteCountries: number;
}

/** The counts the intro, the overview and the figures state. */
export function bundleCounts(bundle: Bundle): BundleCounts {
  const traced = [...new Set(bundle.hero_node_ids)];
  const sites = candidateSiteNodes(bundle, traced);
  const siteIds = new Set(sites.map((node) => node.id));
  const countries = new Set(
    bundle.places
      .filter((place) => place.node_ids.some((id) => siteIds.has(id)))
      .map((place) => place.country),
  );
  return {
    parts: bundle.nodes.filter((node) => node.kind === 'component').length,
    traced: traced.length,
    openQuestions: bundle.gaps.length,
    candidateSites: sites.length,
    siteCountries: countries.size,
  };
}

const UNITS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/**
 * A count as words, capitalised for the start of a sentence: "Four", "Twenty-three". Counts of 100 and
 * over are figures. Words are for prose; a figure is used where a reader will check a number.
 */
export function countWords(count: number, capitalise = true): string {
  let text: string;
  if (!Number.isInteger(count) || count < 0 || count >= 100) {
    text = String(count);
  } else if (count < UNITS.length) {
    text = UNITS[count] ?? String(count);
  } else {
    const tens = TENS[Math.floor(count / 10)] ?? '';
    const unit = count % 10;
    text = unit === 0 ? tens : `${tens}-${UNITS[unit] ?? ''}`;
  }
  return capitalise ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
