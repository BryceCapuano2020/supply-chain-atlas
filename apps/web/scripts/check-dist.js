/**
 * Deploy smoke check for a built site. Given the dist folder, the base path and the origin, it checks that
 * every catalog item has its page, its bundle and (with --share-images) its share image; that each page's
 * canonical link and og:url are under the origin; and that sitemap.xml lists exactly the home page and the
 * items. It prints every problem and exits 1 when there is one.
 *
 *   node scripts/check-dist.js <dist-dir> <base-path> <origin> [--share-images]
 *   node scripts/check-dist.js dist / https://example.org
 *   node scripts/check-dist.js dist /supply-chain-atlas/ https://owner.github.io --share-images
 *
 * Exit codes: 0 when every check passes, 1 when a check fails, 2 when the arguments are wrong.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/** The value of one attribute of one element, with the basic entities decoded. */
function metaContent(html, attr, key) {
  const pattern = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, 'i');
  const match = pattern.exec(html);
  return match === null ? null : decodeEntities(match[1] ?? '');
}

function linkHref(html, rel) {
  const match = new RegExp(`<link\\s+rel="${rel}"\\s+href="([^"]*)"`, 'i').exec(html);
  return match === null ? null : decodeEntities(match[1] ?? '');
}

function decodeEntities(text) {
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}

function locsIn(sitemap) {
  return [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) =>
    decodeEntities(match[1] ?? ''),
  );
}

/**
 * The checks, with no disk access. `readText(relative)` returns a file's text, or null when it is missing.
 * `exists(relative)` says whether a file is there. Returns the list of problems; an empty list is a pass.
 */
export function checkDist({ readText, exists, catalog, base, origin, shareImages = false }) {
  const problems = [];
  const root = base.endsWith('/') ? base : `${base}/`;
  const at = (path) => `${origin}${root}${path}`;

  if (!/^https?:\/\/[^/\s]+$/.test(origin)) {
    return [`the origin "${origin}" must be an origin such as https://example.org, with no path`];
  }
  if (!Array.isArray(catalog)) {
    return ['products/catalog.json must hold a JSON array'];
  }
  const ids = new Set();
  for (const entry of catalog) {
    if (typeof entry?.id !== 'string' || !ID_PATTERN.test(entry.id)) {
      problems.push(`a catalog entry has no valid id: ${JSON.stringify(entry?.id)}`);
      continue;
    }
    if (ids.has(entry.id)) {
      problems.push(`the catalog lists "${entry.id}" twice`);
    }
    ids.add(entry.id);
  }

  /** A page's head, checked for a canonical link and an og:url under the origin. */
  const checkPage = (path, expectedCanonical) => {
    const html = readText(path);
    if (html === null) {
      problems.push(`${path} is missing`);
      return null;
    }
    const canonical = linkHref(html, 'canonical');
    if (canonical !== expectedCanonical) {
      problems.push(
        `${path}: canonical is ${canonical ?? 'missing'}, expected ${expectedCanonical}`,
      );
    }
    if (expectedCanonical !== null) {
      const ogUrl = metaContent(html, 'property', 'og:url');
      if (ogUrl !== expectedCanonical) {
        problems.push(`${path}: og:url is ${ogUrl ?? 'missing'}, expected ${expectedCanonical}`);
      }
    }
    return html;
  };

  checkPage('index.html', at(''));
  for (const id of ids) {
    const page = `items/${id}/index.html`;
    checkPage(page, at(`items/${id}/`));
    if (readText(`products/${id}/bundle.json`) === null) {
      problems.push(`products/${id}/bundle.json is missing`);
    }
    if (shareImages) {
      const image = `share/${id}.png`;
      if (!exists(image)) {
        problems.push(`${image} is missing (share images are on)`);
      }
      const html = readText(page);
      const ogImage = html === null ? null : metaContent(html, 'property', 'og:image');
      if (ogImage !== at(image)) {
        problems.push(`${page}: og:image is ${ogImage ?? 'missing'}, expected ${at(image)}`);
      }
    }
  }
  if (shareImages && !exists('share/catalog.png')) {
    problems.push('share/catalog.png is missing (share images are on)');
  }

  const notFound = readText('404.html');
  if (notFound === null) {
    problems.push('404.html is missing');
  } else if (!/<meta\s+name="robots"\s+content="noindex"/i.test(notFound)) {
    problems.push('404.html is not marked noindex');
  }

  const sitemap = readText('sitemap.xml');
  if (sitemap === null) {
    problems.push('sitemap.xml is missing');
  } else {
    const expected = [at(''), ...[...ids].map((id) => at(`items/${id}/`))];
    const listed = locsIn(sitemap);
    const listedSet = new Set(listed);
    for (const url of expected) {
      if (!listedSet.has(url)) {
        problems.push(`sitemap.xml does not list ${url}`);
      }
    }
    for (const url of listed) {
      if (!expected.includes(url)) {
        problems.push(`sitemap.xml lists ${url}, which is not the home page or a catalog item`);
      }
    }
    if (listed.length !== expected.length) {
      problems.push(
        `sitemap.xml lists ${listed.length} URL(s), expected ${expected.length} (the home page and ${ids.size} item(s))`,
      );
    }
  }
  return problems;
}

function parseArgs(argv) {
  const flags = argv.filter((arg) => arg.startsWith('--'));
  const positional = argv.filter((arg) => !arg.startsWith('--'));
  const [dist, base, origin] = positional;
  const known = new Set(['--share-images']);
  const unknown = flags.filter((flag) => !known.has(flag));
  if (dist === undefined || base === undefined || origin === undefined || positional.length !== 3) {
    return {
      error: 'usage: node scripts/check-dist.js <dist-dir> <base-path> <origin> [--share-images]',
    };
  }
  if (unknown.length > 0) {
    return { error: `unknown option ${unknown.join(', ')}` };
  }
  return { dist, base, origin, shareImages: flags.includes('--share-images') };
}

/** The command line: reads a built folder and prints the problems. */
export function main(argv = process.argv.slice(2), write = console.log, fail = console.error) {
  const args = parseArgs(argv);
  if ('error' in args) {
    fail(`check-dist: ${args.error}`);
    return 2;
  }
  const dist = resolve(args.dist);
  if (!existsSync(dist)) {
    fail(`check-dist: ${dist} does not exist. Run the build first.`);
    return 1;
  }
  const readText = (relative) => {
    const file = join(dist, relative);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  };
  const catalogText = readText('products/catalog.json');
  let catalog;
  try {
    catalog = catalogText === null ? undefined : JSON.parse(catalogText);
  } catch (error) {
    fail(`check-dist: products/catalog.json is not JSON: ${String(error)}`);
    return 1;
  }
  if (catalog === undefined) {
    fail('check-dist: products/catalog.json is missing.');
    return 1;
  }
  const problems = checkDist({
    readText,
    exists: (relative) => existsSync(join(dist, relative)),
    catalog,
    base: args.base,
    origin: args.origin.replace(/\/+$/, ''),
    shareImages: args.shareImages,
  });
  if (problems.length > 0) {
    for (const problem of problems) {
      fail(`check-dist: ${problem}`);
    }
    fail(`check-dist: ${problems.length} problem(s) in ${dist}.`);
    return 1;
  }
  write(
    `check-dist: ${catalog.length} item(s), home page and sitemap.xml checked under ${args.origin}${args.base}${args.shareImages ? ', share images included' : ''}: all checks passed.`,
  );
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
