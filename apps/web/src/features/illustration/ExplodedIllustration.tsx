import {
  forwardRef,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';

import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

import { cameraFrame, CAMERA_MS, tweenAt, type Box, type CameraTween } from './camera';
import styles from './ExplodedIllustration.module.css';
import { blendFrames, fitFrameToAspect, type Frame } from './frame';
import { emphasisFor, nudgeLabels } from './layout';
import {
  clockProgress,
  easeInOutCubic,
  explodeTravel,
  partTransform,
  staggerOffsets,
} from './motion';
import { buildPlacements } from './placements';
import { nextRovingId } from './roving';
import { useExplodeClock } from './useExplodeClock';
import { useSvgMount } from './useSvgMount';

import type { BundleNode, Illustration, IllustrationPart } from '../../contract/types';

/** What the stage needs to know about the illustration's parts on screen. */
export interface IllustrationHandle {
  /** Union bounding rectangle, in client pixels, of every part group of a node. */
  partRect(nodeId: string): DOMRect | null;
  /** The rectangle of each part group of a node, in illustration order, in client pixels. */
  partRects(nodeId: string): DOMRect[];
}

export interface ExplodedIllustrationProps {
  svgUrl: string;
  illustration: Illustration;
  nodes: readonly BundleNode[];
  heroNodeIds: readonly string[];
  exploded: boolean;
  activeNodeId: string | null;
  onSelectNode?: (id: string) => void;
  /** Reports the part under the pointer or the keyboard focus, or null when none. */
  onHoverNode?: (id: string | null) => void;
  className?: string;
  /** Accessible name of the figure, normally the product title. */
  title?: string;
  /**
   * The explode progress, 0 (assembled) to 1 (exploded), set directly. With it the drawing does not animate:
   * the recording sets it from its own clock, so each frame is the same whenever it is drawn.
   */
  progress?: number | undefined;
  /** Still: no motion at all, the drawing is in its final state at once (the recording's frozen frames). */
  still?: boolean | undefined;
  /** Called once the drawing is in the page, so a capture can wait for it. */
  onReady?: (() => void) | undefined;
  /** Called once the selected-part locator is mounted, so captures can wait for both figures. */
  onLocatorReady?: (() => void) | undefined;
  /** Isolate a selected component and show its position on a small whole-object locator. */
  detail?: boolean;
}

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** Gap between two labels that share a side of the plate, in px. */
const LABEL_GAP_PX = 20;
/** Space between a label and the edge of the plate, in px. */
const LABEL_EDGE_PX = 4;
/** How far a label sits above its hotspot, in px. */
const LABEL_LIFT_PX = 12;

/** The horizontal shift of a label, from where its hotspot sits across the plate. */
function labelShift(xPercent: number): string {
  return xPercent < 16 ? '0' : xPercent > 84 ? '-100%' : '-50%';
}

/**
 * The boxes of a node's part groups in illustration units, with the explode travel added when the
 * object is exploded. Read from the mounted SVG, so they are the drawn positions.
 */
function boxesByNode(
  parts: readonly IllustrationPart[],
  mounted: ReadonlyMap<string, { element: Element }>,
  exploded: boolean,
): Map<string, Box[]> {
  const byNode = new Map<string, Box[]>();
  for (const part of parts) {
    const graphic = mounted.get(part.group_id)?.element as Partial<SVGGraphicsElement> | undefined;
    if (!graphic || typeof graphic.getBBox !== 'function') {
      continue;
    }
    const box = graphic.getBBox();
    const travel = exploded ? explodeTravel(part) : { dx: 0, dy: 0 };
    const boxes = byNode.get(part.node_id) ?? [];
    boxes.push({
      left: box.x + travel.dx,
      top: box.y + travel.dy,
      right: box.x + box.width + travel.dx,
      bottom: box.y + box.height + travel.dy,
    });
    byNode.set(part.node_id, boxes);
  }
  return byNode;
}

/** The part of the plate's shape that the crop follows: its aspect ratio, or null before it is measured. */
function usePlateAspect(ref: RefObject<HTMLElement | null>): number | null {
  const [aspect, setAspect] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') {
      return;
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setAspect(width > 0 && height > 0 ? width / height : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);
  return aspect;
}

/**
 * Exploded product illustration. The SVG is fetched, sanitised and mounted by hand so that the
 * component stays product-agnostic: each part group moves by its `explode` offset. The explode is
 * painted straight into the DOM frame by frame (useExplodeClock); React renders only the hotspots
 * and labels, and their positions are written with the parts.
 */
export const ExplodedIllustration = forwardRef<IllustrationHandle, ExplodedIllustrationProps>(
  function IllustrationView(
    {
      svgUrl,
      illustration,
      nodes,
      heroNodeIds,
      exploded,
      activeNodeId,
      onSelectNode,
      onHoverNode,
      className,
      title,
      progress,
      still,
      onReady,
      onLocatorReady,
      detail = true,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const hotspotRefs = useRef(new Map<string, HTMLButtonElement>());
    const labelRefs = useRef(new Map<string, HTMLSpanElement>());
    const reducedPreference = usePrefersReducedMotion();
    const reduced = reducedPreference || still === true || progress !== undefined;
    const plateAspect = usePlateAspect(stageRef);
    const { state: mount, retry } = useSvgMount(hostRef, svgUrl, illustration);
    const ready = mount?.status === 'ready' ? mount : null;
    const failure = mount?.status === 'error' ? mount : null;
    const readyCallback = useRef(onReady);
    useEffect(() => {
      readyCallback.current = onReady;
    });
    useEffect(() => {
      if (ready !== null) {
        readyCallback.current?.();
      }
    }, [ready]);

    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [rovingId, setRovingId] = useState<string | null>(null);
    const target = progress ?? (exploded ? 1 : 0);

    const offsets = useMemo(
      () => staggerOffsets(illustration.parts, heroNodeIds),
      [illustration.parts, heroNodeIds],
    );
    const mountedParts = useMemo(
      () => (ready ? illustration.parts.filter((part) => ready.parts.has(part.group_id)) : []),
      [ready, illustration.parts],
    );
    // The parts of each node, grouped once per mount, so no pass filters the whole list again.
    const partsByNode = useMemo(() => {
      const grouped = new Map<string, IllustrationPart[]>();
      for (const part of mountedParts) {
        grouped.set(part.node_id, [...(grouped.get(part.node_id) ?? []), part]);
      }
      return grouped;
    }, [mountedParts]);

    // The camera's move, from where it is to its target. Null until the first target is set.
    const camera = useRef<CameraTween | null>(null);
    const labelledRef = useRef<Set<string>>(new Set());

    /**
     * The labels that are shown are set in columns, one per side of the plate, so no two overlap. Each
     * sits above its hotspot, and a label that would collide with the one above it is pushed down the
     * column (nudgeLabels). The labels are written in px from the plate's top.
     */
    const placeLabels = useCallback((placements: ReturnType<typeof buildPlacements>) => {
      const height = stageRef.current?.clientHeight ?? 0;
      const slots: { id: string; side: 'left' | 'right'; y: number }[] = [];
      for (const placement of placements) {
        if (!labelledRef.current.has(placement.nodeId)) {
          continue;
        }
        const label = labelRefs.current.get(placement.nodeId);
        const boxHeight = label?.offsetHeight ?? 18;
        const y = (placement.current.y / 100) * height - LABEL_LIFT_PX - boxHeight;
        slots.push({ id: placement.nodeId, side: placement.current.x < 50 ? 'left' : 'right', y });
      }
      const tops = nudgeLabels(slots, {
        gap: LABEL_GAP_PX,
        min: LABEL_EDGE_PX,
        max: Math.max(LABEL_EDGE_PX, height - LABEL_EDGE_PX - 18),
      });
      for (const placement of placements) {
        const label = labelRefs.current.get(placement.nodeId);
        if (!label || !labelledRef.current.has(placement.nodeId)) {
          continue;
        }
        label.style.left = `${placement.current.x}%`;
        label.style.top = `${tops.get(placement.nodeId) ?? 0}px`;
        label.style.transform = `translate(${labelShift(placement.current.x)}, 0)`;
      }
    }, []);

    // Paints one frame: the crop, every part's transform, every hotspot, and the labels, kept apart.
    const paint = useCallback(
      (clock: number) => {
        const host = hostRef.current;
        if (ready === null || host === null) {
          return;
        }
        // The crop follows the camera: the whole object's frame, or a close frame on the active part.
        // Before the first target is set, the crop follows the explode clock.
        const crop: Frame =
          camera.current === null
            ? blendFrames(ready.assembled, ready.exploded, easeInOutCubic(clock))
            : tweenAt(camera.current, performance.now(), easeInOutCubic);
        const frame = fitFrameToAspect(crop, plateAspect);
        host
          .querySelector('svg')
          ?.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
        for (const part of mountedParts) {
          const mounted = ready.parts.get(part.group_id);
          if (!mounted) {
            continue;
          }
          const translate = partTransform(
            part,
            clockProgress(clock, offsets.get(part.group_id) ?? 0),
          );
          mounted.element.setAttribute(
            'transform',
            mounted.base ? `${translate} ${mounted.base}` : translate,
          );
        }
        const placements = buildPlacements(
          nodes,
          partsByNode,
          ready.parts,
          offsets,
          clock,
          illustration.view_box,
          frame,
        );
        for (const placement of placements) {
          const hotspot = hotspotRefs.current.get(placement.nodeId);
          if (hotspot) {
            hotspot.style.left = `${placement.current.x}%`;
            hotspot.style.top = `${placement.current.y}%`;
          }
        }
        placeLabels(placements);
      },
      [
        ready,
        plateAspect,
        mountedParts,
        partsByNode,
        offsets,
        nodes,
        illustration.view_box,
        placeLabels,
      ],
    );

    const repaint = useExplodeClock(target, reduced, paint);
    const cameraLoop = useRef(0);

    // The camera's target: the whole object at this explode state, or a close frame on the active part.
    // A change of target starts a move from wherever the camera is now, so a move never jumps.
    useLayoutEffect(() => {
      if (ready === null) {
        return;
      }
      const full = exploded ? ready.exploded : ready.assembled;
      const all = boxesByNode(illustration.parts, ready.parts, exploded);
      const focus = activeNodeId === null || !detail ? [] : (all.get(activeNodeId) ?? []);
      const target = cameraFrame({
        full,
        focus,
        aspect: plateAspect ?? full.width / full.height,
      });
      const now = performance.now();
      const current = camera.current;
      const from = current === null ? target : tweenAt(current, now, easeInOutCubic);
      const same =
        current !== null &&
        current.to.x === target.x &&
        current.to.y === target.y &&
        current.to.width === target.width &&
        current.to.height === target.height;
      if (same) {
        return;
      }
      const duration = still || reduced || current === null ? 0 : CAMERA_MS;
      const tween: CameraTween = { from, to: target, start: now, duration };
      camera.current = tween;
      window.cancelAnimationFrame(cameraLoop.current);
      repaint();
      if (duration > 0) {
        const tick = () => {
          repaint();
          if (performance.now() < tween.start + tween.duration) {
            cameraLoop.current = window.requestAnimationFrame(tick);
          }
        };
        cameraLoop.current = window.requestAnimationFrame(tick);
      }
    }, [
      ready,
      exploded,
      activeNodeId,
      plateAspect,
      reduced,
      illustration.parts,
      repaint,
      detail,
      still,
    ]);

    useLayoutEffect(
      () => () => {
        window.cancelAnimationFrame(cameraLoop.current);
      },
      [],
    );

    // React may have mounted hotspots and labels since the last frame: position them now.
    useLayoutEffect(() => {
      repaint();
    });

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

    useImperativeHandle(ref, () => {
      const rectsOf = (nodeId: string): DOMRect[] => {
        if (!ready) {
          return [];
        }
        return illustration.parts
          .filter((part) => part.node_id === nodeId)
          .map((part) => ready.parts.get(part.group_id)?.element.getBoundingClientRect())
          .filter((rect): rect is DOMRect => rect !== undefined);
      };
      return {
        partRects: rectsOf,
        partRect(nodeId: string): DOMRect | null {
          const rects = rectsOf(nodeId);
          if (rects.length === 0) {
            return null;
          }
          const left = Math.min(...rects.map((rect) => rect.left));
          const top = Math.min(...rects.map((rect) => rect.top));
          const right = Math.max(...rects.map((rect) => rect.right));
          const bottom = Math.max(...rects.map((rect) => rect.bottom));
          return new DOMRect(left, top, right - left, bottom - top);
        },
      };
    }, [ready, illustration.parts]);

    // The hotspots that exist: a node with a mounted part and a place to put its hotspot.
    const hero = useMemo(() => new Set(heroNodeIds), [heroNodeIds]);
    const structure = useMemo(() => {
      if (!ready) {
        return [];
      }
      return nodes.flatMap((node) => {
        const first = partsByNode.get(node.id)?.[0];
        if (!first) {
          return [];
        }
        const hasHome =
          node.hotspot !== undefined || ready.parts.get(first.group_id)?.center != null;
        return hasHome ? [{ nodeId: node.id, label: node.label, hero: hero.has(node.id) }] : [];
      });
    }, [ready, partsByNode, nodes, hero]);

    // With a part active only its label shows, so nothing crosses it. Otherwise the heroes, once
    // exploded. A hovered or focused part always names itself.
    const labelled = structure.filter((item) =>
      activeNodeId !== null
        ? item.nodeId === activeNodeId || item.nodeId === hoveredId
        : item.nodeId === hoveredId || (exploded && item.hero),
    );
    const labelledKey = labelled.map((item) => item.nodeId).join('|');
    useLayoutEffect(() => {
      labelledRef.current = new Set(labelledKey === '' ? [] : labelledKey.split('|'));
      repaint();
    }, [labelledKey, repaint]);

    const emphasisState = { heroNodeIds, exploded, activeNodeId };
    const rovingOrder = structure.map((item) => item.nodeId);
    const rovingTarget =
      rovingId !== null && rovingOrder.includes(rovingId)
        ? rovingId
        : activeNodeId !== null && rovingOrder.includes(activeNodeId)
          ? activeNodeId
          : (rovingOrder[0] ?? null);

    const hover = (nodeId: string | null) => {
      setHoveredId(nodeId);
      onHoverNode?.(nodeId);
    };

    // One tab stop for the whole group: arrows move between parts, Tab leaves the group.
    const onHotspotKey = (event: KeyboardEvent<HTMLButtonElement>, nodeId: string) => {
      const next = nextRovingId(rovingOrder, nodeId, event.key);
      if (next === null) {
        return;
      }
      event.preventDefault();
      setRovingId(next);
      if (detail && activeNodeId !== null) {
        onSelectNode?.(next);
        window.requestAnimationFrame(() => hotspotRefs.current.get(next)?.focus());
        return;
      }
      hotspotRefs.current.get(next)?.focus();
    };

    return (
      <figure
        aria-label={title ?? 'Exploded illustration'}
        className={cx(styles['figure'], className)}
        data-detail={detail && activeNodeId !== null ? '' : undefined}
        data-still={still ? '' : undefined}
      >
        <div ref={stageRef} className={styles['stage']} data-roving-group="">
          <div ref={hostRef} className={styles['host']} aria-hidden="true" />

          {!ready && !failure && (
            <div className={styles['skeleton']} role="status" aria-live="polite">
              <span className={styles['tag']}>Loading illustration</span>
            </div>
          )}

          {failure && (
            <div className={styles['error']} role="alert">
              <p className={styles['errorTitle']}>The illustration could not be loaded.</p>
              <p className={styles['errorDetail']}>{failure.message}</p>
              <button type="button" className={styles['retry']} onClick={retry}>
                Try again
              </button>
            </div>
          )}

          {ready && (
            <>
              {structure
                .filter(
                  (item) =>
                    onSelectNode !== undefined &&
                    (!detail || activeNodeId === null || item.nodeId === activeNodeId),
                )
                .map((item) => {
                  const emphasis = emphasisFor(item.nodeId, emphasisState);
                  return (
                    <button
                      key={item.nodeId}
                      ref={(element) => {
                        if (element) {
                          hotspotRefs.current.set(item.nodeId, element);
                        } else {
                          hotspotRefs.current.delete(item.nodeId);
                        }
                      }}
                      type="button"
                      tabIndex={item.nodeId === rovingTarget ? 0 : -1}
                      aria-label={item.label}
                      aria-pressed={item.nodeId === activeNodeId}
                      onKeyDown={(event) => {
                        onHotspotKey(event, item.nodeId);
                      }}
                      className={cx(
                        styles['hotspot'],
                        !item.hero && styles['hotspotQuiet'],
                        emphasis === 'faded' && styles['hotspotFaded'],
                        item.nodeId === activeNodeId && styles['hotspotActive'],
                      )}
                      onClick={() => onSelectNode?.(item.nodeId)}
                      onPointerEnter={() => {
                        hover(item.nodeId);
                      }}
                      onPointerLeave={() => {
                        hover(null);
                      }}
                      onFocus={() => {
                        setRovingId(item.nodeId);
                        hover(item.nodeId);
                      }}
                      onBlur={() => {
                        hover(null);
                      }}
                    />
                  );
                })}

              {(detail ? labelled : []).map((item) => (
                <span
                  key={item.nodeId}
                  ref={(element) => {
                    if (element) {
                      labelRefs.current.set(item.nodeId, element);
                    } else {
                      labelRefs.current.delete(item.nodeId);
                    }
                  }}
                  aria-hidden="true"
                  className={cx(
                    styles['tag'],
                    styles['labelBox'],
                    item.nodeId === activeNodeId && styles['labelActive'],
                  )}
                >
                  {item.label}
                </span>
              ))}
            </>
          )}
          {detail && activeNodeId !== null && ready !== null && (
            <div className={styles['locator']} data-record-locator aria-hidden="true">
              <ExplodedIllustration
                svgUrl={svgUrl}
                illustration={illustration}
                nodes={nodes}
                heroNodeIds={heroNodeIds}
                exploded={false}
                activeNodeId={activeNodeId}
                detail={false}
                still
                onReady={onLocatorReady}
              />
              <span>On {title ?? 'the object'}</span>
            </div>
          )}
        </div>
      </figure>
    );
  },
);
