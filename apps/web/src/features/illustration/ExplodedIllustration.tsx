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

import styles from './ExplodedIllustration.module.css';
import { blendFrames, fitFrameToAspect } from './frame';
import { emphasisFor } from './layout';
import { easeInOutCubic, clockProgress, partTransform, staggerOffsets } from './motion';
import { buildPlacements, labelTransform } from './placements';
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
}

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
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
  function ExplodedIllustration(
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
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const hotspotRefs = useRef(new Map<string, HTMLButtonElement>());
    const labelRefs = useRef(new Map<string, HTMLSpanElement>());
    const reduced = usePrefersReducedMotion();
    const plateAspect = usePlateAspect(stageRef);
    const { state: mount, retry } = useSvgMount(hostRef, svgUrl, illustration);
    const ready = mount?.status === 'ready' ? mount : null;
    const failure = mount?.status === 'error' ? mount : null;

    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [rovingId, setRovingId] = useState<string | null>(null);
    const target = exploded ? 1 : 0;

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

    // Paints one frame of the explode: the crop, every part's transform, and every hotspot and label.
    const paint = useCallback(
      (clock: number) => {
        const host = hostRef.current;
        if (ready === null || host === null) {
          return;
        }
        // The crop eases from the assembled object to the exploded one as the parts travel, so the
        // drawing fills the plate in both states.
        const frame = fitFrameToAspect(
          blendFrames(ready.assembled, ready.exploded, easeInOutCubic(clock)),
          plateAspect,
        );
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
        for (const placement of buildPlacements(
          nodes,
          partsByNode,
          ready.parts,
          offsets,
          clock,
          illustration.view_box,
          frame,
        )) {
          const hotspot = hotspotRefs.current.get(placement.nodeId);
          if (hotspot) {
            hotspot.style.left = `${placement.current.x}%`;
            hotspot.style.top = `${placement.current.y}%`;
          }
          const label = labelRefs.current.get(placement.nodeId);
          if (label) {
            label.style.left = `${placement.current.x}%`;
            label.style.top = `${placement.current.y}%`;
            label.style.transform = labelTransform(placement.current);
          }
        }
      },
      [ready, plateAspect, mountedParts, partsByNode, offsets, nodes, illustration.view_box],
    );

    const repaint = useExplodeClock(target, reduced, paint);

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
      hotspotRefs.current.get(next)?.focus();
    };

    return (
      <figure
        aria-label={title ?? 'Exploded illustration'}
        className={cx(styles['figure'], className)}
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
              {structure.map((item) => {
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

              {labelled.map((item) => (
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
        </div>
      </figure>
    );
  },
);
