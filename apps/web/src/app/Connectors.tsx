import { useEffect, useId, useRef, type RefObject } from 'react';
import type { Tier } from '../contract/types';
import type { BikeHandle } from '../features/bike';
import type { GlobeHandle } from '../features/globe';
import {
  chooseConnectors,
  connectorPath,
  CONNECTOR_MIN_WIDTH_PX,
  MAX_CONNECTORS,
  type ConnectorCandidate,
} from './geometry';
import styles from './Connectors.module.css';

const LINE_CLASS = styles.line ?? '';
const PROBABLE_CLASS = styles.probable ?? '';
const SITE_CLASS = styles.site ?? '';
const RING_CLASS = styles.ring ?? '';
const SITE_RING_CLASS = styles.ringSite ?? '';

/** Stagger between the lines of one step, and the time each takes to draw. */
export const STAGGER_MS = 50;
export const DRAW_MS = 500;

export interface ConnectorTarget {
  id: string;
  lat: number;
  lon: number;
  tier: Tier;
  /** A candidate site (E1): drawn thinner, with a hollow end ring. */
  site?: boolean;
}

interface ConnectorsProps {
  /** The box the connectors are drawn in. Lines never leave it, so they stay above the caption. */
  stageRef: RefObject<HTMLElement | null>;
  bikeRef: RefObject<BikeHandle | null>;
  globeRef: RefObject<GlobeHandle | null>;
  globeBoxRef: RefObject<HTMLElement | null>;
  /** The part on the bike to draw leaders from. Null hides every leader. */
  originNodeId: string | null;
  targets: readonly ConnectorTarget[];
  /** Candidate sites for the part. Above one, the bike end is tagged with the count. */
  siteCount?: number;
}

/**
 * Leader lines from the highlighted part on the bike to the places on the globe. Positions are
 * read on every animation frame, so they follow the globe as it turns and the layout as it moves.
 * They are written straight to the DOM, not through React state. The component is keyed by step,
 * so each step draws its lines in again, one after another.
 */
export function Connectors({
  stageRef,
  bikeRef,
  globeRef,
  globeBoxRef,
  originNodeId,
  targets,
  siteCount = 0,
}: ConnectorsProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const maskPrefix = useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    const slots = Array.from(svg.querySelectorAll<SVGGElement>('g[data-slot]'));
    const origin = svg.querySelector<SVGCircleElement>('circle[data-role="origin"]');
    const tag = tagRef.current;
    let frame = 0;
    let width = 0;
    let height = 0;

    const hideAll = () => {
      for (const slot of slots) {
        slot.style.display = 'none';
      }
      if (origin) {
        origin.style.display = 'none';
      }
      if (tag) {
        tag.style.display = 'none';
      }
    };

    const draw = () => {
      frame = requestAnimationFrame(draw);
      const stage = stageRef.current;
      const bike = bikeRef.current;
      const globe = globeRef.current;
      const box = globeBoxRef.current;
      if (!stage || !bike || !globe || !box || originNodeId === null) {
        hideAll();
        return;
      }
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width < CONNECTOR_MIN_WIDTH_PX) {
        hideAll();
        return;
      }
      if (stageRect.width !== width || stageRect.height !== height) {
        width = stageRect.width;
        height = stageRect.height;
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      }

      const part = bike.partRect(originNodeId);
      if (!part) {
        hideAll();
        return;
      }
      const from = {
        x: part.left + part.width / 2 - stageRect.left,
        y: part.top + part.height / 2 - stageRect.top,
      };
      const boxRect = box.getBoundingClientRect();
      const offsetX = boxRect.left - stageRect.left;
      const offsetY = boxRect.top - stageRect.top;

      const candidates: (ConnectorCandidate & { tier: Tier; site: boolean })[] = [];
      for (const target of targets) {
        const projected = globe.project(target.lat, target.lon);
        if (projected === null) {
          continue;
        }
        candidates.push({
          id: target.id,
          x: offsetX + projected.x,
          y: offsetY + projected.y,
          visible: projected.visible,
          facing: projected.facing,
          tier: target.tier,
          site: target.site === true,
        });
      }
      const chosen = chooseConnectors(candidates, MAX_CONNECTORS);

      if (origin) {
        origin.style.display = chosen.length > 0 ? '' : 'none';
        origin.setAttribute('cx', String(from.x));
        origin.setAttribute('cy', String(from.y));
      }
      if (tag) {
        const show = chosen.length > 0 && siteCount > 1;
        tag.style.display = show ? '' : 'none';
        if (show) {
          tag.textContent = `${siteCount} sites`;
          tag.style.left = `${from.x + 10}px`;
          tag.style.top = `${from.y + 12}px`;
        }
      }
      slots.forEach((slot, index) => {
        const target = chosen[index];
        if (target === undefined) {
          slot.style.display = 'none';
          return;
        }
        slot.style.display = '';
        const d = connectorPath(from, { x: target.x, y: target.y });
        slot.querySelector('[data-role="reveal"]')?.setAttribute('d', d);
        const line = slot.querySelector('[data-role="line"]');
        line?.setAttribute('d', d);
        line?.setAttribute(
          'class',
          [
            LINE_CLASS,
            target.tier === 'probable' ? PROBABLE_CLASS : '',
            target.site ? SITE_CLASS : '',
          ]
            .filter(Boolean)
            .join(' '),
        );
        const ring = slot.querySelector('[data-role="ring"]');
        ring?.setAttribute('cx', String(target.x));
        ring?.setAttribute('cy', String(target.y));
        ring?.setAttribute('class', target.site ? SITE_RING_CLASS : RING_CLASS);
      });
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [stageRef, bikeRef, globeRef, globeBoxRef, originNodeId, targets, siteCount]);

  return (
    <>
      <svg ref={svgRef} className={styles.overlay} aria-hidden="true" focusable="false">
        <circle data-role="origin" className={styles.origin} r={2.5} style={{ display: 'none' }} />
        {Array.from({ length: MAX_CONNECTORS }, (_, index) => (
          <g
            key={index}
            data-slot={index}
            style={{ display: 'none', animationDelay: `${index * STAGGER_MS}ms` }}
          >
            <mask
              id={`${maskPrefix}-reveal-${index}`}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="100%"
              height="100%"
            >
              <path
                data-role="reveal"
                className={styles.reveal}
                pathLength={1}
                fill="none"
                stroke="#fff"
                strokeWidth={6}
              />
            </mask>
            <path
              data-role="line"
              className={styles.line}
              fill="none"
              mask={`url(#${maskPrefix}-reveal-${index})`}
            />
            <circle data-role="ring" className={styles.ring} r={3} />
          </g>
        ))}
      </svg>
      <span ref={tagRef} className={styles.sitesTag} style={{ display: 'none' }}>
        {siteCount} sites
      </span>
    </>
  );
}
