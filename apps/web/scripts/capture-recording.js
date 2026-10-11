/**
 * Captures the recording as numbered PNG frames, one per frame of the timeline, for an MP4.
 *
 *   node scripts/capture-recording.js --url <item page> [--aspect 16x9|4x5] [--fps 30] [--out <dir>]
 *                                     [--workers 4] [--encode]
 *
 * --url      the item's page on a running site, e.g. http://localhost:4173/items/xlab-rs7/ (required). The
 *            script adds ?record=1&aspect=...&loop=0&t=...&capture=1 to it, so every frame is clean and fixed.
 * --aspect   16x9 (1920 by 1080, the default) or 4x5 (1080 by 1350).
 * --fps      frames per second of the timeline. 30 by default. The timeline is read from the page, so a
 *            change to the beats needs no change here.
 * --out      the folder for the frames: frame-000001.png and on, plus manifest.json. Default recording/<aspect>.
 * --workers  pages that capture in parallel. 4 by default.
 * --encode   when ffmpeg is on PATH, run the command below to write the MP4 beside the folder. Without it, or
 *            without ffmpeg, the script only prints the command.
 *
 * Needs Chromium for Playwright (make browsers) and the site built and served (make recording does both).
 * The frames are written as the page is drawn, after the globe and the illustration report ready, so a frame
 * is the same whenever it is captured.
 */
/* global document, requestAnimationFrame */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const SIZES = {
  '16x9': { width: 1920, height: 1080 },
  '4x5': { width: 1080, height: 1350 },
};
const READY_TIMEOUT_MS = 30000;

function parseArgs(argv) {
  const options = { url: null, aspect: '16x9', fps: 30, out: null, workers: 4, encode: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`${flag} needs a value`);
      }
      index += 1;
      return next;
    };
    if (flag === '--url') options.url = value();
    else if (flag === '--aspect') options.aspect = value();
    else if (flag === '--fps') options.fps = Number(value());
    else if (flag === '--out') options.out = value();
    else if (flag === '--workers') options.workers = Number(value());
    else if (flag === '--encode') options.encode = true;
    else throw new Error(`unknown option ${flag}`);
  }
  if (options.url === null) {
    throw new Error('--url is required: the item page of a running site');
  }
  if (!SIZES[options.aspect]) {
    throw new Error('--aspect is 16x9 or 4x5');
  }
  if (!Number.isFinite(options.fps) || options.fps <= 0 || options.fps > 60) {
    throw new Error('--fps is a number from 1 to 60');
  }
  if (!Number.isInteger(options.workers) || options.workers < 1 || options.workers > 8) {
    throw new Error('--workers is a whole number from 1 to 8');
  }
  options.out ??= join('recording', options.aspect);
  return options;
}

/** The address of one frozen frame: the record view at `t` ms, held to the closing card. */
function frameUrl(base, aspect, t) {
  const url = new URL(base);
  url.search = `record=1&aspect=${aspect}&loop=0&t=${t}&capture=1`;
  return url.href;
}

function frameName(index) {
  return `frame-${String(index + 1).padStart(6, '0')}.png`;
}

/** Opens one frame and waits until the record view reports that its figures are drawn. */
async function openFrame(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-record-ready="true"]', { timeout: READY_TIMEOUT_MS });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
  await page.waitForTimeout(120);
}

/** The timeline's end, and the beat each frame falls in, read from the page at a time. */
async function readTimeline(page, url) {
  await openFrame(page, url);
  const end = Number(await page.getAttribute('main', 'data-end'));
  if (!Number.isFinite(end) || end <= 0) {
    throw new Error(
      'the record view does not report a timeline end: is this the item page of a built site?',
    );
  }
  return end;
}

function ffmpegCommand(out, fps, aspect) {
  const mp4 = join(out, '..', `recording-${aspect}.mp4`);
  return {
    mp4,
    args: [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      join(out, 'frame-%06d.png'),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '18',
      mp4,
    ],
  };
}

function shellQuote(value) {
  return /^[A-Za-z0-9_./=:%-]+$/.test(value) ? value : `'${value.replace(/'/g, "'\\''")}'`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { width, height } = SIZES[options.aspect];
  const out = resolve(options.out);
  mkdirSync(out, { recursive: true });

  const browser = await chromium.launch();
  const started = performance.now();
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: 'light',
    });
    const probe = await context.newPage();
    const end = await readTimeline(probe, frameUrl(options.url, options.aspect, 0));
    const count = Math.ceil((end * options.fps) / 1000);
    const times = Array.from({ length: count }, (_, index) =>
      Math.round((index * 1000) / options.fps),
    );

    const beats = [];
    let next = 0;
    const worker = async (page) => {
      while (next < times.length) {
        const index = next;
        next += 1;
        const t = times[index];
        await openFrame(page, frameUrl(options.url, options.aspect, t));
        const beat = await page.getAttribute('main', 'data-beat');
        await page.screenshot({ path: join(out, frameName(index)), fullPage: false });
        beats.push({ index, t, beat });
      }
    };
    const pages = await Promise.all(
      Array.from({ length: Math.min(options.workers, times.length) }, () => context.newPage()),
    );
    await Promise.all(pages.map((page) => worker(page)));
    beats.sort((a, b) => a.index - b.index);

    writeFileSync(
      join(out, 'manifest.json'),
      `${JSON.stringify(
        {
          url: options.url,
          aspect: options.aspect,
          width,
          height,
          fps: options.fps,
          end,
          frames: count,
          beats,
        },
        null,
        2,
      )}\n`,
    );
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(
      `captured ${count} frames of ${(end / 1000).toFixed(2)} s at ${options.fps} fps, ${width}x${height}`,
    );
    console.log(`frames: ${out} (frame-000001.png to ${frameName(count - 1)}, manifest.json)`);
    console.log(`time: ${seconds} s with ${Math.min(options.workers, times.length)} pages`);

    const { mp4, args } = ffmpegCommand(out, options.fps, options.aspect);
    const command = ['ffmpeg', ...args].map(shellQuote).join(' ');
    const available = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
    if (options.encode && available) {
      console.log(`encoding: ${command}`);
      const run = spawnSync('ffmpeg', args, { stdio: 'inherit' });
      if (run.status !== 0) {
        throw new Error(`ffmpeg exited with ${run.status}`);
      }
      console.log(`video: ${mp4}`);
    } else {
      console.log(`to make the MP4 (ffmpeg is ${available ? 'on PATH' : 'not on PATH'}):`);
      console.log(`  ${command}`);
      if (options.encode && !available) {
        console.log('--encode needs ffmpeg on PATH; the command above runs once it is installed');
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`capture-recording: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
