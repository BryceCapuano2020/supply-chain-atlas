/* global window, document */
/**
 * Renders the share images: one 1200 by 630 PNG for the catalog and one for each item, written to
 * `<out>/share/`. Each is drawn in the already-installed Playwright Chromium from a small template that
 * uses the self-hosted fonts. An illustration is inlined after the app's own sanitiser (the same file,
 * run in the page), so the image holds nothing the page would not show.
 *
 * Run by postbuild.js when SCV_SHARE_IMAGES=1. It can also run alone: `node scripts/render-share-images.js`.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import {
  escapeHtml,
  fieldNoteOf,
  formatDay,
  numberLabel,
  publishedItems,
  revisedOf,
  SHARE_HEIGHT,
  SHARE_WIDTH,
  summaryOf,
} from './site-pages.js';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = resolve(APP_ROOT, '..', '..');
/** The template's fonts are served from this origin by a route, so the page never loads from anywhere else. */
const FONT_ORIGIN = 'https://share.invalid/';
const FONT_FILES = {
  'newsreader.woff2': '@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2',
  'dm-sans.woff2': '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  'dm-mono-400.woff2': '@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff2',
  'dm-mono-500.woff2': '@fontsource/dm-mono/files/dm-mono-latin-500-normal.woff2',
};

const COLOURS = {
  paper: '#f4f0e8',
  panel: '#fbf9f4',
  ink: '#24221e',
  muted: '#67635b',
  line: '#dcd6cb',
  accentText: '#a64626',
};

const numberFormat = new Intl.NumberFormat('en-US');

function fontFace(family, file, weight) {
  return `@font-face { font-family: '${family}'; src: url(${FONT_ORIGIN}${file}) format('woff2'); font-weight: ${weight}; font-style: normal; font-display: block; }`;
}

const STYLES = `
${fontFace('Atlas Serif', 'newsreader.woff2', '200 800')}
${fontFace('Atlas Sans', 'dm-sans.woff2', '100 1000')}
${fontFace('Atlas Mono', 'dm-mono-400.woff2', '400')}
${fontFace('Atlas Mono', 'dm-mono-500.woff2', '500')}
:root { --paper: ${COLOURS.paper}; --panel: ${COLOURS.panel}; --ink: ${COLOURS.ink}; --muted: ${COLOURS.muted}; --line: ${COLOURS.line}; --accent-text: ${COLOURS.accentText}; }
* { box-sizing: border-box; }
html, body { margin: 0; width: ${SHARE_WIDTH}px; height: ${SHARE_HEIGHT}px; overflow: hidden; background: var(--paper); color: var(--ink); font-family: 'Atlas Sans', system-ui, sans-serif; }
.frame { width: ${SHARE_WIDTH}px; height: ${SHARE_HEIGHT}px; padding: 52px 64px 44px; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.top { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 18px; border-bottom: 1px solid var(--line); }
.wordmark { font-family: 'Atlas Serif', Georgia, serif; font-size: 32px; font-weight: 500; letter-spacing: 0.01em; }
.label { font-family: 'Atlas Mono', ui-monospace, monospace; font-size: 16px; letter-spacing: 0.11em; text-transform: uppercase; }
.field { color: var(--accent-text); }
.body { display: grid; min-height: 0; align-items: center; }
.kicker { color: var(--accent-text); }
.title { font-family: 'Atlas Serif', Georgia, serif; font-weight: 500; letter-spacing: -0.03em; line-height: 0.92; margin: 16px 0 22px; overflow-wrap: anywhere; }
.summary { font-family: 'Atlas Serif', Georgia, serif; font-size: 27px; line-height: 1.3; max-width: 30em; }
.numbers { display: flex; gap: 44px; margin-top: 30px; }
.figure { font-family: 'Atlas Serif', Georgia, serif; font-size: 52px; line-height: 1; }
.figureLabel { display: block; margin-top: 6px; font-size: 14px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }
.plate { background: var(--panel); border: 1px solid var(--line); padding: 22px; }
.plate svg { display: block; width: 100%; height: auto; }
.foot { display: flex; justify-content: space-between; align-items: baseline; padding-top: 16px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; letter-spacing: 0.1em; text-transform: uppercase; font-family: 'Atlas Mono', ui-monospace, monospace; }
.catalog { display: flex; flex-direction: column; justify-content: center; min-height: 0; }
.catalogTitle { font-size: 124px; line-height: 1; margin: 0; white-space: nowrap; }
.catalogRow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 56px; align-items: start; margin-top: 26px; }
.catalogRow .summary { font-size: 26px; }
.list { margin: 0; padding: 0; list-style: none; }
.item { display: grid; grid-template-columns: 80px minmax(0, 1fr) auto; align-items: baseline; gap: 16px; padding: 12px 0; border-top: 1px solid var(--line); }
.item:last-child { border-bottom: 1px solid var(--line); }
.itemNumber { font-family: 'Atlas Serif', Georgia, serif; font-size: 34px; line-height: 1; }
.itemTitle { font-family: 'Atlas Serif', Georgia, serif; font-size: 36px; line-height: 1; letter-spacing: -0.01em; }
.itemCategory { color: var(--muted); }
`;

function page(body) {
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><style>${STYLES}</style></head><body>${body}</body></html>`;
}

function top(fieldLabel) {
  return `<header class="top"><span class="wordmark">Supply Chain Atlas</span><span class="label field">${escapeHtml(fieldLabel)}</span></header>`;
}

function footer(text) {
  return `<footer class="foot"><span>${escapeHtml(text)}</span><span>Cited and probable statements, each with its quote</span></footer>`;
}

function count(value) {
  return numberFormat.format(value);
}

/** The item's frame: its category and title, the summary, three numbers, and its drawing on the right. */
export function itemHtml(entry, drawing) {
  const titleSize = entry.title.length > 22 ? 84 : 112;
  return page(`
<div class="frame">
  ${top(fieldNoteOf(entry) ?? 'Object study')}
  <main class="body" style="grid-template-columns: minmax(0, 1fr) 440px; gap: 56px;">
    <section>
      <p class="label kicker">${escapeHtml(entry.category ?? '')}</p>
      <h1 class="title" style="font-size: ${titleSize}px;">${escapeHtml(entry.title)}</h1>
      <p class="summary">${escapeHtml(summaryOf(entry))}</p>
      <div class="numbers">
        <div><span class="figure">${count(entry.counts.parts)}</span><span class="figureLabel">parts</span></div>
        <div><span class="figure">${count(entry.counts.sources)}</span><span class="figureLabel">sources</span></div>
        <div><span class="figure">${count(entry.counts.open_questions)}</span><span class="figureLabel">open questions</span></div>
      </div>
    </section>
    <figure class="plate" style="margin: 0;" aria-hidden="true">${drawing}</figure>
  </main>
  ${footer(`Researched ${formatDay(entry.researched_at)} · Revised ${formatDay(revisedOf(entry))}`)}
</div>`);
}

/** The catalog's frame: the title across the page, the statement on the left, and each entry as a ruled line on the right. */
export function catalogHtml(entries) {
  const rows = entries
    .map(
      (entry) =>
        `<li class="item"><span class="itemNumber">${entry.number === undefined ? '' : numberLabel(entry.number)}</span><span class="itemTitle">${escapeHtml(entry.title)}</span><span class="label itemCategory">${escapeHtml(entry.category ?? '')}</span></li>`,
    )
    .join('');
  return page(`
<div class="frame">
  ${top('Catalog of object studies')}
  <main class="catalog">
    <h1 class="title catalogTitle">Supply Chain Atlas</h1>
    <div class="catalogRow">
      <p class="summary">Each study traces where the parts of one everyday object come from, with the evidence for every line.</p>
      <ol class="list">${rows}</ol>
    </div>
  </main>
  ${footer(`${count(entries.length)} ${entries.length === 1 ? 'study' : 'studies'} in the catalog`)}
</div>`);
}

/** The sanitiser's own source, stripped of its types and run in the page, so the share image uses the app's rules. */
function sanitizerSource() {
  const source = readFileSync(
    join(APP_ROOT, 'src', 'features', 'illustration', 'sanitizeSvg.ts'),
    'utf8',
  );
  const script = stripTypeScriptTypes(source).replace(/^export /gm, '');
  return `${script}\nwindow.scvSanitizeSvg = sanitizeSvg;`;
}

function fontFileFor(name) {
  const relative = FONT_FILES[name];
  if (relative === undefined) {
    return null;
  }
  return join(REPO_ROOT, 'node_modules', relative);
}

/**
 * Renders every share image. `entries` are the published catalog entries; `outDir` is the built site.
 * Returns the file names it wrote, relative to `<outDir>/share`.
 */
export async function renderShareImages({ outDir, entries, log = console.log }) {
  const shareDir = join(outDir, 'share');
  mkdirSync(shareDir, { recursive: true });
  const published = publishedItems(entries);

  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    throw new Error(
      `Could not start Chromium for the share images (${error instanceof Error ? error.message : String(error)}). Install it with \`make browsers\`, or leave SCV_SHARE_IMAGES unset.`,
    );
  }

  const written = [];
  try {
    const context = await browser.newContext({
      viewport: { width: SHARE_WIDTH, height: SHARE_HEIGHT },
      deviceScaleFactor: 1,
    });
    // Every request the page makes goes through this route. Only the four font files are served, from disk;
    // anything else is aborted and recorded, so the image cannot depend on the network.
    const blocked = [];
    await context.route(
      () => true,
      async (route) => {
        const url = route.request().url();
        if (url.startsWith(FONT_ORIGIN)) {
          const name = new URL(url).pathname.slice(1);
          const file = fontFileFor(name);
          if (file !== null && existsSync(file)) {
            await route.fulfill({
              path: file,
              headers: { 'Access-Control-Allow-Origin': '*' },
              contentType: 'font/woff2',
            });
            return;
          }
        }
        blocked.push(url);
        await route.abort();
      },
    );
    const pageHandle = await context.newPage();
    // An error the page logs fails the run: a blocked request, a missing font or a script error would
    // otherwise put a broken image in the site without a word.
    const pageErrors = [];
    pageHandle.on('console', (message) => {
      if (message.type() === 'error') {
        pageErrors.push(`console: ${message.text()}`);
      }
    });
    pageHandle.on('pageerror', (error) => {
      pageErrors.push(`page error: ${error.message}`);
    });
    const failOnPageErrors = () => {
      if (blocked.length > 0 || pageErrors.length > 0) {
        const detail = [...blocked.map((url) => `blocked request: ${url}`), ...pageErrors].join(
          '\n  ',
        );
        throw new Error(`The share image page made a request or logged an error:\n  ${detail}`);
      }
    };

    // The sanitiser runs once, in a blank page, on each illustration as it is in the built site.
    await pageHandle.setContent(
      '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>',
    );
    await pageHandle.addScriptTag({ content: sanitizerSource() });
    failOnPageErrors();
    const drawings = new Map();
    for (const entry of published) {
      const drawing = entry.illustration_path;
      if (drawing.startsWith('/') || drawing.split(/[\\/]/).includes('..')) {
        throw new Error(`Illustration of ${entry.id} must be a path inside products/.`);
      }
      const text = readFileSync(join(outDir, 'products', drawing), 'utf8');
      const markup = await pageHandle.evaluate(
        ([svgText, prefix]) => window.scvSanitizeSvg(svgText, prefix).outerHTML,
        [text, `share${entry.id.replace(/[^A-Za-z0-9]/g, '')}-`],
      );
      drawings.set(entry.id, markup);
    }

    const jobs = [
      { file: 'catalog.png', html: catalogHtml(published) },
      ...published.map((entry) => ({
        file: `${entry.id}.png`,
        html: itemHtml(entry, drawings.get(entry.id) ?? ''),
      })),
    ];
    for (const job of jobs) {
      await pageHandle.setContent(job.html, { waitUntil: 'load' });
      await pageHandle.evaluate(async () => {
        await document.fonts.load('500 40px "Atlas Serif"');
        await document.fonts.ready;
      });
      failOnPageErrors();
      await pageHandle.screenshot({
        path: join(shareDir, job.file),
        type: 'png',
        clip: { x: 0, y: 0, width: SHARE_WIDTH, height: SHARE_HEIGHT },
      });
      written.push(job.file);
    }
    failOnPageErrors();
    await context.close();
  } finally {
    await browser.close();
  }
  log(`render-share-images: wrote ${written.length} image(s) to ${shareDir}`);
  return written;
}

/** Run alone: `node scripts/render-share-images.js [outDir]`, after a build. */
async function main() {
  const outDir = resolve(APP_ROOT, process.argv[2] ?? 'dist');
  const catalog = JSON.parse(readFileSync(join(outDir, 'products', 'catalog.json'), 'utf8'));
  await renderShareImages({ outDir, entries: catalog });
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
