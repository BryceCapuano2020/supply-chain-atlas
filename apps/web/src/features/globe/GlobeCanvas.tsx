import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent,
} from 'react';

import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

import { atlas, loadDetailAtlas } from './atlas';
import { MIN_ZOOM } from './framing';
import styles from './GlobeCanvas.module.css';
import { LabelDom } from './overlay';
import { readPalette } from './palette';
import { sphereRadiusPx } from './projection';
import { GlobeRenderer, type GlobeTween, type RendererInput } from './renderer';
import { useStageSize } from './useStageSize';

import type { GlobeArc, GlobeExit, GlobeFocus, GlobePoint } from './data';
import type { GlobeHandle } from './types';

/** The most device pixels per CSS px the globe draws at. Above this a retina screen gains little. */
const MAX_PIXEL_RATIO = 2;
/** Covers the 44px site-list target, its padding/border and the 8px edge inset. */
const SITE_CONTROL_CLEARANCE_PX = 64;

/** The device pixel ratio the globe draws at now, capped. */
function currentRatio(): number {
  return Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
}

export interface GlobeCanvasProps {
  points: GlobePoint[];
  arcs: GlobeArc[];
  focus: GlobeFocus | null;
  overview: boolean;
  labelAll: boolean;
  motion: boolean;
  active: boolean;
  exit: GlobeExit | null;
  onSelectPoint: ((id: string) => void) | undefined;
  onUnlabelled: ((count: number) => void) | undefined;
  onReady: () => void;
  /** The recording's sizes: larger labels, drawn by the same renderer. */
  record?: boolean | undefined;
  /** The recording's camera, a pure function of its progress (see renderer.ts). */
  tween?: GlobeTween | null | undefined;
  className: string | undefined;
}

/** A pointer position relative to the plate, in CSS px. */
function localPoint(
  element: HTMLElement,
  event: PointerEvent<HTMLElement>,
): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

/**
 * The globe on a 2D canvas, with its labels in the DOM above it. Loaded lazily from GlobeView, so the
 * country data sits in its own chunk. The renderer draws; this component connects the plate's size,
 * the props and the pointer to it.
 */
const GlobeCanvas = forwardRef<GlobeHandle, GlobeCanvasProps>(function GlobeCanvas(
  {
    points,
    arcs,
    focus,
    overview,
    labelAll,
    motion,
    active,
    exit,
    onSelectPoint,
    onUnlabelled,
    onReady,
    record = false,
    tween = null,
    className,
  },
  ref,
) {
  const plateRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const insetRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const leaderRef = useRef<SVGSVGElement>(null);
  const exitRef = useRef<HTMLSpanElement>(null);
  const rendererRef = useRef<GlobeRenderer | null>(null);
  // The renderer is built once. It reaches the latest callbacks through this ref.
  const callbacks = useRef({ onUnlabelled, onReady });
  const reduced = usePrefersReducedMotion();
  const [viewChanged, setViewChanged] = useState(false);
  const { size } = useStageSize(plateRef);

  useEffect(() => {
    callbacks.current = { onUnlabelled, onReady };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const inset = insetRef.current;
    const labelHost = labelRef.current;
    const leaderHost = leaderRef.current;
    const exitTag = exitRef.current;
    if (!canvas || !inset || !labelHost || !leaderHost || !exitTag) {
      return;
    }
    const context = canvas.getContext('2d');
    const insetContext = inset.getContext('2d');
    if (!context || !insetContext) {
      return;
    }
    const renderer = new GlobeRenderer({
      canvas,
      context,
      inset: { canvas: inset, context: insetContext },
      labels: new LabelDom(labelHost, leaderHost, exitTag, {
        label: styles['label'] ?? '',
        labelActive: styles['labelActive'] ?? '',
        name: styles['name'] ?? '',
        detail: styles['detail'] ?? '',
        leader: styles['leader'] ?? '',
        exit: styles['exitTag'] ?? '',
      }),
      palette: readPalette(),
      atlas,
      loadDetail: loadDetailAtlas,
      pixelRatio: currentRatio(),
      clock: () => performance.now(),
      requestFrame: (callback) => window.requestAnimationFrame(callback),
      cancelFrame: (handle) => {
        window.cancelAnimationFrame(handle);
      },
      delay: (ms, callback) => {
        window.setTimeout(callback, ms);
      },
      onUnlabelled: (count) => {
        callbacks.current.onUnlabelled?.(count);
      },
      onViewChanged: setViewChanged,
    });
    rendererRef.current = renderer;
    callbacks.current.onReady();
    return () => {
      renderer.dispose();
      rendererRef.current = null;
      // The label elements belong to this renderer. A StrictMode remount builds new ones, so the old go.
      labelHost.replaceChildren();
      leaderHost.replaceChildren();
    };
  }, []);

  useEffect(() => {
    if (size !== null) {
      rendererRef.current?.setSize(size);
    }
  }, [size]);

  // The device pixel ratio changes when the window moves to another display, or the zoom changes. The
  // query is for the ratio in force now, so its change event fires once when the ratio leaves it.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return undefined;
    }
    let query: MediaQueryList | null = null;
    const onChange = () => {
      rendererRef.current?.setPixelRatio(currentRatio());
      listen();
    };
    const listen = () => {
      query?.removeEventListener('change', onChange);
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      query.addEventListener('change', onChange);
    };
    listen();
    return () => {
      query?.removeEventListener('change', onChange);
    };
  }, []);

  useEffect(() => {
    const input: RendererInput = {
      points,
      arcs,
      focus,
      overview,
      labelAll,
      motion,
      labelBottomInset: record ? 0 : SITE_CONTROL_CLEARANCE_PX,
      reduced,
      active,
      exit,
      tween,
      record,
    };
    rendererRef.current?.setInput(input);
  }, [points, arcs, focus, overview, labelAll, motion, reduced, active, exit, tween, record]);

  useImperativeHandle(
    ref,
    () => ({
      project: (lat: number, lon: number) => rendererRef.current?.project(lat, lon) ?? null,
    }),
    [],
  );

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest('button') !== null) {
      return;
    }
    const plate = plateRef.current;
    if (!plate) {
      return;
    }
    plate.setPointerCapture(event.pointerId);
    const { x, y } = localPoint(plate, event);
    rendererRef.current?.pointerDown(x, y);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const plate = plateRef.current;
    if (!plate) {
      return;
    }
    const { x, y } = localPoint(plate, event);
    rendererRef.current?.pointerMove(x, y);
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const plate = plateRef.current;
    if (!plate) {
      return;
    }
    const { x, y } = localPoint(plate, event);
    const id = rendererRef.current?.pointerUp(x, y) ?? null;
    if (id !== null) {
      onSelectPoint?.(id);
    }
  };

  const stageClass = [styles['stage'], record ? styles['record'] : null, className]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      ref={plateRef}
      className={stageClass}
      data-sphere-diameter={
        size === null ? undefined : Math.round(2 * sphereRadiusPx(size, MIN_ZOOM))
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        rendererRef.current?.pointerCancel();
      }}
    >
      <canvas ref={canvasRef} className={styles['canvas']} aria-hidden="true" />
      <canvas
        ref={insetRef}
        className={styles['inset']}
        aria-hidden="true"
        style={{ display: 'none' }}
      />
      <div ref={labelRef} className={styles['labels']} aria-hidden="true" />
      <svg ref={leaderRef} className={styles['leaders']} aria-hidden="true" focusable="false" />
      <span
        ref={exitRef}
        className={styles['exitTag']}
        aria-hidden="true"
        style={{ display: 'none' }}
      />
      {!record && viewChanged && (
        <button
          type="button"
          className={styles['reset']}
          onClick={() => {
            rendererRef.current?.resetView();
          }}
        >
          Reset view
        </button>
      )}
    </div>
  );
});

export default GlobeCanvas;
