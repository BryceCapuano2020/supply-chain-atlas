import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { BundleNode, IllustrationPart, Illustration } from '../../contract/types';
import { anchorAt, emphasisFor, labelSide, type LabelSide, type Point } from './layout';
import {
  clockProgress,
  easeInOutCubic,
  partOffset,
  partTransform,
  staggerOffsets,
  stepClock,
} from './motion';
import { sanitizeSvg } from './sanitizeSvg';
import styles from './ExplodedBike.module.css';

export interface BikeHandle {
  /** Union bounding rectangle, in client pixels, of every part group of a node. */
  partRect(nodeId: string): DOMRect | null;
}

export interface ExplodedBikeProps {
  svgUrl: string;
  illustration: Illustration;
  nodes: readonly BundleNode[];
  heroNodeIds: readonly string[];
  exploded: boolean;
  activeNodeId: string | null;
  onSelectNode?: (id: string) => void;
  className?: string;
  /** Accessible name of the figure, normally the product title. */
  title?: string;
  caption?: ReactNode;
}

interface MountedPart {
  element: Element;
  base: string;
  /** Centre of the group's own bounding box, in view box units. Absent outside a browser. */
  center: Point | null;
}

/** The part of the illustration shown: its view box, cropped to the parts and their explode travel. */
interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ReadyState {
  key: string;
  status: 'ready';
  parts: ReadonlyMap<string, MountedPart>;
  /** The crop with the parts assembled, and the crop that holds them at the end of their travel. */
  assembled: Frame;
  exploded: Frame;
}

interface FailedState {
  key: string;
  status: 'error';
  message: string;
}

interface Placement {
  nodeId: string;
  label: string;
  hero: boolean;
  side: LabelSide;
  home: Point;
  current: Point;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'An unknown error occurred.';
}

function roundPercent(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function centreOf(element: Element): Point | null {
  const graphic = element as Partial<SVGGraphicsElement>;
  if (typeof graphic.getBBox !== 'function') {
    return null;
  }
  const box = graphic.getBBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The frame that holds every part in its assembled place and at the far end of its explode travel,
 * with a small margin. The bike then fills the plate instead of the empty space around it.
 */
function frameFor(
  illustration: Illustration,
  parts: ReadonlyMap<string, MountedPart>,
  fallback: Frame,
  travel: boolean,
): Frame {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const part of illustration.parts) {
    const mounted = parts.get(part.group_id);
    const graphic = mounted?.element as Partial<SVGGraphicsElement> | undefined;
    if (!graphic || typeof graphic.getBBox !== 'function') {
      continue;
    }
    const box = graphic.getBBox();
    const moves: readonly (readonly [number, number])[] = travel
      ? [
          [0, 0],
          [part.explode.dx, part.explode.dy],
        ]
      : [[0, 0]];
    for (const [dx, dy] of moves) {
      left = Math.min(left, box.x + dx);
      top = Math.min(top, box.y + dy);
      right = Math.max(right, box.x + box.width + dx);
      bottom = Math.max(bottom, box.y + box.height + dy);
    }
  }
  if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) {
    return fallback;
  }
  const pad = Math.max(right - left, bottom - top) * 0.03;
  return {
    x: left - pad,
    y: top - pad,
    width: right - left + pad * 2,
    height: bottom - top + pad * 2,
  };
}

/** Linear blend of two frames: t = 0 gives `from`, t = 1 gives `to`. */
function blendFrames(from: Frame, to: Frame, t: number): Frame {
  const mix = (a: number, b: number) => a + (b - a) * t;
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    width: mix(from.width, to.width),
    height: mix(from.height, to.height),
  };
}

function collectParts(svg: SVGSVGElement): Map<string, MountedPart> {
  const parts = new Map<string, MountedPart>();
  svg.querySelectorAll('[id]').forEach((element) => {
    if (element.id) {
      parts.set(element.id, {
        element,
        base: element.getAttribute('transform') ?? '',
        center: centreOf(element),
      });
    }
  });
  return parts;
}

function buildPlacements(
  nodes: readonly BundleNode[],
  mountedParts: readonly IllustrationPart[],
  parts: ReadonlyMap<string, MountedPart>,
  offsets: ReadonlyMap<string, number>,
  clock: number,
  heroNodeIds: readonly string[],
  fullViewBox: readonly [number, number],
  frame: Frame,
): Placement[] {
  const hero = new Set(heroNodeIds);
  const [fullWidth, fullHeight] = fullViewBox;
  // Hotspots are percent of the full view box. Positions are moved into the cropped frame.
  const intoFrame = (x: number, y: number): Point => ({
    x: roundPercent(((x - frame.x) / frame.width) * 100),
    y: roundPercent(((y - frame.y) / frame.height) * 100),
  });
  const placements: Placement[] = [];
  for (const node of nodes) {
    const nodeParts = mountedParts.filter((part) => part.node_id === node.id);
    const first = nodeParts[0];
    if (!first) {
      continue;
    }
    const centre = parts.get(first.group_id)?.center;
    let home: Point | null = null;
    if (node.hotspot) {
      home = intoFrame((node.hotspot.x / 100) * fullWidth, (node.hotspot.y / 100) * fullHeight);
    } else if (centre) {
      home = intoFrame(centre.x, centre.y);
    }
    if (!home) {
      continue;
    }
    const offsetsForNode = nodeParts.map((part) =>
      partOffset(part, clockProgress(clock, offsets.get(part.group_id) ?? 0)),
    );
    placements.push({
      nodeId: node.id,
      label: node.label,
      hero: hero.has(node.id),
      side: labelSide(home.x),
      home,
      current: anchorAt(home, offsetsForNode, [frame.width, frame.height]),
    });
  }
  return placements;
}

/**
 * Exploded product illustration. The SVG is fetched, sanitised and mounted by hand so that
 * the component stays product-agnostic: each part group is moved by its `explode` offset.
 */
export const ExplodedBike = forwardRef<BikeHandle, ExplodedBikeProps>(function ExplodedBike(
  {
    svgUrl,
    illustration,
    nodes,
    heroNodeIds,
    exploded,
    activeNodeId,
    onSelectNode,
    className,
    title,
    caption,
  },
  ref,
) {
  const [viewWidth, viewHeight] = illustration.view_box;
  const hostRef = useRef<HTMLDivElement>(null);

  const [attempt, setAttempt] = useState(0);
  const requestKey = `${svgUrl}#${attempt}`;
  const [mount, setMount] = useState<ReadyState | FailedState | null>(null);
  const current = mount && mount.key === requestKey ? mount : null;
  const ready = current?.status === 'ready' ? current : null;
  const failure = current?.status === 'error' ? current : null;

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(prefersReducedMotion);
  const target = exploded ? 1 : 0;
  const [clock, setClock] = useState(target);
  const clockRef = useRef(target);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setReduceMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      clockRef.current = target;
      return;
    }
    if (clockRef.current === target) {
      return;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = stepClock(clockRef.current, target, now - last);
      last = now;
      clockRef.current = next;
      setClock(next);
      if (next !== target) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduceMotion]);

  const shownClock = reduceMotion ? target : clock;

  // The crop eases from the assembled bike to the exploded one as the parts travel, so the
  // assembled bike fills the plate and the camera pulls back with the explode.
  const fullFrame = { x: 0, y: 0, width: viewWidth, height: viewHeight };
  const frame = ready
    ? blendFrames(ready.assembled, ready.exploded, easeInOutCubic(shownClock))
    : fullFrame;

  useEffect(() => {
    const host = hostRef.current;
    const controller = new AbortController();
    fetch(svgUrl, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`The illustration server answered ${response.status}.`);
        }
        return response.text();
      })
      .then((text) => {
        if (controller.signal.aborted || !host) {
          return;
        }
        const svg = sanitizeSvg(text);
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');
        svg.setAttribute('focusable', 'false');
        host.replaceChildren(svg);
        const parts = collectParts(svg);
        const full = { x: 0, y: 0, width: viewWidth, height: viewHeight };
        setMount({
          key: requestKey,
          status: 'ready',
          parts,
          assembled: frameFor(illustration, parts, full, false),
          exploded: frameFor(illustration, parts, full, true),
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        host?.replaceChildren();
        setMount({ key: requestKey, status: 'error', message: describeError(error) });
      });
    return () => controller.abort();
  }, [svgUrl, requestKey, illustration, viewWidth, viewHeight]);

  const offsets = useMemo(
    () => staggerOffsets(illustration.parts, heroNodeIds),
    [illustration.parts, heroNodeIds],
  );
  const mountedParts = useMemo(
    () => (ready ? illustration.parts.filter((part) => ready.parts.has(part.group_id)) : []),
    [ready, illustration.parts],
  );

  useLayoutEffect(() => {
    if (!ready) {
      return;
    }
    hostRef.current
      ?.querySelector('svg')
      ?.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
    for (const part of mountedParts) {
      const mounted = ready.parts.get(part.group_id);
      if (!mounted) {
        continue;
      }
      const translate = partTransform(
        part,
        clockProgress(shownClock, offsets.get(part.group_id) ?? 0),
      );
      mounted.element.setAttribute(
        'transform',
        mounted.base ? `${translate} ${mounted.base}` : translate,
      );
    }
  }, [ready, mountedParts, offsets, shownClock, frame]);

  useLayoutEffect(() => {
    if (!ready) {
      return;
    }
    for (const part of mountedParts) {
      ready.parts
        .get(part.group_id)
        ?.element.setAttribute(
          'data-emphasis',
          emphasisFor(part.node_id, { heroNodeIds, exploded, activeNodeId }),
        );
    }
  }, [ready, mountedParts, heroNodeIds, exploded, activeNodeId]);

  useImperativeHandle(
    ref,
    () => ({
      partRect(nodeId: string): DOMRect | null {
        if (!ready) {
          return null;
        }
        const rects = illustration.parts
          .filter((part) => part.node_id === nodeId)
          .map((part) => ready.parts.get(part.group_id)?.element.getBoundingClientRect())
          .filter((rect): rect is DOMRect => rect !== undefined);
        if (rects.length === 0) {
          return null;
        }
        const left = Math.min(...rects.map((rect) => rect.left));
        const top = Math.min(...rects.map((rect) => rect.top));
        const right = Math.max(...rects.map((rect) => rect.right));
        const bottom = Math.max(...rects.map((rect) => rect.bottom));
        return new DOMRect(left, top, right - left, bottom - top);
      },
    }),
    [ready, illustration.parts],
  );

  const placements = ready
    ? buildPlacements(
        nodes,
        mountedParts,
        ready.parts,
        offsets,
        shownClock,
        heroNodeIds,
        illustration.view_box,
        frame,
      )
    : [];

  // With a part active only its label shows, so nothing crosses it. Otherwise the heroes, once
  // exploded. A hovered or focused part always names itself.
  const labelled = placements.filter((placement) =>
    activeNodeId !== null
      ? placement.nodeId === activeNodeId || placement.nodeId === hoveredId
      : placement.nodeId === hoveredId || (exploded && placement.hero),
  );

  const emphasisState = { heroNodeIds, exploded, activeNodeId };

  return (
    <figure
      role="group"
      aria-label={title ?? 'Exploded illustration'}
      className={cx(styles.figure, className)}
    >
      <div className={styles.stage} style={{ aspectRatio: `${frame.width} / ${frame.height}` }}>
        <div ref={hostRef} className={styles.host} aria-hidden="true" />

        {!ready && !failure && (
          <div className={styles.skeleton} role="status" aria-live="polite">
            <span className={styles.tag}>Loading illustration</span>
          </div>
        )}

        {failure && (
          <div className={styles.error} role="alert">
            <p className={styles.errorTitle}>The illustration could not be loaded.</p>
            <p className={styles.errorDetail}>{failure.message}</p>
            <button
              type="button"
              className={styles.retry}
              onClick={() => setAttempt((count) => count + 1)}
            >
              Try again
            </button>
          </div>
        )}

        {ready && (
          <>
            {placements.map((placement) => {
              const emphasis = emphasisFor(placement.nodeId, emphasisState);
              return (
                <button
                  key={placement.nodeId}
                  type="button"
                  aria-label={placement.label}
                  aria-pressed={placement.nodeId === activeNodeId}
                  className={cx(
                    styles.hotspot,
                    !placement.hero && styles.hotspotQuiet,
                    emphasis === 'faded' && styles.hotspotFaded,
                    placement.nodeId === activeNodeId && styles.hotspotActive,
                  )}
                  style={{ left: `${placement.current.x}%`, top: `${placement.current.y}%` }}
                  onClick={() => onSelectNode?.(placement.nodeId)}
                  onPointerEnter={() => setHoveredId(placement.nodeId)}
                  onPointerLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(placement.nodeId)}
                  onBlur={() => setHoveredId(null)}
                />
              );
            })}

            {labelled.map((placement) => (
              <span
                key={placement.nodeId}
                aria-hidden="true"
                className={cx(
                  styles.tag,
                  styles.labelBox,
                  placement.nodeId === activeNodeId && styles.labelActive,
                )}
                style={{ left: `${placement.current.x}%`, top: `${placement.current.y}%` }}
              >
                {placement.label}
              </span>
            ))}
          </>
        )}
      </div>

      {caption && <figcaption className={styles.caption}>{caption}</figcaption>}
    </figure>
  );
});
