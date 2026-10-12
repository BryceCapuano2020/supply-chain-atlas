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
export const HOME_STATEMENT = 'Follow one object through its makers, materials and evidence.';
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

/** A safe image URL for one product illustration under the site's public products directory.
 * @param {import('../src/contract/schema').CatalogEntry} entry
 * @param {string} base
 * @returns {string | null}
 */
function publicProductImageUrl(entry, base) {
  const path = entry.illustration_path;
  if (typeof path !== 'string' || typeof entry.id !== 'string') {
    return null;
  }
  const segments = path.split('/');
  if (
    segments.length !== 2 ||
    segments[0] !== entry.id ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(entry.id) ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(segments[1] ?? '')
  ) {
    return null;
  }
  if (typeof base !== 'string') {
    return null;
  }
  const normalizedBase = base.startsWith('/') ? base : `/${base}`;
  const baseSegments = normalizedBase.split('/').filter(Boolean);
  if (
    baseSegments.some(
      (segment) => segment === '.' || segment === '..' || !/^[A-Za-z0-9._~-]+$/.test(segment),
    )
  ) {
    return null;
  }
  const root = normalizedBase.endsWith('/') ? normalizedBase : `${normalizedBase}/`;
  return `${root}products/${segments.map(encodeURIComponent).join('/')}`;
}

function illustrationHtml(entry, base, className) {
  const src = publicProductImageUrl(entry, base);
  if (src === null) {
    return '';
  }
  const [width, height] = entry.illustration_view_box ?? [1400, 800];
  return `<img class="${escapeHtml(className)}" src="${escapeHtml(src)}" width="${escapeHtml(width)}" height="${escapeHtml(height)}" alt="" decoding="async" />`;
}

/** A same-origin fetch preload that the browser can reuse for the app's default credentials. */
function jsonFetchPreload(path) {
  return `<link rel="preload" href="${escapeHtml(path)}" as="fetch" crossorigin />`;
}

function featuredStudyHtml(entry, base) {
  const image = illustrationHtml(entry, base, 'scv-pre-image');
  const note = fieldNoteOf(entry);
  const eyebrow = [note, entry.category].filter(Boolean).join(' · ');
  const href = siteUrl('', base, `items/${entry.id}/`);
  const chips = entry.hero_labels.slice(0, 4);
  const chipsHtml =
    chips.length === 0
      ? ''
      : `<ul class="scv-pre-chips" aria-label="Parts in depth">${chips
          .map((label) => `<li>${escapeHtml(label)}</li>`)
          .join(
            '',
          )}${entry.hero_labels.length > 4 ? `<li>+${entry.hero_labels.length - 4} more</li>` : ''}</ul>`;
  return `<li>
<article class="scv-pre-featured">
<div class="scv-pre-media">${image}</div>
<div class="scv-pre-entry-body">
<p class="scv-pre-entry-eyebrow">${escapeHtml(eyebrow)}</p>
<h3 class="scv-pre-entry-title"><a href="${escapeHtml(href)}" aria-label="Explore ${escapeHtml(entry.title)}">${escapeHtml(entry.title)}</a></h3>
<p class="scv-pre-entry-summary">${escapeHtml(summaryOf(entry))}</p>
<a class="scv-pre-explore" href="${escapeHtml(href)}">Explore ${escapeHtml(entry.title)} <span aria-hidden="true">→</span></a>
<p class="scv-pre-entry-counts">${escapeHtml(entry.counts.parts)} parts · ${escapeHtml(entry.counts.sources)} sources · ${escapeHtml(entry.counts.open_questions)} open questions</p>
${chipsHtml}
</div>
</article>
</li>`;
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
  '.scv-pre-top{display:flex;align-items:center;gap:8px 24px;min-height:52px;padding:3px max(var(--page-inset),calc((100% - var(--page-measure))/2 + var(--page-inset)));border-bottom:1px solid var(--color-line);background:var(--color-panel)}',
  '.scv-pre-wordmark{font-family:var(--font-serif);font-size:1.25rem;font-weight:500;letter-spacing:.01em;line-height:1.2;white-space:nowrap;color:var(--color-ink);text-decoration:none}',
  '.scv-pre-crumbs{min-width:0;font-family:var(--font-sans);font-size:14px;line-height:1.2}',
  '.scv-pre-crumbs a{display:inline-flex;align-items:center;min-height:44px;color:var(--color-muted);text-decoration:none}',
  '.scv-pre-back-compact{display:none}',
  '.scv-pre-method{margin-left:auto;display:inline-flex;align-items:center;min-height:44px;font-family:var(--font-sans);font-size:14px;line-height:1.2;color:var(--color-muted);text-decoration:none;white-space:nowrap}',
  '.scv-pre-page{flex:1 0 auto;width:100%;max-width:var(--page-measure);margin:0 auto;padding:0 var(--page-inset) var(--space-12)}',
  '.scv-pre-first-screen{display:grid;grid-template-rows:auto auto minmax(0,1fr);min-height:calc(100svh - 52px - var(--space-2))}.scv-pre-stage-slot{height:100%;min-height:0}',
  '.scv-pre-kicker,.scv-pre-eyebrow,.scv-pre-label{margin:0;font-family:var(--font-mono);font-size:var(--label-size);letter-spacing:var(--label-tracking);line-height:1.2;text-transform:uppercase;color:var(--color-accent-text)}',
  '.scv-pre-eyebrow{color:var(--color-muted)}',
  '.scv-pre-kicker{line-height:1.5}',
  '.scv-pre-title{margin:0;font-family:var(--font-serif);font-size:clamp(48px,4.5vw,64px);font-weight:500;line-height:.98;letter-spacing:-.025em;overflow-wrap:anywhere}',
  '.scv-pre-subtitle{margin:0;font-family:var(--font-sans);font-size:14px;line-height:1.4;color:var(--color-muted)}',
  '.scv-pre-statement{margin:0;max-width:34ch;font-family:var(--font-serif);font-size:clamp(1.375rem,1.1rem + .9vw,1.75rem);line-height:1.3}',
  '.scv-pre-masthead{display:grid;align-content:start;gap:0;padding:var(--space-4) 0}',
  '.scv-pre-identity{display:grid;gap:var(--space-2);min-width:0;margin-top:4px}',
  '.scv-pre-home{display:grid;gap:var(--space-2);padding:var(--space-6) 0 var(--space-4)}',
  '.scv-pre-home>.scv-pre-title{font-size:clamp(3rem,2rem + 3vw,4.75rem);line-height:.96;letter-spacing:-.035em}',
  '.scv-pre-home>.scv-pre-statement{max-width:42ch;font-size:clamp(1.0625rem,1rem + .3vw,1.25rem);line-height:1.4}',
  '.scv-pre-studies{padding-top:var(--space-4);border-top:var(--rule)}',
  '.scv-pre-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--space-4);padding-bottom:var(--space-1)}',
  '.scv-pre-section-label,.scv-pre-section-count{margin:0;font-family:var(--font-mono);font-size:var(--label-size);font-weight:400;letter-spacing:var(--label-tracking);text-transform:uppercase;color:var(--color-muted)}',
  '.scv-pre-entries{margin:var(--space-2) 0 0;padding:0;list-style:none}',
  '.scv-pre-featured{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:center;gap:var(--space-8);padding:var(--space-6) 0;border-top:var(--rule)}',
  '.scv-pre-media{padding:var(--space-6);border:var(--rule);background:var(--color-paper)}',
  '.scv-pre-image{display:block;width:100%;height:auto}',
  '.scv-pre-entry-body{display:grid;align-content:start;gap:var(--space-3);min-width:0}',
  '.scv-pre-entry-eyebrow,.scv-pre-entry-counts{margin:0;font-family:var(--font-mono);font-size:var(--label-size);letter-spacing:var(--label-tracking);text-transform:uppercase;color:var(--color-muted)}',
  '.scv-pre-chips{display:flex;flex-wrap:wrap;gap:var(--space-1) var(--space-2);margin:0;padding:0;list-style:none}',
  '.scv-pre-chips li{padding:2px 8px;border:var(--rule);font-family:var(--font-mono);font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--color-ink)}',
  '.scv-pre-entry-title{margin:0;font-family:var(--font-serif);font-size:clamp(2rem,1.6rem + 2.4vw,3.75rem);font-weight:500;line-height:1;letter-spacing:-.02em;overflow-wrap:anywhere}',
  '.scv-pre-entry-title a{color:var(--color-ink);text-decoration:none}',
  '.scv-pre-entry-summary{margin:0;font-family:var(--font-serif);font-size:clamp(1.0625rem,1rem + .4vw,1.5rem);line-height:1.4}',
  '.scv-pre-explore{display:inline-flex;align-items:center;width:fit-content;min-height:44px;padding:0 12px;border:var(--rule);background:var(--color-panel);font-family:var(--font-mono);font-size:13px;letter-spacing:var(--label-tracking);text-transform:uppercase;color:var(--color-ink);text-decoration:none}',
  '.scv-pre-contents{position:relative;z-index:2;margin:0 0 8px;font:14px var(--font-sans)}.scv-pre-contents summary{display:flex;align-items:center;gap:8px;width:fit-content;min-height:44px;cursor:pointer;list-style:none;color:var(--color-muted)}.scv-pre-contents summary::-webkit-details-marker{display:none}.scv-pre-contents summary:after{content:"⌄"}.scv-pre-contents nav{position:absolute;display:grid;min-width:240px;padding:8px 16px;border:var(--rule);background:var(--color-paper);box-shadow:0 8px 24px #00000010}.scv-pre-contents a{display:flex;align-items:center;min-height:44px;color:var(--color-ink);text-decoration:none}',
  '.scv-pre-stage{display:grid;grid-template-rows:auto minmax(240px,1fr) auto;height:100%;min-height:0;border:var(--rule);background:var(--color-panel)}',
  '.scv-pre-caption{padding:var(--space-4);border-bottom:var(--rule)}.scv-pre-caption-meta{display:flex;gap:var(--space-4);margin:0 0 var(--space-2);color:var(--color-muted);font:var(--label-size) var(--font-mono);letter-spacing:var(--label-tracking);text-transform:uppercase}.scv-pre-caption h2{margin:0 0 var(--space-2);font:24px/1.14 var(--font-serif)}.scv-pre-finding{max-width:58ch;margin:0;font:20px/1.3 var(--font-serif)}',
  '.scv-pre-figures{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);min-height:0}.scv-pre-figure{display:grid;grid-template-rows:30px minmax(0,1fr);min-width:0;min-height:240px;margin:0;background:var(--color-paper)}.scv-pre-figure+.scv-pre-figure{border-left:var(--rule)}.scv-pre-figure-head{display:flex;align-items:center;gap:var(--space-3);min-width:0;padding:0 var(--space-4);border-bottom:var(--rule);font:1.0625rem/1.2 var(--font-serif)}.scv-pre-figure-media{display:grid;place-items:center;min-height:0;padding:var(--space-4)}.scv-pre-object-image{display:block;width:100%;height:100%;max-height:65vh;object-fit:contain}.scv-pre-map-placeholder{width:100%;height:100%;min-height:180px;background-image:linear-gradient(90deg,transparent 49.8%,var(--color-line) 50%,transparent 50.2%),linear-gradient(transparent 49.8%,var(--color-line) 50%,transparent 50.2%);background-size:48px 48px;opacity:.28}',
  '.scv-pre-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:var(--space-4);padding:var(--space-3) var(--space-4);border-top:var(--rule)}.scv-pre-control-main{display:grid;grid-template-columns:auto minmax(0,1fr);gap:var(--space-2);min-width:0}.scv-pre-control-selection,.scv-pre-control-transport{display:flex;align-items:center;gap:var(--space-2) var(--space-3);min-height:44px}.scv-pre-control-select{width:210px;height:44px;border:var(--rule);background:var(--color-paper)}.scv-pre-control-transport{grid-column:1/-1}.scv-pre-control-transport i{display:block;width:88px;height:44px;border-bottom:1px solid var(--color-line)}.scv-pre-control-transport i:last-child{width:144px}.scv-pre-action-placeholder{width:84px;height:44px;border:var(--rule);background:var(--color-paper)}',
  `.scv-pre-item{max-width:var(--page-measure);margin:0 auto;padding:0 var(--page-inset) var(--space-12)}`,
  '@media (max-width:899px){.scv-pre-first-screen{min-height:0;grid-template-rows:auto auto auto}.scv-pre-masthead{padding-bottom:var(--space-4)}.scv-pre-stage{height:auto;min-height:0;grid-template-rows:auto auto auto auto}.scv-pre-figures{display:contents}.scv-pre-figure-map{grid-row:2;border-top:var(--rule)}.scv-pre-figure-object{grid-row:3;border-top:var(--rule)}.scv-pre-figure{min-height:0;grid-template-rows:28px auto}.scv-pre-figure-map .scv-pre-figure-media{height:clamp(180px,100vw,520px)}.scv-pre-figure-object .scv-pre-figure-media{height:clamp(144px,36vw,230px)}.scv-pre-controls{grid-template-columns:minmax(0,1fr);padding:var(--space-3)}.scv-pre-control-main{grid-template-columns:minmax(0,1fr);gap:var(--space-2)}.scv-pre-control-selection{flex-wrap:wrap}.scv-pre-control-transport{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.scv-pre-control-transport i{width:auto}.scv-pre-action-placeholder{width:84px}}',
  '@media (max-width:719px){.scv-pre-featured{grid-template-columns:minmax(0,1fr);gap:var(--space-3);padding:var(--space-4) 0 var(--space-4)}.scv-pre-media{padding:var(--space-3)}.scv-pre-entry-body{gap:var(--space-2)}.scv-pre-entry-title{font-size:clamp(2rem,8vw,2.5rem)}.scv-pre-entry-summary{font-size:1.0625rem}}',
  '@media (max-width:599px){.scv-pre-top{gap:8px 16px;padding-inline:var(--page-inset)}.scv-pre-back-full{display:none}.scv-pre-back-compact{display:inline}.scv-pre-method{font-size:14px}.scv-pre-home{padding-top:var(--space-6)}.scv-pre-home>.scv-pre-title{font-size:clamp(3rem,2rem + 3vw,4.75rem);white-space:normal}.scv-pre-title{font-size:clamp(36px,9vw,44px)}.scv-pre-caption{padding:var(--space-4) var(--space-3)}.scv-pre-caption h2{font-size:22px}.scv-pre-finding{font-size:18px}}',
].join('');

function wordmarkHtml(base) {
  return `<a class="scv-pre-wordmark" href="${escapeHtml(base)}">${SITE_NAME}</a>`;
}

/**
 * Static first-screen reading frame: preserve the real masthead, opening finding, two-figure plate,
 * and manual controls before the application hydrates. The map is a neutral placeholder, not data.
 */
export function itemSkeleton(entry, base) {
  const note = fieldNoteOf(entry);
  const eyebrow = [note, entry.category].filter(
    (part) => part !== undefined && part !== null && part !== '',
  );
  const image = illustrationHtml(entry, base, 'scv-pre-object-image');
  return `<div id="${PREBOOT_ID}" class="scv-pre">
<a class="scv-pre-skip" href="#journey-controls">Skip to the journey controls</a><a class="scv-pre-skip" href="#parts">Skip to the parts table</a>
<header class="scv-pre-top">${wordmarkHtml(base)}<nav class="scv-pre-crumbs" aria-label="Study navigation"><a href="${escapeHtml(base)}"><span aria-hidden="true">← </span><span class="scv-pre-back-full">All studies</span><span class="scv-pre-back-compact">Atlas</span></a></nav><span class="scv-pre-method">Method</span></header>
<main id="main" class="scv-pre-page scv-pre-item">
<div class="scv-pre-first-screen">
<header class="scv-pre-masthead">
<p class="scv-pre-eyebrow">${escapeHtml(eyebrow.length > 0 ? eyebrow.join(' · ') : 'Object study')}</p>
<div class="scv-pre-identity"><h1 class="scv-pre-title">${escapeHtml(entry.title)}</h1><p class="scv-pre-subtitle">${escapeHtml(entry.subtitle)}</p></div>
</header>
<details class="scv-pre-contents"><summary>Contents</summary><nav aria-label="Study sections"><a href="#explore">Explore</a><a href="#dossier">Part details</a><a href="#disagreements">Build differences</a><a href="#parts">Parts</a><a href="#sources">Sources</a><a href="#method">Research method and data</a></nav></details>
<div class="scv-pre-stage-slot"><section class="scv-pre-stage" aria-label="Build overview">
<div class="scv-pre-caption"><p class="scv-pre-caption-meta"><span>Orientation</span></p><h2>Build overview</h2><p class="scv-pre-finding">${escapeHtml(summaryOf(entry))}</p></div>
<div class="scv-pre-figures" aria-hidden="true">
<figure class="scv-pre-figure scv-pre-figure-object"><figcaption class="scv-pre-figure-head">Object locator</figcaption><div class="scv-pre-figure-media">${image}</div></figure>
<figure class="scv-pre-figure scv-pre-figure-map"><figcaption class="scv-pre-figure-head">Figure 2</figcaption><div class="scv-pre-figure-media"><div class="scv-pre-map-placeholder"></div></div></figure>
</div>
<div class="scv-pre-controls" aria-hidden="true"><div class="scv-pre-control-main"><div class="scv-pre-control-selection"><i class="scv-pre-control-select"></i></div><div class="scv-pre-control-transport"><i></i><i></i></div></div><i class="scv-pre-action-placeholder"></i></div>
</section></div>
</div>
</main>
</div>`;
}

/**
 * The catalog's compact masthead and first featured study, so the first object and its drawing are visible
 * before the app loads. The app replaces this static content once its data is ready.
 */
export function homeSkeleton(catalog, base) {
  const items = publishedItems(catalog);
  const first = items[0];
  const item = first === undefined ? '' : featuredStudyHtml(first, base);
  return `<div id="${PREBOOT_ID}" class="scv-pre">
<a class="scv-pre-skip" href="#main">Skip to content</a>
<header class="scv-pre-top">${wordmarkHtml(base)}<span class="scv-pre-method">Method</span></header>
<main id="main" class="scv-pre-page">
<header class="scv-pre-home">
<p class="scv-pre-kicker">The evidence behind everyday objects</p>
<h1 class="scv-pre-title">Object studies</h1>
<p class="scv-pre-statement">${escapeHtml(HOME_STATEMENT)}</p>
</header>
<section class="scv-pre-studies" aria-label="Studies"><div class="scv-pre-section-head"><h2 class="scv-pre-section-label">Studies</h2><p class="scv-pre-section-count">${items.length} ${items.length === 1 ? 'study' : 'studies'}</p></div>${items.length === 0 ? '<p>No studies have been published yet.</p>' : `<ol class="scv-pre-entries">${item}</ol>`}</section>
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
      [
        jsonFetchPreload(siteUrl('', base, 'products/catalog.json')),
        ...headTags({
          title: HOME_TITLE,
          description: HOME_DESCRIPTION,
          canonical: homeCanonical,
          image: shareUrl('catalog'),
          imageAlt: `${SITE_NAME}: a catalog of object studies`,
          shareNames,
        }),
      ],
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
        [
          jsonFetchPreload(siteUrl('', base, 'products/catalog.json')),
          jsonFetchPreload(siteUrl('', base, `products/${entry.id}/bundle.json`)),
          ...headTags({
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
        ],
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
