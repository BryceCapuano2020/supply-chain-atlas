import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ExplodedIllustration,
  type IllustrationHandle,
  type ExplodedIllustrationProps,
} from './ExplodedIllustration';
import { labelTransform } from './placements';

import type { BundleNode, Illustration } from '../../contract/types';

const SVG_TEXT = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 800 600">
  <title>Test bike</title>
  <script>window.injected = true</script>
  <g id="ground"><ellipse cx="400" cy="500" rx="300" ry="8"/></g>
  <g id="frame" data-node-id="frame" onclick="alert(1)"><rect x="250" y="200" width="200" height="120"/></g>
  <g id="wheelset-front" data-node-id="wheelset"><circle cx="600" cy="400" r="60"/></g>
  <g id="wheelset-rear" data-node-id="wheelset"><circle cx="200" cy="400" r="60"/></g>
  <g id="cockpit" data-node-id="cockpit"><rect x="520" y="120" width="30" height="60"/></g>
</svg>`;

const illustration: Illustration = {
  asset: 'illustration.svg',
  view_box: [800, 600],
  parts: [
    { node_id: 'frame', group_id: 'frame', explode: { dx: -40, dy: -20 } },
    { node_id: 'wheelset', group_id: 'wheelset-front', explode: { dx: 60, dy: 30 } },
    { node_id: 'wheelset', group_id: 'wheelset-rear', explode: { dx: -60, dy: 30 } },
    { node_id: 'cockpit', group_id: 'cockpit', explode: { dx: 80, dy: -50 } },
  ],
};

const nodes: BundleNode[] = [
  {
    id: 'frame',
    label: 'Frame',
    kind: 'component',
    category: 'frame',
    chain_tier: 1,
    claim_ids: [],
    hotspot: { x: 40, y: 55 },
  },
  {
    id: 'wheelset',
    label: 'Wheelset',
    kind: 'component',
    category: 'wheels',
    chain_tier: 1,
    claim_ids: [],
    hotspot: { x: 70, y: 72 },
  },
  {
    id: 'cockpit',
    label: 'Cockpit',
    kind: 'component',
    category: 'cockpit',
    chain_tier: 1,
    claim_ids: [],
    hotspot: { x: 70, y: 30 },
  },
];

const SVG_URL = '/products/test-bike/illustration.svg';

function okResponse(text: string) {
  return { ok: true, status: 200, text: () => Promise.resolve(text) };
}

function stubReducedMotion(reduce: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: reduce && query.includes('reduce'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

function bike(props: Partial<ExplodedIllustrationProps> = {}) {
  return {
    svgUrl: SVG_URL,
    illustration,
    nodes,
    heroNodeIds: ['frame', 'wheelset'],
    exploded: false,
    activeNodeId: null,
    title: 'Test Bike',
    onSelectNode: vi.fn(),
    ...props,
  };
}

function group(container: HTMLElement, id: string): SVGGElement {
  // Ids are prefixed when the illustration mounts (C14), so the group is found by its suffix.
  const element = container.querySelector<SVGGElement>(`[id$="-${id}"]`);
  if (!element) {
    throw new Error(`Missing group ${id}`);
  }
  return element;
}

async function loaded(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
}

describe('ExplodedIllustration', () => {
  beforeEach(() => {
    stubReducedMotion(true);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(SVG_TEXT)));
  });

  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
    vi.restoreAllMocks();
  });

  describe('loading states', () => {
    it('shows a loading skeleton while the illustration is fetched', () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise(() => undefined)),
      );
      render(<ExplodedIllustration {...bike()} />);
      expect(screen.getByRole('status')).toHaveTextContent('Loading illustration');
    });

    it('mounts the sanitised svg with the view box from the illustration', async () => {
      const { container } = render(<ExplodedIllustration {...bike()} />);
      await loaded();
      const svg = container.querySelector('svg[viewBox="0 0 800 600"]');
      expect(svg).not.toBeNull();
      expect(container.querySelector('script')).toBeNull();
      expect(container.querySelector('[onclick]')).toBeNull();
      expect(window).not.toHaveProperty('injected');
    });

    it('names the figure after the product title', async () => {
      render(<ExplodedIllustration {...bike()} />);
      await loaded();
      expect(screen.getByRole('figure', { name: 'Test Bike' })).toBeInTheDocument();
    });

    it('reports readiness for the selected-part drawing and its locator separately', async () => {
      const onReady = vi.fn();
      const onLocatorReady = vi.fn();
      render(
        <ExplodedIllustration {...bike({ activeNodeId: 'frame', onReady, onLocatorReady })} />,
      );

      await waitFor(() => {
        expect(onReady).toHaveBeenCalledOnce();
        expect(onLocatorReady).toHaveBeenCalledOnce();
      });
    });

    it("names the figure from the title prop, and never from the asset's own title", async () => {
      const asset = SVG_TEXT.replace(
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 800 600">',
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 800 600" role="img" aria-labelledby="rs7-title">',
      ).replace(
        '<title>Test bike</title>',
        '<title id="rs7-title">X-LAB RS7 road bike, exploded</title>',
      );
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(asset)));
      const { container } = render(<ExplodedIllustration {...bike({ title: 'Test Bike' })} />);
      await loaded();

      expect(screen.getByRole('figure', { name: 'Test Bike' })).toBeInTheDocument();
      expect(container.querySelector('svg')).not.toBeNull();
      expect(container.querySelector('svg')).not.toHaveTextContent('RS7');
      expect(container.querySelector('[aria-labelledby]')).not.toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /RS7/ })).not.toBeInTheDocument();
    });

    it('shows the error and retries the fetch when the request fails', async () => {
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new Error('Network is down'))
        .mockResolvedValueOnce(okResponse(SVG_TEXT));
      vi.stubGlobal('fetch', fetchMock);
      const { container } = render(<ExplodedIllustration {...bike()} />);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('The illustration could not be loaded.');
      expect(alert).toHaveTextContent('Network is down');

      const user = userEvent.setup();
      await user.click(within(alert).getByRole('button', { name: 'Try again' }));

      await waitFor(() => {
        expect(container.querySelector('svg[viewBox]')).not.toBeNull();
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('reports an HTTP failure with its status', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
      render(<ExplodedIllustration {...bike()} />);
      expect(await screen.findByRole('alert')).toHaveTextContent('answered 404');
    });

    it('reports a non-SVG response as an error rather than mounting it', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('<html></html>')));
      render(<ExplodedIllustration {...bike()} />);
      expect(await screen.findByRole('alert')).toHaveTextContent('not an <svg>');
    });
  });

  describe('hotspots and emphasis', () => {
    it('renders one button per node that has a part, named by its label', async () => {
      render(<ExplodedIllustration {...bike()} />);
      await loaded();
      expect(screen.getByRole('button', { name: 'Frame' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Wheelset' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cockpit' })).toBeInTheDocument();
      expect(screen.getAllByRole('button')).toHaveLength(3);
    });

    it('calls onSelectNode with the node id when a hotspot is pressed', async () => {
      const onSelectNode = vi.fn();
      render(<ExplodedIllustration {...bike({ onSelectNode })} />);
      await loaded();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Frame' }));
      expect(onSelectNode).toHaveBeenCalledWith('frame');
    });

    it('marks the active node with aria-pressed, full strength and a lift, and fades the rest', async () => {
      const { container } = render(<ExplodedIllustration {...bike({ activeNodeId: 'frame' })} />);
      await loaded();
      expect(screen.getByRole('button', { name: 'Frame' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByRole('button', { name: 'Cockpit' })).not.toBeInTheDocument();
      expect(container.querySelector('[data-detail]')).not.toBeNull();
      expect(group(container, 'frame')).toHaveAttribute('data-emphasis', 'active');
      expect(group(container, 'wheelset-front')).toHaveAttribute('data-emphasis', 'faded');
      expect(group(container, 'cockpit')).toHaveAttribute('data-emphasis', 'faded');
    });

    it('keeps hero parts full and steps other parts back when exploded', async () => {
      const { container } = render(<ExplodedIllustration {...bike({ exploded: true })} />);
      await loaded();
      expect(group(container, 'frame')).toHaveAttribute('data-emphasis', 'full');
      expect(group(container, 'wheelset-front')).toHaveAttribute('data-emphasis', 'full');
      expect(group(container, 'cockpit')).toHaveAttribute('data-emphasis', 'quiet');
    });

    it('draws every part in full when assembled and nothing is active', async () => {
      const { container } = render(<ExplodedIllustration {...bike()} />);
      await loaded();
      expect(group(container, 'cockpit')).toHaveAttribute('data-emphasis', 'full');
    });

    it('labels hero nodes when exploded but not other nodes until they are hovered', async () => {
      const user = userEvent.setup();
      render(<ExplodedIllustration {...bike({ exploded: true })} />);
      await loaded();
      expect(screen.getByText('Frame', { selector: 'span' })).toBeInTheDocument();
      expect(screen.queryByText('Cockpit', { selector: 'span' })).not.toBeInTheDocument();

      await user.hover(screen.getByRole('button', { name: 'Cockpit' }));
      expect(screen.getByText('Cockpit', { selector: 'span' })).toBeInTheDocument();
    });
  });

  describe('explode transforms', () => {
    it('moves each part group by its explode offset (reduced motion, instant)', async () => {
      const { container, rerender } = render(<ExplodedIllustration {...bike()} />);
      await loaded();
      expect(group(container, 'frame')).toHaveAttribute('transform', 'translate(0 0)');

      rerender(<ExplodedIllustration {...bike({ exploded: true })} />);
      // Recorded offsets at EXPLODE_TRAVEL (0.72).
      expect(group(container, 'frame')).toHaveAttribute('transform', 'translate(-28.8 -14.4)');
      expect(group(container, 'wheelset-front')).toHaveAttribute(
        'transform',
        'translate(43.2 21.6)',
      );
      expect(group(container, 'wheelset-rear')).toHaveAttribute(
        'transform',
        'translate(-43.2 21.6)',
      );
      expect(group(container, 'cockpit')).toHaveAttribute('transform', 'translate(57.6 -36)');
    });

    it('returns the parts to the assembled position when collapsed', async () => {
      const { container, rerender } = render(
        <ExplodedIllustration {...bike({ exploded: true })} />,
      );
      await loaded();
      rerender(<ExplodedIllustration {...bike({ exploded: false })} />);
      expect(group(container, 'frame')).toHaveAttribute('transform', 'translate(0 0)');
    });

    it('animates over time when motion is allowed, and finishes at the offset', async () => {
      stubReducedMotion(false);
      const { container, rerender } = render(<ExplodedIllustration {...bike()} />);
      await loaded();

      rerender(<ExplodedIllustration {...bike({ exploded: true })} />);
      expect(group(container, 'frame')).not.toHaveAttribute('transform', 'translate(-28.8 -14.4)');

      await waitFor(
        () =>
          expect(group(container, 'frame')).toHaveAttribute('transform', 'translate(-28.8 -14.4)'),
        { timeout: 2500 },
      );
    });

    it('moves the hotspot with its part when exploded', async () => {
      render(<ExplodedIllustration {...bike({ exploded: true })} />);
      await loaded();
      const button = screen.getByRole('button', { name: 'Frame' });
      // The frame's offset is drawn at EXPLODE_TRAVEL (0.72), so the hotspot moves 0.72 of the old step.
      expect(parseFloat(button.style.left)).toBeCloseTo(36.4);
      expect(parseFloat(button.style.top)).toBeCloseTo(55 - (14.4 / 600) * 100);
    });

    it('keeps the hotspot on the node home point when assembled', async () => {
      render(<ExplodedIllustration {...bike()} />);
      await loaded();
      const button = screen.getByRole('button', { name: 'Frame' });
      expect(button).toHaveStyle({ left: '40%' });
      expect(button).toHaveStyle({ top: '55%' });
    });
  });

  describe('partRect', () => {
    it('returns the union of every part group of a node', async () => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const rects: Record<string, { left: number; top: number; right: number; bottom: number }> =
          {
            'wheelset-front': { left: 500, top: 300, right: 700, bottom: 500 },
            'wheelset-rear': { left: 100, top: 320, right: 300, bottom: 520 },
            frame: { left: 250, top: 200, right: 450, bottom: 320 },
          };
        // The mounted ids carry the illustration's prefix (C14); the rectangles are keyed by the bare id.
        const bare = this.id.replace(/^svg[a-zA-Z0-9]*-/, '');
        const rect = rects[bare] ?? { left: 0, top: 0, right: 0, bottom: 0 };
        return {
          ...rect,
          x: rect.left,
          y: rect.top,
          width: rect.right - rect.left,
          height: rect.bottom - rect.top,
          toJSON: () => rect,
        };
      });

      const ref = createRef<IllustrationHandle>();
      render(<ExplodedIllustration {...bike()} ref={ref} />);
      await loaded();

      const wheels = ref.current?.partRect('wheelset');
      expect(wheels).not.toBeNull();
      expect(wheels?.left).toBe(100);
      expect(wheels?.top).toBe(300);
      expect(wheels?.right).toBe(700);
      expect(wheels?.bottom).toBe(520);
      expect(wheels?.width).toBe(600);
      expect(wheels?.height).toBe(220);

      expect(ref.current?.partRect('frame')?.width).toBe(200);
      expect(ref.current?.partRect('saddle')).toBeNull();
    });
  });
});

describe('labelTransform', () => {
  it('centres a label above its part, and moves it below a part near the top of the plate', () => {
    expect(labelTransform({ x: 50, y: 50 })).toBe('translate(-50%, calc(-100% - 12px))');
    expect(labelTransform({ x: 50, y: 5 })).toBe('translate(-50%, 12px)');
  });

  it('pins a label to the plate edge for a part at the left or the right', () => {
    expect(labelTransform({ x: 4, y: 50 })).toBe('translate(0, calc(-100% - 12px))');
    expect(labelTransform({ x: 96, y: 50 })).toBe('translate(-100%, calc(-100% - 12px))');
  });
});
