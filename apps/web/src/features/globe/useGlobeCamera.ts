import { useCallback, useEffect, useRef, type RefObject } from 'react';

import { MIN_ALTITUDE } from './framing';
import { watchContextLoss } from './loss';
import { clampedPixelRatio } from './projection';

import type { GlobeMethods } from 'react-globe.gl';
import type { PerspectiveCamera } from 'three';

/** The whole globe, turned to Asia, before it starts to turn. Both sides of the Pacific come round. */
const DEFAULT_VIEW = { lat: 12, lng: 100 } as const;
const TRANSITION_MS = 700;
const AUTO_ROTATE_SPEED = 0.35;
const MAX_PIXEL_RATIO = 2;
/** globe.gl uses a 0.5 near plane, which leaves too little depth precision for the flat fills. */
const CAMERA_NEAR = 2;
/** Far enough for the farthest zoom: the sphere and its far side stay inside the depth range. */
const CAMERA_FAR = 4000;

export interface GlobeCameraInput {
  globeRef: RefObject<GlobeMethods | undefined>;
  focusLat: number | null;
  focusLon: number | null;
  focusAltitude: number;
  /** False while the reader has paused the journey or asked for less motion: no turning, no flow. */
  moving: boolean;
  reduced: boolean;
  /** False when the stage is off screen or the tab is hidden: the render loop pauses. */
  active: boolean;
  onContextLost: (() => void) | undefined;
  onContextRestored: (() => void) | undefined;
}

/**
 * The globe's camera, as one hook: the one-time setup (pixel ratio, depth, controls, context loss),
 * the framing on the focus, gentle rotation when nothing is focused, and the render loop's pause.
 * Returns the pointer-down handler that stops the rotation while the reader drags.
 */
export function useGlobeCamera(input: GlobeCameraInput): { onPointerDown: () => void } {
  const { globeRef, focusLat, focusLon, focusAltitude, moving, active } = input;
  const pointerDownRef = useRef(false);
  const mountedRef = useRef(false);
  // Read when the camera moves, so the latest handlers and motion setting are used without re-running.
  const latestRef = useRef(input);
  useEffect(() => {
    latestRef.current = input;
  });

  // One-time setup once the globe exists. Zoom is off: the sphere keeps its size, and the framing alone moves the view.
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) {
      return;
    }
    globe.renderer().setPixelRatio(clampedPixelRatio(MAX_PIXEL_RATIO));
    const camera = globe.camera() as PerspectiveCamera;
    camera.near = CAMERA_NEAR;
    camera.far = CAMERA_FAR;
    camera.updateProjectionMatrix();
    const controls = globe.controls();
    controls.zoomToCursor = false;
    controls.enableZoom = false;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    return watchContextLoss(globe.renderer().domElement, {
      onLost: () => latestRef.current.onContextLost?.(),
      onRestored: () => latestRef.current.onContextRestored?.(),
    });
  }, [globeRef]);

  // Frame the globe on the focus, or on the whole globe. Eased after the first frame, and at once
  // when the reader has asked for less motion.
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) {
      return;
    }
    // Reduced motion only decides how long the move takes: a change to it never moves the camera.
    const duration = mountedRef.current && !latestRef.current.reduced ? TRANSITION_MS : 0;
    if (focusLat === null || focusLon === null) {
      // Nothing to frame: the whole globe, turned to the default view, and it turns on from there.
      globe.pointOfView(
        { ...DEFAULT_VIEW, altitude: MIN_ALTITUDE },
        mountedRef.current ? duration : 0,
      );
    } else {
      globe.pointOfView({ lat: focusLat, lng: focusLon, altitude: focusAltitude }, duration);
    }
    mountedRef.current = true;
  }, [globeRef, focusLat, focusLon, focusAltitude]);

  // Gentle rotation only when nothing is focused. Paused while the pointer is down.
  const syncAutoRotate = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (controls) {
      controls.autoRotate = focusLat === null && moving && !pointerDownRef.current;
    }
  }, [globeRef, focusLat, moving]);

  useEffect(() => {
    syncAutoRotate();
  }, [syncAutoRotate]);

  useEffect(() => {
    const release = () => {
      pointerDownRef.current = false;
      syncAutoRotate();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [syncAutoRotate]);

  // The render loop runs only while the stage is on screen and the tab is visible.
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) {
      return;
    }
    if (active) {
      globe.resumeAnimation();
    } else {
      globe.pauseAnimation();
    }
  }, [globeRef, active]);

  const onPointerDown = useCallback(() => {
    pointerDownRef.current = true;
    syncAutoRotate();
  }, [syncAutoRotate]);

  return { onPointerDown };
}
