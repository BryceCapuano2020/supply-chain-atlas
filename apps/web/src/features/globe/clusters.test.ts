import { describe, expect, it } from 'vitest';

import { clusterPlaces, CLUSTER_THRESHOLD_DEG } from './clusters';

interface Place {
  id: string;
  lat: number;
  lon: number;
}

const TOKYO: Place = { id: 'tokyo', lat: 35.7, lon: 139.7 };
const OSAKA: Place = { id: 'osaka', lat: 34.7, lon: 135.5 };
const SHANGHAI: Place = { id: 'shanghai', lat: 31.2, lon: 121.5 };
const NEW_YORK: Place = { id: 'new-york', lat: 40.7, lon: -74 };
const CHICAGO: Place = { id: 'chicago', lat: 41.9, lon: -87.6 };

function ids(clusters: readonly Place[][]): string[][] {
  return clusters.map((cluster) => cluster.map((place) => place.id).sort());
}

describe('clusterPlaces', () => {
  it('returns no clusters for no places', () => {
    expect(clusterPlaces([])).toEqual([]);
  });

  it('keeps a single place as one cluster', () => {
    expect(ids(clusterPlaces([TOKYO]))).toEqual([['tokyo']]);
  });

  it('puts places within the threshold of each other in one cluster', () => {
    expect(ids(clusterPlaces([TOKYO, OSAKA, SHANGHAI]))).toEqual([['osaka', 'shanghai', 'tokyo']]);
  });

  it('separates places that are farther apart than the threshold', () => {
    expect(CLUSTER_THRESHOLD_DEG).toBe(45);
    expect(ids(clusterPlaces([TOKYO, NEW_YORK]))).toEqual([['tokyo'], ['new-york']]);
  });

  it('lists the largest cluster first, keeping the given order for ties', () => {
    const clusters = clusterPlaces([NEW_YORK, TOKYO, CHICAGO]);
    expect(clusters).toHaveLength(2);
    expect(clusters[0]?.map((place) => place.id)).toEqual(['new-york', 'chicago']);
    expect(clusters[1]?.map((place) => place.id)).toEqual(['tokyo']);
  });

  it('is deterministic for the same input', () => {
    const places = [TOKYO, NEW_YORK, OSAKA, CHICAGO, SHANGHAI];
    expect(ids(clusterPlaces(places))).toEqual(ids(clusterPlaces(places)));
  });

  it('never loses or repeats a place', () => {
    const places = [TOKYO, NEW_YORK, OSAKA, CHICAGO, SHANGHAI];
    const all = clusterPlaces(places)
      .flat()
      .map((place) => place.id)
      .sort();
    expect(all).toEqual(places.map((place) => place.id).sort());
  });
});

describe('clusterPlaces boundaries', () => {
  it('splits antipodal places into two clusters', () => {
    expect(
      clusterPlaces([
        { lat: 0, lon: 0 },
        { lat: 0, lon: 180 },
      ]),
    ).toHaveLength(2);
  });

  it('joins places just inside the threshold and separates them just beyond it', () => {
    expect(
      clusterPlaces([
        { lat: 0, lon: 0 },
        { lat: 0, lon: CLUSTER_THRESHOLD_DEG - 0.5 },
      ]),
    ).toHaveLength(1);
    expect(
      clusterPlaces([
        { lat: 0, lon: 0 },
        { lat: 0, lon: CLUSTER_THRESHOLD_DEG + 0.5 },
      ]),
    ).toHaveLength(2);
  });
});
