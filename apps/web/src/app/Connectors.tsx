import { useId, useRef } from 'react';

import styles from './Connectors.module.css';
import { MAX_CONNECTORS } from './geometry';
import { useConnectorLayer, type ConnectorSources } from './useConnectorLayer';

/** Stagger between the lines of one step, in ms. Each line starts this much after the one before. */
const STAGGER_MS = 50;

/**
 * How a leader is drawn: a solid orange line for a cited place, a dashed ink line for a probable
 * one, and a dotted orange line to a hollow ring for a candidate site (E1). Never solid for a site.
 */
export type ConnectorKind = 'cited' | 'probable' | 'site';

export interface ConnectorTarget {
  id: string;
  lat: number;
  lon: number;
  kind: ConnectorKind;
}

interface ConnectorsProps {
  /** The elements the leaders are drawn between. */
  sources: ConnectorSources;
  /** The part on the illustration to draw leaders from. Null hides every leader. */
  originNodeId: string | null;
  targets: readonly ConnectorTarget[];
  /** Candidate sites for the part. Above one, the illustration end is tagged with the count. */
  siteCount?: number;
  /** False when the stage is off screen or the tab is hidden: no frames are scheduled. */
  active?: boolean;
  /** The recording's leaders are 2 px, so they read at a phone's width. */
  record?: boolean;
}

/**
 * The leader overlay of the stage. The lines are drawn by useConnectorLayer, straight into the
 * SVG, so this component renders the fixed markup only. It is keyed by step, so each step draws its
 * lines in again, one after another.
 */
export function Connectors({
  sources,
  originNodeId,
  targets,
  siteCount = 0,
  active = true,
  record = false,
}: ConnectorsProps) {
  const svg = useRef<SVGSVGElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const maskPrefix = useId().replace(/[^a-zA-Z0-9]/g, '');

  useConnectorLayer({ svg, tag, sources, originNodeId, targets, siteCount, active, record });

  return (
    <>
      <svg
        ref={svg}
        className={record ? `${styles['overlay']} ${styles['record']}` : styles['overlay']}
        aria-hidden="true"
        focusable="false"
      >
        <circle
          data-role="origin"
          className={styles['origin']}
          r={3.5}
          style={{ display: 'none' }}
        />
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
                className={styles['reveal']}
                pathLength={1}
                fill="none"
                stroke="#fff"
                strokeWidth={6}
              />
            </mask>
            <path
              data-role="line"
              className={styles['line']}
              fill="none"
              mask={`url(#${maskPrefix}-reveal-${index})`}
            />
            <circle data-role="ring" className={styles['ring']} r={4.5} />
          </g>
        ))}
      </svg>
      <span ref={tag} className={styles['sitesTag']} style={{ display: 'none' }}>
        {siteCount} sites
      </span>
    </>
  );
}
