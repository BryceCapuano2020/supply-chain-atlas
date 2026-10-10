import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildGlobeData } from './data';
import { MIN_ALTITUDE } from './framing';
import { GlobeView } from './GlobeView';

import type { GlobeHandle } from './types';

/** The lazy scene is a separate chunk; under coverage instrumentation it can take longer than the default. */
const SCENE_TIMEOUT = { timeout: 5000 };

/** The props the scene was last rendered with, so the motion wiring can be read back. */
const lastProps = vi.hoisted((): { current: Record<string, unknown> } => ({ current: {} }));

const stub = vi.hoisted(() => {
  const controls = {
    autoRotate: false,
    autoRotateSpeed: 0,
    minDistance: 0,
    maxDistance: 0,
    zoomToCursor: true,
  };
  const camera = {
    position: { x: 0, y: 0, z: 300 },
    fov: 50,
    near: 0.05,
    updateProjectionMatrix: vi.fn(),
  };
  return {
    camera,
    controls,
    pointOfView: vi.fn(() => ({ lat: 0, lng: 0, altitude: 1.5 })),
    methods: {},
  };
});

vi.mock('react-globe.gl', async () => {
  const React = await import('react');
  stub.methods = {
    pointOfView: stub.pointOfView,
    controls: () => stub.controls,
    renderer: () => ({ setPixelRatio: vi.fn(), domElement: document.createElement('canvas') }),
    pauseAnimation: vi.fn(),
    resumeAnimation: vi.fn(),
    camera: () => stub.camera,
    getGlobeRadius: () => 100,
    getCoords: () => ({ x: 0, y: 0, z: 100 }),
    getScreenCoords: () => ({ x: 240, y: 240 }),
  };
  const Stub = React.forwardRef<unknown, Record<string, unknown>>(function Stub(props, ref) {
    lastProps.current = props;
    React.useImperativeHandle(ref, () => stub.methods, []);
    return React.createElement('div', { 'data-testid': 'globe-stub' });
  });
  return { default: Stub };
});

const data = buildGlobeData(testBikeBundle, {
  activeNodeIds: [],
  activePlaceIds: [],
  activeRouteIds: [],
});

const CSS_TOKENS = {
  '--color-paper': '#f4f0e8',
  '--color-panel': '#fbf9f4',
  '--color-ink': '#24221e',
  '--color-muted': '#77736b',
  '--color-line': '#dcd6cb',
  '--color-accent': '#b64f2c',
};

function withoutWebGL() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
}

function withWebGL() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => ({ loseContext: vi.fn() }),
  } as never);
}

beforeEach(() => {
  for (const [name, value] of Object.entries(CSS_TOKENS)) {
    document.documentElement.style.setProperty(name, value);
  }
  stub.pointOfView.mockClear();
  stub.controls.autoRotate = false;
});

afterEach(() => {
  for (const name of Object.keys(CSS_TOKENS)) {
    document.documentElement.style.removeProperty(name);
  }
  vi.restoreAllMocks();
});

describe('GlobeView without WebGL', () => {
  it('shows the styled list of places and routes instead of the globe', () => {
    withoutWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={data.focus} />);

    expect(screen.queryByTestId('globe-stub')).not.toBeInTheDocument();
    const list = screen.getByRole('region', { name: 'Places and routes on the globe' });
    expect(within(list).getByText('Test Assembly Hall')).toBeInTheDocument();
    expect(within(list).getByText('Test Frame Plant to Test Assembly Hall')).toBeInTheDocument();
  });

  it('calls onSelectPoint when a place button is pressed', () => {
    withoutWebGL();
    const onSelectPoint = vi.fn();
    render(
      <GlobeView
        points={data.points}
        arcs={data.arcs}
        focus={data.focus}
        onSelectPoint={onSelectPoint}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Test Alloy Mill' }));
    expect(onSelectPoint).toHaveBeenCalledTimes(1);
    expect(onSelectPoint).toHaveBeenCalledWith('pl-mill');
  });

  it('says so when there are no places', () => {
    withoutWebGL();
    render(<GlobeView points={[]} arcs={[]} focus={null} />);
    expect(screen.getByText('No places are recorded for this product yet.')).toBeInTheDocument();
  });

  it('labels probable routes in words, not only by line style', () => {
    withoutWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={data.focus} />);
    expect(screen.getByText('Test Alloy Mill to Test Frame Plant').parentElement).toHaveTextContent(
      'Probable',
    );
  });
});

describe('GlobeView with WebGL', () => {
  it('loads the globe lazily and keeps the same list for screen readers', async () => {
    withWebGL();
    const onSelectPoint = vi.fn();
    render(
      <GlobeView
        points={data.points}
        arcs={data.arcs}
        focus={data.focus}
        onSelectPoint={onSelectPoint}
      />,
    );

    // Until the browser is idle the globe is not requested, and the visible fallback stands in.
    expect(
      screen.getByRole('region', { name: 'Places and routes on the globe' }),
    ).toBeInTheDocument();

    expect(await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT)).toBeInTheDocument();
    const list = screen.getByRole('region', { name: 'Places and routes on the globe' });
    expect(screen.getAllByRole('region', { name: 'Places and routes on the globe' })).toHaveLength(
      1,
    );

    // Beside the globe the list is text for screen readers; the keyboard uses the visible fallback.
    expect(within(list).getByText('Test Frame Plant')).toBeInTheDocument();
    expect(onSelectPoint).not.toHaveBeenCalled();
  });

  it('pans to a new focus over 700 milliseconds', async () => {
    withWebGL();
    const { rerender } = render(
      <GlobeView points={data.points} arcs={data.arcs} focus={{ lat: 37.7749, lon: -122.4194 }} />,
    );
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);

    expect(stub.pointOfView).toHaveBeenCalledWith(
      expect.objectContaining({ altitude: MIN_ALTITUDE }),
      0,
    );

    rerender(
      <GlobeView points={data.points} arcs={data.arcs} focus={{ lat: 22.5431, lon: 114.0579 }} />,
    );
    await waitFor(() => {
      expect(stub.pointOfView).toHaveBeenLastCalledWith(
        { lat: 22.5431, lng: 114.0579, altitude: MIN_ALTITUDE },
        700,
      );
    });
  });

  it('raises the camera near plane so flat fills keep depth precision', async () => {
    withWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={data.focus} />);
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);
    expect(stub.camera.near).toBe(2);
    expect(stub.camera.updateProjectionMatrix).toHaveBeenCalled();
  });

  it('does not auto-rotate while a place is focused', async () => {
    withWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={{ lat: 0, lon: 0 }} />);
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);
    expect(stub.controls.autoRotate).toBe(false);
  });

  it('auto-rotates gently when nothing is focused', async () => {
    withWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={null} />);
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);
    expect(stub.controls.autoRotate).toBe(true);
    expect(stub.controls.autoRotateSpeed).toBeGreaterThan(0);
  });

  it('moves instantly and does not rotate under reduced motion', async () => {
    withWebGL();
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('reduce'),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const { rerender } = render(
      <GlobeView points={data.points} arcs={data.arcs} focus={data.focus} />,
    );
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);

    rerender(<GlobeView points={data.points} arcs={data.arcs} focus={{ lat: 0, lon: 0 }} />);
    await waitFor(() => {
      expect(stub.pointOfView).toHaveBeenLastCalledWith(
        expect.objectContaining({ lat: 0, lng: 0 }),
        0,
      );
    });

    rerender(<GlobeView points={data.points} arcs={data.arcs} focus={null} />);
    expect(stub.controls.autoRotate).toBe(false);
  });

  it('projects a point on the near side of the globe', async () => {
    withWebGL();
    const handle = createRef<GlobeHandle>();
    render(<GlobeView ref={handle} points={data.points} arcs={data.arcs} focus={data.focus} />);

    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);
    await act(async () => {
      await Promise.resolve();
    });
    expect(handle.current?.project(0, 0)).toEqual({ x: 240, y: 240, visible: true, facing: 1 });
  });

  it('reports null from project when there is no globe to project onto', () => {
    withoutWebGL();
    const handle = createRef<GlobeHandle>();
    render(<GlobeView ref={handle} points={data.points} arcs={data.arcs} focus={data.focus} />);
    expect(handle.current?.project(0, 0)).toBeNull();
  });
});

/** The keys of the arc layers that flow (the dash that moves along a cited line), as the scene received them. */
function flowingArcKeys(): string[] {
  const layers = lastProps.current['arcsData'] as { key: string }[];
  return layers.map((layer) => layer.key).filter((key) => key.endsWith(':flow'));
}

describe('GlobeView motion wiring', () => {
  it('lets the cited arcs flow while the journey plays', async () => {
    withWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={null} motion />);
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);

    const cited = data.arcs.filter((arc) => arc.tier === 'cited');
    expect(cited.length).toBeGreaterThan(0);
    expect(flowingArcKeys()).toHaveLength(cited.length);
  });

  it('stops the flow and the turning when the reader has paused the journey', async () => {
    withWebGL();
    render(<GlobeView points={data.points} arcs={data.arcs} focus={null} motion={false} />);
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);

    expect(flowingArcKeys()).toEqual([]);
    expect(stub.controls.autoRotate).toBe(false);
  });

  it('stops the flow and the turning under reduced motion, whatever the journey does', async () => {
    withWebGL();
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('reduce'),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    render(<GlobeView points={data.points} arcs={data.arcs} focus={null} motion />);
    await screen.findByTestId('globe-stub', {}, SCENE_TIMEOUT);

    expect(flowingArcKeys()).toEqual([]);
    expect(stub.controls.autoRotate).toBe(false);
  });
});
