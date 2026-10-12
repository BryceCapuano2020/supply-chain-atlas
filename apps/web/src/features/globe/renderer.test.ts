import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { atlas, type Atlas } from './atlas';
import { buildGlobeData } from './data';
import { LabelDom } from './overlay';
import { readPalette } from './palette';
import {
  DETAIL_ATTEMPTS,
  DETAIL_BACKOFF_MS,
  DETAIL_FADE_MS,
  GlobeRenderer,
  type RendererInput,
} from './renderer';

/*
 * The renderer on a recording context, with the clock, the frames and the delays in the test's hands. The
 * 50m countries are a fake loader, so each test says exactly when they arrive or fail.
 */
const SIZE = { width: 503, height: 480 };
const TOKENS = {
  '--color-paper': '#f4f0e8',
  '--color-panel': '#fbf9f4',
  '--color-ink': '#24221e',
  '--color-muted': '#77736b',
  '--color-line': '#dcd6cb',
  '--color-accent': '#b64f2c',
};

function recordingContext() {
  return {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    strokeRect: vi.fn(),
    setLineDash: vi.fn(),
    setTransform: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineDashOffset: 0,
    globalAlpha: 1,
  };
}

function makeLabels(): LabelDom {
  const host = document.createElement('div');
  const leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const exit = document.createElement('span');
  return new LabelDom(host, leaders, exit, {
    label: 'label',
    labelActive: 'active',
    name: 'name',
    detail: 'detail',
    leader: 'leader',
    exit: 'exit',
  });
}

interface Harness {
  renderer: GlobeRenderer;
  context: ReturnType<typeof recordingContext>;
  delays: { ms: number; callback: () => void }[];
  viewChanges: boolean[];
  input: RendererInput;
  runFrame(): number;
  advance(ms: number): void;
  frameCount(): number;
}

/** A zoomed-in view, so the close countries are wanted, and a renderer with an injected clock. */
function harness(loadDetail: () => Promise<Atlas>): Harness {
  let now = 0;
  let nextHandle = 1;
  let frames: ((time: number) => void)[] = [];
  const delays: { ms: number; callback: () => void }[] = [];
  const viewChanges: boolean[] = [];
  const context = recordingContext();
  const canvas = document.createElement('canvas');
  const inset = document.createElement('canvas');
  const insetContext = recordingContext();
  const renderer = new GlobeRenderer({
    canvas,
    context: context as unknown as CanvasRenderingContext2D,
    inset: { canvas: inset, context: insetContext as unknown as CanvasRenderingContext2D },
    labels: makeLabels(),
    palette: readPalette(),
    atlas,
    loadDetail,
    pixelRatio: 1,
    clock: () => now,
    requestFrame: (callback) => {
      frames.push(callback);
      return nextHandle++;
    },
    cancelFrame: () => undefined,
    delay: (ms, callback) => {
      delays.push({ ms, callback });
    },
    onUnlabelled: () => undefined,
    onViewChanged: (changed) => viewChanges.push(changed),
  });
  renderer.setSize(SIZE);
  const data = buildGlobeData(testBikeBundle, {
    activeNodeIds: ['frame'],
    activePlaceIds: ['pl-plant'],
    activeRouteIds: [],
    possibleFromPlaceIds: ['pl-plant'],
  });
  const input: RendererInput = {
    points: data.points,
    arcs: data.arcs,
    focus: { lat: 30, lon: 110, zoom: 4 },
    overview: false,
    labelAll: false,
    motion: false,
    reduced: true,
    active: true,
    exit: null,
  };
  renderer.setInput(input);
  return {
    renderer,
    context,
    delays,
    viewChanges,
    input,
    runFrame() {
      const pending = frames;
      frames = [];
      for (const callback of pending) {
        callback(now);
      }
      return pending.length;
    },
    advance(ms: number) {
      now += ms;
    },
    frameCount() {
      return frames.length;
    },
  };
}

/** Lets the promise callbacks of the loader run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await Promise.resolve();
  }
}

beforeEach(() => {
  for (const [name, value] of Object.entries(TOKENS)) {
    document.documentElement.style.setProperty(name, value);
  }
});

afterEach(() => {
  for (const name of Object.keys(TOKENS)) {
    document.documentElement.style.removeProperty(name);
  }
});

describe('GlobeRenderer close countries', () => {
  it('clears Reset view state when focus or plate size changes', () => {
    const h = harness(() => Promise.resolve(atlas));
    h.renderer.pointerDown(200, 200);
    h.renderer.pointerMove(240, 200);
    expect(h.viewChanges.at(-1)).toBe(true);

    h.renderer.setInput({ ...h.input, focus: { lat: 20, lon: 50, zoom: 3 } });
    expect(h.viewChanges.at(-1)).toBe(false);
    h.renderer.pointerDown(200, 200);
    h.renderer.pointerMove(240, 200);
    expect(h.viewChanges.at(-1)).toBe(true);

    h.renderer.setSize({ width: SIZE.width + 20, height: SIZE.height });
    expect(h.viewChanges.at(-1)).toBe(false);
  });

  it('asks for the 50m countries once while they load, and never on every frame', async () => {
    let resolve: (value: Atlas) => void = () => undefined;
    const loadDetail = vi.fn(() => new Promise<Atlas>((done) => (resolve = done)));
    const h = harness(loadDetail);
    for (let frame = 0; frame < 5; frame += 1) {
      h.advance(16);
      h.runFrame();
    }
    expect(loadDetail).toHaveBeenCalledTimes(1);
    resolve(atlas);
    await settle();
  });

  it('retries a failed load at most three times, with a doubling wait, then leaves the 110m in place', async () => {
    const loadDetail = vi.fn(() => Promise.reject(new Error('offline')));
    const h = harness(loadDetail);
    h.runFrame();
    await settle();
    expect(h.delays.map((delay) => delay.ms)).toEqual([DETAIL_BACKOFF_MS]);

    // A frame before the wait is due asks for nothing new; the frame once it is due asks again.
    h.runFrame();
    expect(loadDetail).toHaveBeenCalledTimes(1);
    h.advance(DETAIL_BACKOFF_MS);
    h.delays[0]?.callback();
    h.runFrame();
    expect(loadDetail).toHaveBeenCalledTimes(2);
    await settle();
    expect(h.delays.map((delay) => delay.ms)).toEqual([DETAIL_BACKOFF_MS, DETAIL_BACKOFF_MS * 2]);

    h.advance(DETAIL_BACKOFF_MS * 2);
    h.delays[1]?.callback();
    h.runFrame();
    await settle();
    expect(loadDetail).toHaveBeenCalledTimes(DETAIL_ATTEMPTS);
    // No further delay is scheduled after the last attempt, and no further attempt is made.
    expect(h.delays).toHaveLength(DETAIL_ATTEMPTS - 1);
    h.advance(60000);
    h.runFrame();
    expect(loadDetail).toHaveBeenCalledTimes(DETAIL_ATTEMPTS);
  });

  it('cross-fades the 50m countries in over DETAIL_FADE_MS, and stops drawing frames when it ends', async () => {
    // A distinct object, so the renderer knows the 50m countries are not the base countries.
    const detail: Atlas = { ...atlas };
    const loadDetail = vi.fn(() => Promise.resolve(detail));
    const h = harness(loadDetail);
    h.runFrame();
    await settle();
    // The arrival starts the fade: the frame that draws it, and the frames while it runs, are requested.
    h.advance(50);
    h.runFrame();
    expect(h.frameCount()).toBeGreaterThan(0);
    // The fade is drawn over the base countries: a second land fill at a partial alpha.
    expect(h.context.save).toHaveBeenCalled();
    h.advance(DETAIL_FADE_MS);
    h.runFrame();
    h.runFrame();
    expect(h.frameCount()).toBe(0);
    expect(loadDetail).toHaveBeenCalledTimes(1);
  });
});
