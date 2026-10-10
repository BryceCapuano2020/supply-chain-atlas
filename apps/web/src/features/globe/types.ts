export interface GlobeHandle {
  /** Screen position in px relative to the globe container, or null if the globe is not mounted. */
  project(lat: number, lon: number): { x: number; y: number; visible: boolean } | null;
}
