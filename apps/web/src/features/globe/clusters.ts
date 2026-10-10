import { greatCircleAngle, sphereCentroid, type GeoPosition } from '../../data';

/**
 * Two places are one cluster when they lie within this angle of the cluster's centre. Any cluster
 * this wide still fits one view (framing.ts), so a wider spread is shown as a tour of clusters.
 */
export const CLUSTER_THRESHOLD_DEG = 45;

interface Cluster<T> {
  members: T[];
  centre: GeoPosition;
}

/**
 * Greedy angular clustering. Each place joins the nearest cluster whose centre lies within the
 * threshold, or starts a new one. A cluster's centre is the centroid of its members. The result
 * is largest first; ties keep the order the places were given in. Pure and deterministic.
 */
export function clusterPlaces<T extends GeoPosition>(
  items: readonly T[],
  thresholdDeg: number = CLUSTER_THRESHOLD_DEG,
): T[][] {
  const clusters: Cluster<T>[] = [];
  for (const item of items) {
    let nearest: Cluster<T> | null = null;
    let nearestAngle = Number.POSITIVE_INFINITY;
    for (const cluster of clusters) {
      const angle = greatCircleAngle(cluster.centre, item);
      if (angle <= thresholdDeg && angle < nearestAngle) {
        nearest = cluster;
        nearestAngle = angle;
      }
    }
    if (nearest === null) {
      clusters.push({ members: [item], centre: { lat: item.lat, lon: item.lon } });
      continue;
    }
    nearest.members.push(item);
    nearest.centre = sphereCentroid(nearest.members) ?? nearest.centre;
  }
  return clusters.map((cluster) => cluster.members).sort((a, b) => b.length - a.length);
}
