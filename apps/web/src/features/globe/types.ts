export interface GlobeProjection {
  /** Screen position in px relative to the globe container. */
  x: number;
  y: number;
  /** True on the near side of the globe and inside the plate. */
  visible: boolean;
  /** Cosine of the angle between the point and the view centre: 1 at the centre, 0 at the limb, below 0 on the far side. */
  facing: number;
}

export interface GlobeHandle {
  /** Null when the globe is not mounted. */
  project(lat: number, lon: number): GlobeProjection | null;
}
