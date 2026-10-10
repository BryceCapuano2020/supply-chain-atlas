/**
 * Pure builders for the pages the static host serves: the catalog, each item, the not-found page, the
 * sitemap and robots.txt. postbuild.js reads and writes the files; nothing here touches the disk.
 *
 * The app imports the same head descriptors and catalog order from this file, so a page built at deploy
 * time and a page reached by moving inside the site carry the same tags.
 */

export const SITE_NAME = 'Supply Chain Atlas';
export const HOME_TITLE = 'Supply Chain Atlas: a catalog of object studies';
export const HOME_DESCRIPTION =
  'Object studies that trace each part of an everyday object back through the sources that name it.';
export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;
export const NOT_FOUND_TITLE = `Not found · ${SITE_NAME}`;
export const NOT_FOUND_DESCRIPTION = 'This page is not in the atlas.';
/** The catalog's standfirst, as the app prints it. The e2e suite checks the two copies agree. */
export const HOME_STATEMENT =
  'Each study traces where the parts of one everyday object come from, with the evidence for every line and a record of what no source could establish.';
/** The meta tag that lists the share images the build made, so a page reached inside the site can name them. */
export const SHARE_META_NAME = 'scv-share-images';

/** Dates as "Oct 10, 2026", in UTC, the way the app reads them. */
const DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** JSON for a script block: `<` is escaped, so no string can end the element early. */
export function jsonForScript(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

/** `Oct 10, 2026` for a bundle date, read in UTC. Unreadable input is returned as it is. */
export function formatDay(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : DAY.format(date);
}

/** The catalog number as printed: `1` becomes `001`. */
export function numberLabel(number) {
  return String(number).padStart(3, '0');
}

/** A URL for a path under the site, with origin and base path. `path` has no leading slash. */
export function siteUrl(origin, base, path = '') {
  return `${origin}${base}${path}`;
}

/**
 * The catalog order, the same as scripts/sync_products.py (build_catalog): by catalog number, with an
 * entry that has none counted as 0, then by id. An unnumbered entry therefore comes first.
 */
export function publishedItems(catalog) {
  return [...catalog].sort((a, b) => {
    const byNumber = (a.number ?? 0) - (b.number ?? 0);
    if (byNumber !== 0) {
      return byNumber;
    }
    if (a.id === b.id) {
      return 0;
    }
    return a.id < b.id ? -1 : 1;
  });
}

/** "Field note 001", or null for an entry without a catalog number. */
export function fieldNoteOf(entry) {
  return entry.number === undefined || entry.number === null
    ? null
    : `Field note ${numberLabel(entry.number)}`;
}

export function summaryOf(entry) {
  return entry.summary ?? entry.subtitle;
}

export function revisedOf(entry) {
  return entry.revised_at ?? entry.researched_at;
}

/**
 * schema.org Dataset for one item: the study is the dataset, and its bundle is the distribution. The
 * creator is left out on purpose, since the atlas does not name an author on the page.
 */
export function itemJsonLd(entry, { canonical, dataUrl }) {
  const note = fieldNoteOf(entry);
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `${SITE_NAME}${note === null ? '' : `, ${note}`}: ${entry.title}`,
    description: summaryOf(entry),
    url: canonical,
    identifier: entry.id,
    inLanguage: 'en',
    isAccessibleForFree: true,
    datePublished: entry.researched_at,
    dateModified: revisedOf(entry),
    distribution: {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: dataUrl,
    },
  };
}

/**
 * The head of one page as data, so the builder writes it as HTML and the app writes it into the document.
 * Title, description and canonical are the page's own; the Open Graph and Twitter tags repeat them. `image`
 * is the share image's address, or null when the file was not made. A page with `noindex` has no canonical
 * link: a canonical would say which page the not-found page stands for, and it is not one.
 *
 * Each entry is `{ kind: 'title', text }`, `{ kind: 'meta', attr: 'name' | 'property', key, content }`,
 * `{ kind: 'link', rel, href }` or `{ kind: 'jsonld', value }`.
 */
export function headEntries({
  title,
  description,
  canonical,
  image,
  imageAlt,
  noindex = false,
  jsonLd,
  shareNames = [],
}) {
  const meta = (attr, key, content) => ({ kind: 'meta', attr, key, content });
  const entries = [{ kind: 'title', text: title }, meta('name', 'description', description)];
  if (canonical !== undefined && canonical !== null) {
    entries.push({ kind: 'link', rel: 'canonical', href: canonical });
  }
  if (noindex) {
    entries.push(meta('name', 'robots', 'noindex'));
  }
  entries.push(meta('name', SHARE_META_NAME, shareNames.join(' ')));
  entries.push(meta('property', 'og:type', 'website'), meta('property', 'og:site_name', SITE_NAME));
  entries.push(
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
  );
  if (canonical !== undefined && canonical !== null) {
    entries.push(meta('property', 'og:url', canonical));
  }
  if (image !== null) {
    entries.push(
      meta('property', 'og:image', image),
      meta('property', 'og:image:width', String(SHARE_WIDTH)),
      meta('property', 'og:image:height', String(SHARE_HEIGHT)),
      meta('property', 'og:image:alt', imageAlt ?? title),
    );
  }
  entries.push(
    meta('name', 'twitter:card', image === null ? 'summary' : 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', description),
  );
  if (image !== null) {
    entries.push(meta('name', 'twitter:image', image));
  }
  if (jsonLd !== undefined) {
    entries.push({ kind: 'jsonld', value: jsonLd });
  }
  return entries;
}

/** The head entries as the HTML the builder writes into index.html. */
export function headTags(options) {
  return headEntries(options).map((entry) => {
    switch (entry.kind) {
      case 'title':
        return `<title>${escapeHtml(entry.text)}</title>`;
      case 'meta':
        return `<meta ${entry.attr}="${escapeHtml(entry.key)}" content="${escapeHtml(entry.content)}" />`;
      case 'link':
        return `<link rel="${escapeHtml(entry.rel)}" href="${escapeHtml(entry.href)}" />`;
      case 'jsonld':
        return `<script type="application/ld+json">${jsonForScript(entry.value)}</script>`;
      default:
        throw new Error(`Unknown head entry ${JSON.stringify(entry)}`);
    }
  });
}

/**
 * Writes the head into the built index.html. The built file carries the site's default head; those tags
 * are removed and the page's own are put in before `</head>`. `#root` gets the page's static skeleton
 * (see `skeletonFor`), so the first text is in the HTML and the app replaces it once its data has loaded.
 * Running it again gives the same result.
 *
 * Every splice uses a function replacer: a title or summary may hold `$&`, `$'`, `` $` `` or `$$`, which a
 * string replacement would read as a pattern.
 */
export function withPage(template, tags, rootHtml = '') {
  const stripped = template
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(
      /\s*<meta\s+(?:name|property)="(?:description|robots|og:[^"]*|twitter:[^"]*|scv-share-images)"[^>]*>/gi,
      '',
    )
    .replace(/\s*<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, '')
    .replace(new RegExp(`\\s*<style id="${PREBOOT_STYLE_ID}">[\\s\\S]*?<\\/style>`, 'g'), '')
    .replace(/\n[ \t]*\n/g, '\n');
  if (!stripped.includes('</head>')) {
    throw new Error('The built index.html has no </head>.');
  }
  const root = /<div id="root">[\s\S]*?<\/div>/;
  if (!root.test(stripped)) {
    throw new Error('The built index.html has no #root element.');
  }
  const preboot = rootHtml === '' ? '' : `<style id="${PREBOOT_STYLE_ID}">${PREBOOT_CSS}</style>`;
  const head = `    ${[preboot, ...tags].filter((tag) => tag !== '').join('\n    ')}\n  </head>`;
  const rootBlock = `<div id="root">${rootHtml}</div>`;
  return stripped.replace('</head>', () => head).replace(root, () => rootBlock);
}

/** The id of the static skeleton in `#root`. The app removes it once its own content is ready. */
export const PREBOOT_ID = 'preboot';
const PREBOOT_STYLE_ID = 'preboot-style';

/**
 * The styles of the skeleton. They copy the geometry of the app's top bar, masthead and catalog
 * header (padding, type sizes, rules), so the text stays where the app draws it when it takes over.
 * Every selector starts with `.scv-pre`, so it never reaches the app's own markup.
 */
export const PREBOOT_CSS = [
  '#root{display:flex;flex-direction:column;min-height:100vh}',
  '.scv-pre-skip{position:absolute;left:16px;top:8px;z-index:10;padding:8px 12px;background:var(--color-panel,#fbf9f4);border:1px solid var(--color-line,#dcd6cb);font-family:var(--font-mono,monospace);font-size:10px;letter-spacing:.11em;text-transform:uppercase;color:var(--color-ink,#24221e);transform:translateY(-200%)}.scv-pre-skip:focus{transform:none;outline:2px solid var(--color-accent,#b64f2c);outline-offset:2px}',
  `#${PREBOOT_ID}{display:flex;flex-direction:column;flex:1 0 auto;width:100%}`,
  '.scv-pre-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px;min-height:40px;padding:8px max(var(--page-inset),calc((100% - var(--page-measure))/2 + var(--page-inset)));border-bottom:1px solid var(--color-line);background:var(--color-panel)}',
  '.scv-pre-wordmark{font-family:var(--font-serif);font-size:1.25rem;font-weight:500;letter-spacing:.01em;line-height:1.2;white-space:nowrap;color:var(--color-ink);text-decoration:none}',
  '.scv-pre-crumbs{flex:1 1 auto;min-width:0;font-family:var(--font-mono);font-size:var(--label-size);letter-spacing:var(--label-tracking);text-transform:uppercase;color:var(--color-muted)}',
  '.scv-pre-crumbs ol{display:flex;flex-wrap:wrap;align-items:baseline;margin:0;padding:0;list-style:none}',
  '.scv-pre-crumbs li+li::before{content:"/";padding:0 8px;color:var(--color-accent-text)}',
  '.scv-pre-crumbs a{color:var(--color-muted);text-decoration:none}',
  '.scv-pre-method{margin-left:auto;display:inline-flex;align-items:center;min-height:24px;font-family:var(--font-mono);font-size:var(--label-size);letter-spacing:var(--label-tracking);text-transform:uppercase;color:var(--color-ink);text-decoration:underline;text-decoration-color:var(--color-accent);text-underline-offset:4px;white-space:nowrap}',
  '.scv-pre-page{flex:1 0 auto;width:100%;max-width:var(--page-measure);margin:0 auto;padding:0 var(--page-inset) var(--space-12)}',
  '.scv-pre-kicker,.scv-pre-eyebrow,.scv-pre-label{margin:0;font-family:var(--font-mono);font-size:var(--label-size);letter-spacing:var(--label-tracking);line-height:1.2;text-transform:uppercase;color:var(--color-accent-text)}',
  '.scv-pre-eyebrow{color:var(--color-muted)}',
  '.scv-pre-kicker{line-height:1.5}',
  '.scv-pre-title{margin:0;font-family:var(--font-serif);font-size:clamp(2.5rem,1.5rem + 1.6vw,3rem);font-weight:500;line-height:1;letter-spacing:-.02em;overflow-wrap:anywhere}',
  '.scv-pre-subtitle{margin:0;font-family:var(--font-serif);font-size:1.0625rem;line-height:1.3;color:var(--color-muted)}',
  '.scv-pre-statement{margin:0;max-width:34ch;font-family:var(--font-serif);font-size:clamp(1.375rem,1.1rem + .9vw,1.75rem);line-height:1.3}',
  '.scv-pre-standfirst{margin:2px 0 0;max-width:60em;font-family:var(--font-serif);font-size:1.0625rem;line-height:1.45}',
  '.scv-pre-masthead{display:grid;gap:2px;padding:var(--space-2) 0 0}',
  '.scv-pre-identity{display:grid;gap:var(--space-1);min-width:0}',
  '.scv-pre-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:var(--space-6)}',
  '.scv-pre-facts{display:grid;grid-template-columns:repeat(4,auto);margin:0;border-top:var(--rule);border-bottom:var(--rule)}',
  '.scv-pre-facts>div{display:grid;align-content:start;padding:var(--space-1) var(--space-4) var(--space-2)}',
  '.scv-pre-facts>div+div{border-left:var(--rule)}',
  '.scv-pre-facts dt{font-family:var(--font-mono);font-size:var(--label-size);letter-spacing:var(--label-tracking);text-transform:uppercase;line-height:1.6;color:var(--color-muted)}',
  '.scv-pre-facts dd{margin:0;font-family:var(--font-serif);font-size:1.5rem;line-height:1.15;white-space:nowrap}',
  '.scv-pre-home{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"kicker facts" "title facts" "statement facts";align-items:end;column-gap:var(--space-8);row-gap:var(--space-4);padding:var(--space-12) 0 var(--space-8)}',
  '.scv-pre-home>.scv-pre-kicker{grid-area:kicker}',
  '.scv-pre-home>.scv-pre-title{grid-area:title;white-space:nowrap;font-size:clamp(3.5rem,1.5rem + 4.6vw,6.5rem);line-height:.9;letter-spacing:-.035em;margin-left:-.04em}',
  '.scv-pre-home>.scv-pre-statement{grid-area:statement}',
  '.scv-pre-home>.scv-pre-facts{grid-area:facts;align-content:start;padding-top:var(--space-3);border-bottom:0;min-width:13rem;grid-template-columns:1fr}',
  '.scv-pre-key{height:160px}',
  '.scv-pre-entries{padding-top:var(--space-8)}',
  '.scv-pre-entries ol{margin:0;padding:0;list-style:none}',
  '.scv-pre-entries li{border-top:var(--rule);padding:var(--space-4) 0}',
  '.scv-pre-entries a{font-family:var(--font-serif);font-size:1.75rem;line-height:1.1;color:var(--color-ink);text-decoration:none}',
  '.scv-pre-entries p{margin:var(--space-1) 0 0;font-family:var(--font-serif);font-size:1.0625rem;line-height:1.45}',
  `.scv-pre-item{max-width:var(--page-measure);margin:0 auto;padding:0 var(--page-inset) var(--space-12)}`,
  '@media (max-width:899px){.scv-pre-row{grid-template-columns:minmax(0,1fr)}.scv-pre-facts{grid-template-columns:repeat(2,minmax(0,1fr))}.scv-pre-facts>div{border-left:0;padding:var(--space-2) var(--space-3)}.scv-pre-facts>div:nth-child(even){border-left:var(--rule)}.scv-pre-facts>div:nth-child(n+3){border-top:var(--rule)}.scv-pre-standfirst{margin-top:var(--space-2);font-size:1rem}}',
  '@media (max-width:1099px){.scv-pre-key{height:291px}}',
  '@media (max-width:599px){.scv-pre-top{gap:8px 16px;padding-inline:var(--page-inset)}.scv-pre-crumbs{order:3;flex-basis:100%}.scv-pre-method{font-size:10px}.scv-pre-home{padding-top:var(--space-8);grid-template-columns:minmax(0,1fr);grid-template-areas:"kicker" "title" "statement" "facts"}.scv-pre-home>.scv-pre-facts{min-width:0}.scv-pre-home>.scv-pre-title{font-size:3.25rem;white-space:normal}.scv-pre-title{font-size:2.25rem}.scv-pre-facts dd{font-size:1.25rem}}',
].join('');

function factsHtml(facts) {
  return `<dl class="scv-pre-facts" aria-hidden="true">${facts
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`)
    .join('')}</dl>`;
}

function wordmarkHtml(base) {
  return `<a class="scv-pre-wordmark" href="${escapeHtml(base)}">${SITE_NAME}</a>`;
}

/**
 * The skeleton of an item's page: the top bar with its breadcrumb, and the masthead with the eyebrow,
 * the title, the subtitle, the four facts and the standfirst. Its text is the catalog entry's own.
 */
export function itemSkeleton(entry, base) {
  const note = fieldNoteOf(entry);
  const eyebrow = [note, entry.category].filter(
    (part) => part !== undefined && part !== null && part !== '',
  );
  const counts = entry.counts;
  const facts = [
    ['Parts', counts.parts],
    ['Sources', counts.sources],
    ['Statements', `${counts.cited} cited · ${counts.probable} probable`],
    ['Open questions', counts.open_questions],
  ];
  return `<div id="${PREBOOT_ID}" class="scv-pre">
<a class="scv-pre-skip" href="#journey-controls">Skip to the journey controls</a><a class="scv-pre-skip" href="#parts">Skip to the parts table</a>
<header class="scv-pre-top">${wordmarkHtml(base)}<nav class="scv-pre-crumbs" aria-label="Breadcrumb"><ol><li><a href="${escapeHtml(base)}">Atlas</a></li><li aria-current="page">${escapeHtml(note === null ? entry.title : `${note} · ${entry.title}`)}</li></ol></nav><span class="scv-pre-method">Method</span></header>
<main id="main" class="scv-pre-page scv-pre-item">
<header class="scv-pre-masthead">
<p class="scv-pre-eyebrow">${escapeHtml(eyebrow.length > 0 ? eyebrow.join(' · ') : 'Object study')}</p>
<div class="scv-pre-row"><div class="scv-pre-identity"><h1 class="scv-pre-title">${escapeHtml(entry.title)}</h1><p class="scv-pre-subtitle">${escapeHtml(entry.subtitle)}</p></div>${factsHtml(facts)}</div>
<p class="scv-pre-standfirst">${escapeHtml(summaryOf(entry))}</p>
</header>
</main>
</div>`;
}

/**
 * The skeleton of the catalog front page: the top bar, the masthead with its statement and facts, a
 * reserved band for the key (the app draws it there), and every study as a link with its summary.
 */
export function homeSkeleton(catalog, base) {
  const items = publishedItems(catalog);
  const latest = items.reduce((newest, entry) => {
    const revised = revisedOf(entry);
    return newest === null || revised > newest ? revised : newest;
  }, null);
  const facts = [
    ['Studies', items.length],
    ['Latest revision', latest === null ? 'None yet' : formatDay(latest)],
  ];
  const rows = items
    .map(
      (entry) =>
        `<li><a href="${escapeHtml(siteUrl('', base, `items/${entry.id}/`))}">${escapeHtml(entry.title)}</a><p>${escapeHtml(summaryOf(entry))}</p></li>`,
    )
    .join('');
  return `<div id="${PREBOOT_ID}" class="scv-pre">
<a class="scv-pre-skip" href="#main">Skip to content</a>
<header class="scv-pre-top">${wordmarkHtml(base)}<span class="scv-pre-method">Method</span></header>
<main id="main" class="scv-pre-page">
<header class="scv-pre-home">
<p class="scv-pre-kicker">Catalog of object studies</p>
<h1 class="scv-pre-title">Supply Chain Atlas</h1>
<p class="scv-pre-statement">${escapeHtml(HOME_STATEMENT)}</p>
${factsHtml(facts)}
</header>
<div class="scv-pre-key" aria-hidden="true"></div>
<section class="scv-pre-entries" aria-label="Studies"><ol>${rows}</ol></section>
</main>
</div>`;
}

/** The skeleton for one of the pages `pageSet` writes: the home page, an item, or none (the not-found page). */
export function skeletonFor(kind, { entry, catalog, base }) {
  if (kind === 'home') {
    return homeSkeleton(catalog, base);
  }
  if (kind === 'item') {
    return itemSkeleton(entry, base);
  }
  return '';
}

/**
 * Every file the build writes, as paths and contents, with no disk access. `hasShare(name)` says whether
 * a share image was made, so a page names only the images that exist.
 */
export function pageSet({ template, catalog, origin, base, hasShare = () => false }) {
  const items = publishedItems(catalog);
  const shareUrl = (name) => (hasShare(name) ? siteUrl(origin, base, `share/${name}.png`) : null);
  const shareNames = [
    ...(hasShare('catalog') ? ['catalog'] : []),
    ...items.filter((entry) => hasShare(entry.id)).map((entry) => entry.id),
  ];
  const homeCanonical = siteUrl(origin, base);
  const files = [];

  files.push({
    path: 'index.html',
    content: withPage(
      template,
      headTags({
        title: HOME_TITLE,
        description: HOME_DESCRIPTION,
        canonical: homeCanonical,
        image: shareUrl('catalog'),
        imageAlt: `${SITE_NAME}: a catalog of object studies`,
        shareNames,
      }),
      skeletonFor('home', { catalog: items, base }),
    ),
  });

  for (const entry of items) {
    const note = fieldNoteOf(entry);
    const canonical = siteUrl(origin, base, `items/${entry.id}/`);
    const title = `${entry.title}${note === null ? '' : ` · ${note}`} · ${SITE_NAME}`;
    files.push({
      path: `items/${entry.id}/index.html`,
      content: withPage(
        template,
        headTags({
          title,
          description: summaryOf(entry),
          canonical,
          image: shareUrl(entry.id),
          imageAlt: note === null ? entry.title : `${note}: ${entry.title}`,
          shareNames,
          jsonLd: itemJsonLd(entry, {
            canonical,
            dataUrl: siteUrl(origin, base, `products/${entry.id}/bundle.json`),
          }),
        }),
        skeletonFor('item', { entry, base }),
      ),
    });
  }

  // The not-found page is served for every unknown address, so it has no canonical link.
  files.push({
    path: '404.html',
    content: withPage(
      template,
      headTags({
        title: NOT_FOUND_TITLE,
        description: NOT_FOUND_DESCRIPTION,
        canonical: undefined,
        image: null,
        noindex: true,
        shareNames,
      }),
    ),
  });

  const urls = [
    { loc: homeCanonical },
    ...items.map((entry) => ({
      loc: siteUrl(origin, base, `items/${entry.id}/`),
      lastmod: revisedOf(entry).slice(0, 10),
    })),
  ];
  files.push({ path: 'sitemap.xml', content: sitemapXml(urls) });
  files.push({ path: 'robots.txt', content: robotsTxt(siteUrl(origin, base, 'sitemap.xml')) });
  return files;
}

export function sitemapXml(urls) {
  const rows = urls
    .map((url) => {
      const lastmod = url.lastmod === undefined ? '' : `<lastmod>${url.lastmod}</lastmod>`;
      return `  <url><loc>${escapeHtml(url.loc)}</loc>${lastmod}</url>`;
    })
    .join('\n');
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`
  );
}

export function robotsTxt(sitemapLocation) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${sitemapLocation}\n`;
}
