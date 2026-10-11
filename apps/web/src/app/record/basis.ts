import {
  BRAND_RELATIONSHIP,
  formatDay,
  indexBundle,
  leadClaims,
  makerSites,
  sourceKindCounts,
  SITE_RELATIONSHIP,
  supplyChainFor,
  supplyEdges,
  unique,
} from '../../data';

import type { Bundle, Claim, Source } from '../../contract/types';

/** The basis of a statement supported by industry-level context, not evidence about this product. */
export const INDUSTRY_BASIS = 'Context: industry sources';
/** The basis of an unknown statement whose part has no named maker. */
export const NO_MAKER_BASIS = 'No source names a maker';

/** The longest basis line, in characters, so the line stays one mono line on the card. */
export const BASIS_MAX_CHARS = 60;
const CITED_PREFIX = 'Cited: ';
/** The basis of a statement that rests on both kinds of source. */
export const MIXED_BASIS = 'Cited and context sources';

/** The separator before "+N more", so a cut label ends in a word or a clause, never in an ellipsis. */
const MORE_SEPARATOR = ', ';
/** A clause boundary in a title: the places a title may be cut without a mark. */
const CLAUSE_BREAK = /[,;:]/;

/** `text` without the separators a cut leaves at its end. */
function tidy(text: string): string {
  return text.replace(/[\s,;:–-]+$/, '');
}

/**
 * `text` cut at a word to at most `max` characters. The ellipsis marks the cut when `marked` is set; a line that
 * counts its further sources is never marked this way, so it is cut only as a last resort.
 */
function fitTo(text: string, max: number, marked = true): string {
  if (text.length <= max) {
    return text;
  }
  const room = marked ? max - 1 : max;
  const cut = text.slice(0, Math.max(0, room));
  const word = cut.lastIndexOf(' ');
  const kept = tidy(word > 0 ? cut.slice(0, word) : cut);
  return marked ? `${kept}…` : kept;
}

/**
 * A title cut at a clause break, to at most `max` characters. It tries, in order: the title with its bracketed
 * note dropped; then the last comma, colon or semicolon that fits. Null when neither fits. Never ends in an
 * ellipsis.
 */
function clauseCut(title: string, max: number): string | null {
  if (title.length <= max) {
    return title;
  }
  const bare = tidy(title.replace(/\s*\([^()]*\)\s*$/, ''));
  if (bare.length <= max) {
    return bare;
  }
  for (let index = bare.length - 1; index > 0; index -= 1) {
    const head = bare.charAt(index);
    if (CLAUSE_BREAK.test(head)) {
      const part = tidy(bare.slice(0, index));
      if (part.length > 0 && part.length <= max) {
        return part;
      }
    }
  }
  return null;
}

/**
 * The names a source's publisher goes by, in the order a line should try them: the publisher's name without its
 * bracketed note, then the short form in capitals that the note gives, when there is one.
 */
function publisherNames(publisher: string): string[] {
  const name = publisher.split(' (')[0]?.trim() ?? publisher;
  const acronym = /\(([A-Z][A-Z0-9.&-]{1,11})\)/.exec(publisher)?.[1];
  return acronym === undefined || acronym === name ? [name] : [name, acronym];
}

/**
 * A source as a reader can find it, in at most `max` characters: "Publisher: Title", with the publisher before the
 * title only when the title does not already name it. A long title is cut at a clause break (see `clauseCut`).
 * When the line counts further sources (`counted`), it names the publisher alone rather than cut a title
 * mid-phrase. Only an uncounted line may end in an ellipsis.
 */
export function sourceLabel(
  source: Source,
  max: number = BASIS_MAX_CHARS,
  counted = false,
): string {
  const names = publisherNames(source.publisher);
  const whole = source.title;
  for (const name of names) {
    const head = source.title.toLowerCase().includes(name.toLowerCase()) ? '' : `${name}: `;
    if (`${head}${whole}`.length <= max) {
      return `${head}${whole}`;
    }
    const clause = clauseCut(whole, max - head.length);
    if (clause !== null) {
      return `${head}${clause}`;
    }
  }
  if (counted) {
    // The publisher alone is a whole name. Only when even that is too long is the line cut at a word, unmarked.
    const alone = names.find((name) => name.length <= max);
    return alone ?? fitTo(`${names[0] ?? ''}: ${whole}`, max, false);
  }
  const [first = source.publisher] = names;
  const head = source.title.toLowerCase().includes(first.toLowerCase()) ? '' : `${first}: `;
  return `${head}${fitTo(whole, max - head.length)}`;
}

/** A short, recognizable source credit for a recording caption. */
export function recordSourceLabel(source: Source, max: number): string {
  const publisher = source.publisher.split(' (')[0]?.trim() ?? source.publisher;
  const issuer = publisher
    .replace(/\b(?:incorporated|inc\.?|company|co\.?|limited|ltd\.?|corporation|corp\.?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,]+$/, '')
    .trim();
  const title = tidy(source.title.replace(/\s*\([^()]*\)\s*/g, ' '));
  const fiscalYear = /FY(\d{4})/i.exec(title)?.[1];
  if (fiscalYear !== undefined && /annual securities report/i.test(title)) {
    return fitTo(`${issuer || publisher} FY${fiscalYear} report`, max, false);
  }
  const subject =
    issuer !== '' && title.toLowerCase().startsWith(issuer.toLowerCase())
      ? title.slice(issuer.length).trim()
      : title;
  const credit = subject === '' ? publisher : `${publisher} ${subject}`;
  return fitTo(credit, max, false);
}

/**
 * The basis line of the claims a sentence rests on. Cited claims name the source that most of them cite, with
 * "+N more" for the other sources they cite. Industry-level claims are context. A mix of the two says so in
 * one phrase, and the line stays within `BASIS_MAX_CHARS`.
 */
export function basisFromClaims(bundle: Bundle, claims: readonly Claim[]): string {
  if (claims.length === 0) {
    return 'No source';
  }
  const cited = claims.filter((claim) => claim.tier === 'cited');
  if (cited.length === 0) {
    return INDUSTRY_BASIS;
  }
  if (cited.length < claims.length) {
    return MIXED_BASIS;
  }
  const counts = new Map<string, number>();
  for (const claim of cited) {
    for (const id of unique(claim.citations.map((citation) => citation.source_id))) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  // The bundle's own order breaks a tie, so the same claims always name the same source.
  let top: Source | null = null;
  for (const source of bundle.sources) {
    const count = counts.get(source.id) ?? 0;
    if (count > 0 && (top === null || count > (counts.get(top.id) ?? 0))) {
      top = source;
    }
  }
  if (top === null) {
    return 'No source';
  }
  const more = counts.size - 1;
  const suffix = more > 0 ? `${MORE_SEPARATOR}+${more} more` : '';
  const room = BASIS_MAX_CHARS - CITED_PREFIX.length - suffix.length;
  return `${CITED_PREFIX}${sourceLabel(top, room, more > 0)}${suffix}`;
}

function claimsWithIds(bundle: Bundle, ids: readonly string[]): Claim[] {
  const claims = indexBundle(bundle).claims;
  return unique(ids).flatMap((id) => {
    const claim = claims.get(id);
    return claim === undefined ? [] : [claim];
  });
}

/**
 * The claims that say a maker operates the candidate sites of one part (E1): the `operates_site` edges between the
 * maker that the sentence names and its sites. The sentence "operates N plants" rests on these.
 */
export function siteClaimsFor(bundle: Bundle, nodeId: string): Claim[] {
  const site = makerSites(bundle, nodeId)[0];
  if (site === undefined) {
    return [];
  }
  const siteIds = new Set(site.sites.map((node) => node.id));
  const makerId = site.maker.id;
  const ids = bundle.edges
    .filter(
      (edge) =>
        edge.relationship === SITE_RELATIONSHIP &&
        ((edge.target === makerId && siteIds.has(edge.source)) ||
          (edge.source === makerId && siteIds.has(edge.target))),
    )
    .flatMap((edge) => edge.claim_ids);
  return claimsWithIds(bundle, ids);
}

/**
 * The claims behind an unknown statement. A named maker rests on the claims that name it for this part; with no
 * maker named, the line says that no source names one.
 */
export function unknownBasis(
  bundle: Bundle,
  nodeId: string,
  format: (bundle: Bundle, claims: readonly Claim[]) => string = basisFromClaims,
): string {
  const makers = supplyChainFor(bundle, nodeId).makers.filter((node) => node.kind === 'actor');
  if (makers.length === 0) {
    // A brand on the listing is the only thing a reader can check, so the line names the listing that carries it.
    const listed = bundle.edges.filter(
      (edge) => edge.relationship === BRAND_RELATIONSHIP && edge.target === nodeId,
    );
    if (listed.length === 0) {
      return NO_MAKER_BASIS;
    }
    return format(
      bundle,
      claimsWithIds(
        bundle,
        listed.flatMap((edge) => edge.claim_ids),
      ),
    );
  }
  const makerIds = new Set(makers.map((node) => node.id));
  const named = supplyEdges(bundle)
    .filter((edge) => edge.target === nodeId && makerIds.has(edge.source))
    .flatMap((edge) => edge.claim_ids);
  const claims =
    named.length > 0
      ? claimsWithIds(bundle, named)
      : makers.flatMap((maker) => leadClaims(bundle, maker.id));
  return format(bundle, claims);
}

/**
 * The claims of the material links of one part: the supply edges that join its materials to each other or to
 * the part, never a site or a context record. The chain sentence rests on these.
 */
export function materialLinkClaims(bundle: Bundle, nodeId: string): Claim[] {
  const materials = new Set(supplyChainFor(bundle, nodeId).materials.map((node) => node.id));
  if (materials.size === 0) {
    return [];
  }
  const scope = new Set([nodeId, ...materials]);
  const ids = supplyEdges(bundle)
    .filter(
      (edge) =>
        edge.relationship !== SITE_RELATIONSHIP &&
        scope.has(edge.source) &&
        scope.has(edge.target) &&
        (materials.has(edge.source) || materials.has(edge.target)),
    )
    .flatMap((edge) => edge.claim_ids);
  return claimsWithIds(bundle, ids);
}

/** The quiet line of a card with no basis: how much the study rests on, and when it was researched. */
export function quietLine(bundle: Bundle): string {
  const sources = sourceKindCounts(bundle).reduce((total, item) => total + item.count, 0);
  const statements = bundle.claims.length;
  return `${sources} ${sources === 1 ? 'source' : 'sources'} · ${statements} ${statements === 1 ? 'statement' : 'statements'} · researched ${formatDay(bundle.researched_at)}`;
}
