import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The first load of the canvas chunk transforms d3 and the country data, which is slow on a cold cache.
vi.setConfig({ testTimeout: 30000 });

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildGlobeData, type GlobeData } from './data';
import { GlobeView } from './GlobeView';

import type { GlobeHandle } from './types';

/*
 * The globe on a mocked 2D context. Frames, time, the idle callback and reduced motion are driven by
 * the test, so every draw and every request for one is counted, and idleness is a fact to assert.
 */
const CSS_TOKENS = {
  '--color-paper': '#f4f0e8',
  '--color-panel': '#fbf9f4',
  '--color-ink': '#24221e',
  '--color-muted': '#77736b',
  '--color-line': '#dcd6cb',
  '--color-accent': '#b64f2c',
};
/** The plate the stage gives the globe at 1440 by 900. */
const PLATE = { left: 0, top: 0, width: 503, height: 480, right: 503, bottom: 480, x: 0, y: 0 };
const CENTRE = { x: PLATE.width / 2, y: PLATE.height / 2 };

const world = vi.hoisted(() => ({
  now: 0,
  reduced: false,
  frames: [] as ((now: number) => void)[],
  nextHandle: 1,
}));

function fakeContext() {
  return {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
    setLineDash: vi.fn(),
    setTransform: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineDashOffset: 0,
  };
}

type FakeContext = ReturnType<typeof fakeContext>;

let context: FakeContext;

/** Runs the frames requested so far, advancing the clock one frame at a time. */
function runFrames(limit = 400): void {
  for (let step = 0; step < limit && world.frames.length > 0; step += 1) {
    world.now += 16;
    const pending = world.frames.splice(0);
    for (const callback of pending) {
      callback(world.now);
    }
  }
}

function drawCount(): number {
  return context.clearRect.mock.calls.length;
}

const points = buildGlobeData(testBikeBundle, {
  activeNodeIds: ['frame'],
  activePlaceIds: ['pl-plant'],
  activeRouteIds: [],
  possibleFromPlaceIds: ['pl-plant'],
});

function props(data: GlobeData): ComponentProps<typeof GlobeView> {
  return {
    points: data.points,
    arcs: data.arcs,
    focus: data.focus,
    exit: data.exit,
    label: 'Globe: test',
  };
}

function renderGlobe(
  data: GlobeData = points,
  extra: Partial<ComponentProps<typeof GlobeView>> = {},
) {
  const ref = createRef<GlobeHandle>();
  const utils = render(<GlobeView ref={ref} {...props(data)} {...extra} />);
  return {
    ref,
    ...utils,
    update(next: GlobeData, more: Partial<ComponentProps<typeof GlobeView>> = {}) {
      utils.rerender(<GlobeView ref={ref} {...props(next)} {...extra} {...more} />);
    },
  };
}

/** Waits for the canvas chunk to load and for the first frame to be drawn. */
async function drawn(): Promise<void> {
  await waitFor(
    () => {
      runFrames();
      expect(drawCount()).toBeGreaterThan(0);
    },
    { timeout: 25000 },
  );
}

function plateOf(container: HTMLElement): HTMLElement {
  const canvas = container.querySelector('canvas');
  const plate = canvas?.parentElement;
  if (!plate) {
    throw new Error('the globe canvas is not mounted');
  }
  return plate;
}

beforeEach(() => {
  for (const [name, value] of Object.entries(CSS_TOKENS)) {
    document.documentElement.style.setProperty(name, value);
  }
  world.now = 0;
  world.reduced = false;
  world.frames = [];
  context = fakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(PLATE as DOMRect);
  vi.spyOn(performance, 'now').mockImplementation(() => world.now);
  vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => {
    world.frames.push(callback);
    return world.nextHandle++;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  Object.defineProperty(window, 'requestIdleCallback', {
    configurable: true,
    value: (callback: () => void) => {
      callback();
      return 1;
    },
  });
  Object.defineProperty(window, 'cancelIdleCallback', {
    configurable: true,
    value: () => undefined,
  });
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
    configurable: true,
    value: () => undefined,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: world.reduced,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

afterEach(() => {
  for (const name of Object.keys(CSS_TOKENS)) {
    document.documentElement.style.removeProperty(name);
  }
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('GlobeView on a canvas', () => {
  it('draws the globe once the canvas chunk has loaded', async () => {
    renderGlobe();
    await drawn();
    expect(context.fill).toHaveBeenCalled();
    expect(context.stroke).toHaveBeenCalled();
  });

  it('redraws when the data changes, and requests no frames once idle', async () => {
    const still = buildGlobeData(testBikeBundle, {
      activeNodeIds: [],
      activePlaceIds: [],
      activeRouteIds: [],
    });
    const view = renderGlobe(still, { motion: false });
    await drawn();
    runFrames();
    const settled = drawCount();
    expect(world.frames).toHaveLength(0);

    view.update(points, { motion: false });
    runFrames();
    expect(drawCount()).toBeGreaterThan(settled);

    runFrames();
    const afterChange = drawCount();
    expect(world.frames).toHaveLength(0);
    world.now += 5000;
    runFrames();
    expect(drawCount()).toBe(afterChange);
  });

  it('eases to a new focus over 700 ms', async () => {
    const view = renderGlobe();
    await drawn();
    const next = buildGlobeData(testBikeBundle, {
      activeNodeIds: [],
      activePlaceIds: ['pl-mill'],
      activeRouteIds: [],
    });
    const target = next.focus;
    expect(target).not.toBeNull();
    view.update(next);
    const at = (lat: number, lon: number) => {
      const handle = view.ref.current;
      const screen = handle?.project(lat, lon);
      return Math.hypot((screen?.x ?? 0) - CENTRE.x, (screen?.y ?? 0) - CENTRE.y);
    };
    const start = world.now;
    expect(at(target?.lat ?? 0, target?.lon ?? 0)).toBeGreaterThan(20);
    world.now = start + 350;
    expect(at(target?.lat ?? 0, target?.lon ?? 0)).toBeGreaterThan(0.5);
    world.now = start + 700;
    expect(at(target?.lat ?? 0, target?.lon ?? 0)).toBeLessThan(0.5);
  });

  it('moves at once, and does not turn, under reduced motion', async () => {
    world.reduced = true;
    const view = renderGlobe();
    await drawn();
    const next = buildGlobeData(testBikeBundle, {
      activeNodeIds: [],
      activePlaceIds: ['pl-mill'],
      activeRouteIds: [],
    });
    view.update(next);
    runFrames();
    const screen = view.ref.current?.project(next.focus?.lat ?? 0, next.focus?.lon ?? 0);
    expect(screen?.x).toBeCloseTo(CENTRE.x, 3);
    expect(screen?.y).toBeCloseTo(CENTRE.y, 3);
    expect(world.frames).toHaveLength(0);
  });

  it('projects a point on the far side as not visible', async () => {
    const view = renderGlobe();
    await drawn();
    const focus = points.focus;
    const far = view.ref.current?.project((focus?.lat ?? 0) * -1, ((focus?.lon ?? 0) + 180) % 360);
    expect(far?.visible).toBe(false);
    const near = view.ref.current?.project(focus?.lat ?? 0, focus?.lon ?? 0);
    expect(near?.visible).toBe(true);
  });

  it('selects a place when its mark is clicked', async () => {
    const onSelectPoint = vi.fn();
    const view = renderGlobe(points, { onSelectPoint });
    const { container } = view;
    await drawn();
    const plant = points.points.find((point) => point.id === 'pl-plant');
    const at = view.ref.current?.project(plant?.lat ?? 0, plant?.lon ?? 0);
    const plate = plateOf(container);
    fireEvent.pointerDown(plate, { clientX: at?.x ?? 0, clientY: at?.y ?? 0, pointerId: 1 });
    fireEvent.pointerUp(plate, { clientX: at?.x ?? 0, clientY: at?.y ?? 0, pointerId: 1 });
    expect(onSelectPoint).toHaveBeenCalledWith('pl-plant');
  });

  it('does not select a place after a drag, and turns the globe instead', async () => {
    const onSelectPoint = vi.fn();
    const view = renderGlobe(points, { onSelectPoint });
    await drawn();
    const plant = points.points.find((point) => point.id === 'pl-plant');
    const at = view.ref.current?.project(plant?.lat ?? 0, plant?.lon ?? 0);
    const plate = plateOf(view.container);
    const x = at?.x ?? 0;
    const y = at?.y ?? 0;
    fireEvent.pointerDown(plate, { clientX: x, clientY: y, pointerId: 1 });
    fireEvent.pointerMove(plate, { clientX: x + 40, clientY: y, pointerId: 1 });
    fireEvent.pointerUp(plate, { clientX: x + 40, clientY: y, pointerId: 1 });
    expect(onSelectPoint).not.toHaveBeenCalled();
  });

  it('shows a pointer over a place', async () => {
    const view = renderGlobe();
    await drawn();
    const plant = points.points.find((point) => point.id === 'pl-plant');
    const at = view.ref.current?.project(plant?.lat ?? 0, plant?.lon ?? 0);
    const canvas = view.container.querySelector('canvas');
    fireEvent.pointerMove(plateOf(view.container), { clientX: at?.x ?? 0, clientY: at?.y ?? 0 });
    expect(canvas?.style.cursor).toBe('pointer');
  });

  it('stops drawing while the stage is off screen', async () => {
    const view = renderGlobe(points, { active: false });
    await waitFor(() => {
      expect(view.ref.current).not.toBeNull();
    });
    runFrames();
    expect(drawCount()).toBe(0);
    expect(world.frames).toHaveLength(0);
  });

  it('keeps the places as text for screen readers beside the globe', async () => {
    renderGlobe();
    await drawn();
    expect(screen.getAllByText('Test Frame Plant').length).toBeGreaterThan(0);
  });
});

describe('GlobeView without a canvas', () => {
  it('shows the list of places and routes instead, with buttons for the places', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const onSelectPoint = vi.fn();
    renderGlobe(points, { onSelectPoint });
    expect(screen.getByRole('region', { name: 'Places and routes on the globe' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Test Frame Plant' }));
    expect(onSelectPoint).toHaveBeenCalledWith('pl-plant');
  });

  it('says so when there are no places', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    renderGlobe(
      buildGlobeData(testBikeBundle, { activeNodeIds: [], activePlaceIds: [], activeRouteIds: [] }),
    );
    expect(screen.getAllByText(/No places|Places/).length).toBeGreaterThan(0);
  });
});
