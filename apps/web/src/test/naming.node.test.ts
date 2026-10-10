import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// The app is product-agnostic. No non-test source may use the words of an item: its title, its node
// labels, its maker and place labels, and its source publishers. The words come from the data at test
// time (every bundle under data/products and both fixtures), so a second item is guarded as soon as its
// bundle exists. Test files and the fixtures are exempt.
const WEB = process.cwd();
const REPO = resolve(WEB, '..', '..');
const PRODUCTS = resolve(REPO, 'data', 'products');
const FIXTURES = resolve(WEB, 'src', 'test', 'fixtures');

/**
 * Words that come out of an item's data and are also ordinary words the code uses. Each has its reason.
 * Every entry must occur in the data (the test checks it), so the list cannot outlive the item it
 * was written for.
 */
const ALLOWED_WORDS: Readonly<Record<string, string>> = {
  aluminium: 'a spelling the merge refuses (house style P1), not an item word',
  assembly: 'the app says assembly for the assembled object',
  body: 'the HTML body element, and the body of a request',
  bottom: 'a layout and CSS word',
  bracket: 'a punctuation word, in a note about a parenthesis',
  catalog: "the catalogue of studies, the app's own word",
  chain: "the app's term for the supply chain of a part",
  city: "the precision of a place, the app's own word",
  countries: "the app's term for the countries on the globe",
  customs: "a context record kind (a customs record), the app's own word",
  cycle: 'an animation cycle',
  district: "the precision of a place, the app's own word",
  element: 'an HTML or SVG element',
  example: 'a generic word in comments and copy',
  front: 'the front page, and front-end code',
  government: "a source kind, the app's own word",
  hall: 'a generic word',
  hosted: 'a generic word',
  industry: "the app's term for industry-level statements",
  list: 'a list in markup and code',
  manufacturers: 'a generic word for a kind of source',
  materials: "the app's term for the materials of a part",
  mirror: 'a generic word in code and comments',
  mirrored: 'a generic word in code and comments',
  news: 'a generic word; the source kind News reporting is a label the brief names',
  owner: "the app's term for an owner's statement",
  plant: "the app's term for a facility, the candidate-site wording",
  press: 'a generic word',
  region: "the precision of a place, the app's own word",
  rear: 'a layout direction word',
  stem: 'a generic word (a line from a bus to its children)',
  switch: 'a control-flow and UI word',
  test: 'test code and comments',
  text: 'a code and CSS word: text properties and the displayed-text rule',
  world: 'the world map package, and generic copy',
  works: 'a generic word',
  frame: 'a layout frame: the page and the stage',
  // Countries of the ISO table the merge script and the tests read (place labels name them).
  cambodia: "a country in the merge script's ISO table",
  china: "a country in the merge script's ISO table",
  côte: "a country in the merge script's ISO table (Côte d'Ivoire)",
  indonesia: "a country in the merge script's ISO table",
  ivoire: "a country in the merge script's ISO table (Côte d'Ivoire)",
  japan: "a country in the merge script's ISO table",
  malaysia: "a country in the merge script's ISO table",
  philippines: "a country in the merge script's ISO table",
  singapore: "a country in the merge script's ISO table",
  thailand: "a country in the merge script's ISO table",
  united: 'a generic word, in the name of a country',
  states: 'a generic word, in the name of a country',
};

interface Bundle {
  title?: string;
  nodes?: { label?: string }[];
  places?: { label?: string }[];
  sources?: { publisher?: string }[];
}

function bundlesUnder(directory: string): Bundle[] {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      const bundle = join(path, 'bundle.json');
      return existsSync(bundle) ? [JSON.parse(readFileSync(bundle, 'utf8')) as Bundle] : [];
    }
    return entry.name.endsWith('.bundle.json')
      ? [JSON.parse(readFileSync(path, 'utf8')) as Bundle]
      : [];
  });
}

/** The phrases an item is known by: its title, node and place labels, and its source publishers. */
function itemPhrases(bundle: Bundle): string[] {
  return [
    bundle.title ?? '',
    ...(bundle.nodes ?? []).map((node) => node.label ?? '').filter((label) => label.length > 3),
    ...(bundle.places ?? []).map((place) => place.label ?? ''),
    ...(bundle.sources ?? []).map((source) => source.publisher ?? ''),
  ].filter((phrase) => phrase.length > 0);
}

function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length >= 4);
}

/** Every word of the items' phrases that names something: the derived vocabulary. */
export function derivedWords(bundles: Bundle[]): string[] {
  const words = new Set<string>();
  for (const bundle of bundles) {
    for (const phrase of itemPhrases(bundle)) {
      for (const word of wordsOf(phrase)) {
        words.add(word);
      }
    }
  }
  return [...words].sort();
}

/** The forbidden words: the derived vocabulary without the allowed generic words. */
export function forbiddenWords(bundles: Bundle[]): string[] {
  return derivedWords(bundles).filter((word) => !(word in ALLOWED_WORDS));
}

function sourceFiles(directory: string, accept: (name: string) => boolean): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      return name === 'test' || name === 'node_modules' ? [] : sourceFiles(path, accept);
    }
    return accept(name) && !/\.test\.(ts|tsx|js|py)$/.test(name) ? [path] : [];
  });
}

/**
 * Every non-test file the guard covers: the app's source and its build scripts, index.html, and the
 * repository's Python scripts. The illustration generators are product-specific by design and are
 * not in scripts/*.py, and make_corpus.py writes the test corpus from the test kettle, so it is exempt.
 */
function guardedFiles(): string[] {
  const web = [
    ...sourceFiles(join(WEB, 'src'), (name) => /\.(ts|tsx|css)$/.test(name)),
    ...sourceFiles(join(WEB, 'scripts'), (name) => /\.(js|ts|mjs)$/.test(name)),
    join(WEB, 'index.html'),
  ];
  const scripts = readdirSync(join(REPO, 'scripts'))
    .filter((name) => name.endsWith('.py') && name !== 'make_corpus.py')
    .map((name) => join(REPO, 'scripts', name));
  return [...web, ...scripts];
}

function escapeForPattern(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('the naming guard', () => {
  const bundles = [...bundlesUnder(PRODUCTS), ...bundlesUnder(FIXTURES)];
  const derived = derivedWords(bundles);

  it('derives the vocabulary from the shipped item and both fixtures', () => {
    expect(bundles.length).toBeGreaterThanOrEqual(3);
    expect(derived).toEqual(expect.arrayContaining(['sports', 'basement', 'shimano']));
  });

  it('allows only words the data really holds, so the allowance cannot go stale', () => {
    const stale = Object.keys(ALLOWED_WORDS).filter((word) => !derived.includes(word));
    expect(stale).toEqual([]);
  });

  it('finds the guarded files, so the scan is not vacuous', () => {
    expect(guardedFiles().length).toBeGreaterThan(50);
  });

  it('contains none of the forbidden words in any guarded file', () => {
    const words = forbiddenWords(bundles);
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])(${words.map(escapeForPattern).join('|')})(?![\\p{L}\\p{N}])`,
      'iu',
    );
    const offenders = guardedFiles().flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => pattern.test(line))
        .map(({ line, index }) => `${relative(REPO, file)}:${index + 1}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
