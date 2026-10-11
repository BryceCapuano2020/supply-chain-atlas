import { fireEvent, render, screen, waitFor, type RenderResult } from '@testing-library/react';
import { createRef, forwardRef, useImperativeHandle, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildJourney, type JourneyState } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';

import { Stage, buildStageGlobe } from './Stage';
import { stageView } from './stageView';

import type { GlobeHandle } from '../features/globe';
import type { GlobeViewProps } from '../features/globe/GlobeView';
import type { IllustrationHandle } from '../features/illustration';

// Fake handles: the illustration returns real rectangles, the globe returns projections. Shared state
// lives in vi.hoisted so the mock factories can read what each test sets.
const fake = vi.hoisted(() => ({
  rects: new Map<string, DOMRect>(),
  project: null as
    | null
    | ((
        lat: number,
        lon: number,
      ) => { x: number; y: number; visible: boolean; facing: number } | null),
  stageWidth: 1200,
}));

vi.mock('../features/illustration', () => ({
  ExplodedIllustration: forwardRef<IllustrationHandle>(function IllustrationStub(_props, ref) {
    useImperativeHandle(
      ref,
      () => ({
        partRect: (nodeId: string) => fake.rects.get(nodeId) ?? null,
        partRects: (nodeId: string) => {
          const rect = fake.rects.get(nodeId);
          return rect === undefined ? [] : [rect];
        },
      }),
      [],
    );
    return <div data-testid="illustration-stub" />;
  }),
}));

vi.mock('../features/globe', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/globe')>();
  return {
    ...actual,
    GlobeView: forwardRef<GlobeHandle, GlobeViewProps>(function GlobeStub({ label }, ref) {
      useImperativeHandle(
        ref,
        () => ({
          project: (lat: number, lon: number) => fake.project?.(lat, lon) ?? null,
        }),
        [],
      );
      return <figure data-testid="globe-stub" aria-label={label} />;
    }),
  };
});

const DOM_RECT = (width: number, height: number, left = 0, top = 0) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

type StageProps = ComponentProps<typeof Stage>;

function renderStage(
  overrides: Partial<StageProps> = {},
  stepId = 'part-frame',
): RenderResult & { props: StageProps } {
  const bundle = testBikeBundle;
  const steps = buildJourney(bundle);
  const step = steps.find((item) => item.id === stepId);
  if (step === undefined) {
    throw new Error(`no step ${stepId}`);
  }
  const state: JourneyState = { index: steps.indexOf(step), playing: false };
  const view = stageView(bundle, step, null);
  const props: StageProps = {
    bundle,
    svgUrl: '/products/test-bike/illustration.svg',
    steps,
    step,
    state,
    dispatch: vi.fn(),
    view,
    globe: buildStageGlobe(bundle, view),
    motion: false,
    announcement: '',
    onSelectNode: vi.fn(),
    onSelectPlace: vi.fn(),
    onOpenEvidence: vi.fn(),
    illustrationRef: createRef<IllustrationHandle>(),
    globeRef: createRef<GlobeHandle>(),
    controlsId: 'journey-controls',
    ...overrides,
  };
  const utils = render(<Stage {...props} />);
  return { ...utils, props };
}

/** The leader slots of the overlay, with whether each one is drawn and its path. */
function leaders(container: HTMLElement) {
  return Array.from(container.querySelectorAll<SVGGElement>('g[data-slot]')).map((slot) => ({
    shown: slot.style.display !== 'none',
    path: slot.querySelector('[data-role="line"]')?.getAttribute('d') ?? '',
  }));
}

afterEach(() => {
  fake.rects.clear();
  fake.project = null;
  fake.stageWidth = 1200;
  vi.restoreAllMocks();
});

function measureStage(): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    // The stage is the wide element; every other box sits inside it at the origin.
    const isStage = this.matches('[class*="figures"]');
    return DOM_RECT(isStage ? fake.stageWidth : 600, isStage ? 800 : 400);
  });
}

describe('Stage integration', () => {
  it('draws a leader to each located place, from the illustration part, once the frame loop runs', async () => {
    measureStage();
    fake.rects.set('frame', DOM_RECT(120, 80, 300, 200));
    fake.project = (lat, lon) => ({ x: 400 + lon, y: 300 + lat, visible: true, facing: 0.9 });
    const { container } = renderStage();

    await waitFor(() => {
      const drawn = leaders(container).filter((leader) => leader.shown);
      expect(drawn.length).toBeGreaterThan(0);
      expect(drawn.every((leader) => leader.path.startsWith('M'))).toBe(true);
    });
  });

  it('hides every leader when the globe cannot project a place', async () => {
    measureStage();
    fake.rects.set('frame', DOM_RECT(120, 80, 300, 200));
    fake.project = () => null;
    const { container } = renderStage();

    await waitFor(() => {
      expect(leaders(container).filter((leader) => leader.shown)).toEqual([]);
    });
  });

  it('hides the leaders when the stage is narrower than the connector minimum', async () => {
    measureStage();
    fake.rects.set('frame', DOM_RECT(120, 80, 300, 200));
    fake.project = () => ({ x: 400, y: 300, visible: true, facing: 0.9 });
    fake.stageWidth = 480;
    const { container } = renderStage();

    await waitFor(() => {
      expect(leaders(container).filter((leader) => leader.shown)).toEqual([]);
    });
  });

  it('stops the frame loop when the stage unmounts', async () => {
    measureStage();
    fake.rects.set('frame', DOM_RECT(120, 80, 300, 200));
    fake.project = () => ({ x: 400, y: 300, visible: true, facing: 0.9 });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    const { unmount } = renderStage();

    await waitFor(() => {
      expect(cancel).not.toHaveBeenCalled();
    });
    unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it('steps the journey with the arrow keys from anywhere in the stage', () => {
    const { props } = renderStage();
    const plate = screen.getByRole('region', { name: 'The stage' });
    fireEvent.keyDown(plate, { key: 'ArrowRight' });
    expect(props.dispatch).toHaveBeenLastCalledWith({ type: 'next' });
    fireEvent.keyDown(plate, { key: 'ArrowLeft' });
    expect(props.dispatch).toHaveBeenLastCalledWith({ type: 'prev' });
  });

  it('names the focused part and its place count in the globe label', () => {
    renderStage();
    // The test bundle's frame names no candidate site, so the globe says so, and names no place as one.
    expect(
      screen.getByRole('figure', { name: /Globe: Zero sites on record for Frame/ }),
    ).toBeInTheDocument();
  });
});

describe('Stage: Fig. 2 adapts to the step', () => {
  it('shows the globe for a part with located sources, and no chain or plate', () => {
    const { container } = renderStage({}, 'part-frame');
    expect(screen.getByTestId('globe-stub')).toBeInTheDocument();
    expect(container.querySelector('figure[data-figure="globe"]')).toBeInTheDocument();
  });

  it('shows the chain diagram for a materials beat, under its own heading, with no globe', async () => {
    const { container } = renderStage({}, 'materials-frame');
    expect(screen.queryByTestId('globe-stub')).not.toBeInTheDocument();
    expect(screen.getAllByText('Materials and manufacturing evidence').length).toBeGreaterThan(0);
    // The chain diagram is its own chunk, so it arrives after the stage.
    expect(
      await screen.findByRole('group', {
        name: 'Materials evidence and manufacturing context for Frame',
      }),
    ).toBeInTheDocument();
    expect(container.querySelector('figure[data-figure="chain"]')).toBeInTheDocument();
  });

  it('shows the unknown plate for a part no source places, and lists its questions', () => {
    const { container } = renderStage({}, 'part-wheelset');
    expect(screen.queryByTestId('globe-stub')).not.toBeInTheDocument();
    expect(screen.getAllByText('Maker and material unconfirmed').length).toBeGreaterThan(0);
    expect(screen.getByText('Maker is unconfirmed in the reviewed sources.')).toBeInTheDocument();
    expect(container.querySelector('figure[data-figure="unknown"]')).toBeInTheDocument();
  });

  it('draws no leader on a chain or a plate, whatever the globe holds', () => {
    const steps = buildJourney(testBikeBundle);
    const wheel = steps.find((step) => step.id === 'part-wheelset');
    if (wheel === undefined) {
      throw new Error('no wheelset step');
    }
    const view = stageView(testBikeBundle, wheel, null);
    renderStage({ globe: buildStageGlobe(testBikeBundle, view) }, 'materials-frame');
    expect(leaders(document.body).every((leader) => !leader.shown)).toBe(true);
  });

  it('gives a kettle part with no located place a plate, and the traced part a globe', () => {
    const bundle = testKettleBundle;
    const steps = buildJourney(bundle);
    const body = steps.find((step) => step.id === 'part-body');
    expect(body?.figure).toBe('unknown');
    const heating = steps.find((step) => step.id === 'part-heating_element');
    expect(heating?.figure).toBe('globe');
    expect(bundle.illustration.view_box).toEqual([640, 480]);
  });
});
