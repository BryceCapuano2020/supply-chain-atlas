import { describe, expect, it } from 'vitest';

import {
  clusterCaption,
  countryOf,
  groupLabels,
  kmRange,
  MERGE_PX,
  mergeCoLocated,
  type PointLabel,
} from './labels';

function item(id: string, x: number, y: number, overrides: Partial<PointLabel> = {}): PointLabel {
  return {
    id,
    x,
    y,
    name: id,
    km: 11000,
    detail: '11,000 km',
    active: true,
    priority: 0,
    ...overrides,
  };
}

describe('mergeCoLocated', () => {
  it('keeps places that are apart in their own groups', () => {
    const groups = mergeCoLocated([item('a', 0, 0), item('b', 100, 0)]);
    expect(groups.map((group) => group.map((member) => member.id))).toEqual([['a'], ['b']]);
  });

  it('merges places closer than the threshold', () => {
    const groups = mergeCoLocated([item('a', 0, 0), item('b', 6, 0)]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.map((member) => member.id)).toEqual(['a', 'b']);
  });

  it('merges a chain of places each within the threshold of the next', () => {
    const groups = mergeCoLocated([item('a', 0, 0), item('b', 10, 0), item('c', 20, 0)]);
    expect(groups).toHaveLength(1);
  });

  it('treats a gap of exactly the threshold as apart', () => {
    expect(mergeCoLocated([item('a', 0, 0), item('b', MERGE_PX, 0)])).toHaveLength(2);
  });

  it('never loses or repeats a place', () => {
    const items = [item('a', 0, 0), item('b', 3, 3), item('c', 90, 0), item('d', 200, 200)];
    const members = mergeCoLocated(items)
      .flat()
      .map((member) => member.id)
      .sort();
    expect(members).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('groupLabels', () => {
  it('gives a place alone its own name and distance', () => {
    const [label] = groupLabels([item('shimonoseki', 10, 10, { name: 'Shimonoseki' })]);
    expect(label).toMatchObject({
      key: 'shimonoseki',
      name: 'Shimonoseki',
      detail: '11,000 km',
      members: ['shimonoseki'],
    });
  });

  it('merges two Shenzhen-area sites into "Name +1", with the range of their distances while active', () => {
    const groups = groupLabels([
      item('shenzhen', 100, 100, {
        name: 'Shenzhen',
        km: 11090,
        detail: 'about 11,100 km',
        priority: 1,
        site: true,
      }),
      item('frm-guangming', 104, 101, {
        name: 'Guangming',
        km: 11080,
        detail: 'about 11,100 km',
        priority: 4,
        site: true,
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      name: 'Shenzhen +1',
      detail: 'about 11,100 km',
      members: ['shenzhen', 'frm-guangming'],
    });
  });

  it('names every recording member in screen order while keeping the interactive count form', () => {
    const sites = [
      item('singapore', 106, 100, {
        name: 'Singapore',
        priority: 1,
        site: true,
      }),
      item('pekan-nanas', 100, 100, {
        name: 'Pekan Nanas',
        priority: 0,
        site: true,
      }),
    ];

    expect(groupLabels(sites)[0]?.name).toBe('Pekan Nanas +1');
    expect(groupLabels(sites, MERGE_PX, true)[0]?.name).toBe('Pekan Nanas / Singapore');
  });

  it('names a company address merged into a site by the count of places, never as a site', () => {
    const [label] = groupLabels([
      item('site', 0, 0, { site: true, name: 'Sakai', km: null, detail: null, priority: 1 }),
      item('company', 3, 0, { name: 'XDS', km: null, detail: null, priority: 2 }),
    ]);
    expect(label?.name).toBe('Sakai +1');
  });

  it('gives a merged label no second line when none of its places is active', () => {
    const [label] = groupLabels([
      item('a', 0, 0, { active: false, km: null, detail: null }),
      item('b', 3, 0, { active: false, km: null, detail: null }),
    ]);
    expect(label?.detail).toBeNull();
  });
});

describe('kmRange and countryOf', () => {
  it('writes one distance when the two round alike, and a range when they differ, always "about" and to 100 km', () => {
    expect(kmRange(8650, 8660)).toBe('about 8,700 km');
    expect(kmRange(11080, 11090)).toBe('about 11,100 km');
    expect(kmRange(8650, 11090)).toBe('about 8,700–11,100 km');
  });

  it('reads the country from the bundle label', () => {
    expect(countryOf('Shenzhen, China')).toBe('China');
    expect(countryOf("Côte d'Ivoire")).toBe("Côte d'Ivoire");
    expect(countryOf('Ehime, Japan · region')).toBe('Japan');
  });

  it('captions a cluster with its site count in words under ten, singular for one', () => {
    expect(clusterCaption(Array(7).fill('China'))).toBe('Seven sites on record in China');
    expect(clusterCaption(['Japan'])).toBe('One site on record in Japan');
    expect(clusterCaption(Array(12).fill('China'))).toBe('12 sites on record in China');
  });

  it('gives the count and the number of countries, and no origin claim', () => {
    expect(clusterCaption(['China', 'China', 'China', 'Japan', 'Malaysia'])).toBe(
      'Five sites on record in three countries',
    );
    expect(clusterCaption(['China', 'China', 'China', 'Japan', 'Malaysia'])).not.toContain('most');
  });
});

describe('groupLabels, the one merged form', () => {
  it('names a merged mark "name +1", and keeps only the distance of the place that has one', () => {
    const [label] = groupLabels([
      item('shenzhen', 100, 100, {
        name: 'Shenzhen',
        km: 11090,
        detail: 'about 11,100 km',
        priority: 1,
        site: true,
      }),
      item('guangming', 104, 101, {
        name: 'Guangming',
        km: null,
        detail: null,
        priority: 4,
        site: true,
      }),
    ]);
    expect(label).toMatchObject({
      name: 'Shenzhen +1',
      detail: 'about 11,100 km',
      members: ['shenzhen', 'guangming'],
    });
  });

  it('gives a merged mark no second line when none of its places has a distance', () => {
    const [label] = groupLabels([
      item('a', 0, 0, { name: 'Alpha', km: null, detail: null, priority: 1, site: true }),
      item('b', 3, 0, { name: 'Beta', km: null, detail: null, priority: 2, site: true }),
    ]);
    expect(label).toMatchObject({ name: 'Alpha +1', detail: null });
  });
});
