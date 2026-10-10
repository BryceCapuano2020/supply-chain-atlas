import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { BundleNode, IllustrationPart, Illustration } from '../../contract/types';
import {
  anchorAt,
  emphasisFor,
  labelSide,
  nudgeLabels,
  type LabelSide,
  type Point,
} from './layout';
import { clockProgress, partOffset, partTransform, staggerOffsets, stepClock } from './motion';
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

interface ReadyState {
  key: string;
  status: 'ready';
  parts: ReadonlyMap<string, MountedPart>;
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
/** Visible height of one label, including the space a neighbour needs. */
const LABEL_HEIGHT_PX = 24;
const FALLBACK_STAGE_HEIGHT_PX = 480;
const LABEL_BOUNDS = { min: 4, max: 96 } as const;
/** Distance, in percent of the stage, between a label's inner edge and where its leader starts. */
const LEADER_GUTTER = 1.5;

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'An unknown error occurred.';
}

function centreOf(element: Element): Point | null {
  const graphic = element as Partial<SVGGraphicsElement>;
  if (typeof graphic.getBBox !== 'function') {
    return null;
  }
  const box = graphic.getBBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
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

function useStageHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setHeight(entry.contentRect.height);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

function buildPlacements(
  nodes: readonly BundleNode[],
  mountedParts: readonly IllustrationPart[],
  parts: ReadonlyMap<string, MountedPart>,
  offsets: ReadonlyMap<string, number>,
  clock: number,
  heroNodeIds: readonly string[],
  viewBox: readonly [number, number],
): Placement[] {
  const hero = new Set(heroNodeIds);
  const [width, height] = viewBox;
  const placements: Placement[] = [];
  for (const node of nodes) {
    const nodeParts = mountedParts.filter((part) => part.node_id === node.id);
    const first = nodeParts[0];
    if (!first) {
      continue;
    }
    const centre = parts.get(first.group_id)?.center;
    const home =
      node.hotspot ??
      (centre ? { x: (centre.x / width) * 100, y: (centre.y / height) * 100 } : null);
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
      current: anchorAt(home, offsetsForNode, viewBox),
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
  const viewBox = `0 0 ${viewWidth} ${viewHeight}`;
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stageHeight = useStageHeight(stageRef);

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
        svg.setAttribute('viewBox', viewBox);
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');
        svg.setAttribute('focusable', 'false');
        host.replaceChildren(svg);
        setMount({ key: requestKey, status: 'ready', parts: collectParts(svg) });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        host?.replaceChildren();
        setMount({ key: requestKey, status: 'error', message: describeError(error) });
      });
    return () => controller.abort();
  }, [svgUrl, requestKey, viewBox]);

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
  }, [ready, mountedParts, offsets, shownClock]);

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
      )
    : [];

  const labelled = placements.filter(
    (placement) =>
      placement.nodeId === activeNodeId ||
      placement.nodeId === hoveredId ||
      (exploded && placement.hero),
  );
  const stageHeightPx = stageHeight > 0 ? stageHeight : FALLBACK_STAGE_HEIGHT_PX;
  const labelY = nudgeLabels(
    labelled.map((placement) => ({
      id: placement.nodeId,
      side: placement.side,
      y: placement.current.y,
    })),
    { gap: (LABEL_HEIGHT_PX / stageHeightPx) * 100, ...LABEL_BOUNDS },
  );

  const emphasisState = { heroNodeIds, exploded, activeNodeId };

  return (
    <figure
      role="group"
      aria-label={title ?? 'Exploded illustration'}
      className={cx(styles.figure, className)}
    >
      <div
        ref={stageRef}
        className={styles.stage}
        style={{ aspectRatio: `${viewWidth} / ${viewHeight}` }}
      >
        {ready && (
          <svg
            className={styles.leaders}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            {labelled.map((placement) => {
              const y = labelY.get(placement.nodeId) ?? placement.current.y;
              const startX = placement.side === 'left' ? -LEADER_GUTTER : 100 + LEADER_GUTTER;
              return (
                <line
                  key={placement.nodeId}
                  x1={startX}
                  y1={y}
                  x2={placement.current.x}
                  y2={placement.current.y}
                  vectorEffect="non-scaling-stroke"
                  className={cx(
                    styles.leader,
                    placement.nodeId === activeNodeId && styles.leaderActive,
                  )}
                />
              );
            })}
          </svg>
        )}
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
                  placement.side === 'left' ? styles.labelLeft : styles.labelRight,
                  placement.nodeId === activeNodeId && styles.labelActive,
                )}
                style={{ top: `${labelY.get(placement.nodeId) ?? placement.current.y}%` }}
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
