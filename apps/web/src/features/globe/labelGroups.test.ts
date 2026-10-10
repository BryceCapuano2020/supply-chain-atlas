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

  it('merges two Shenzhen-area sites into one label with the count and a range of distances', () => {
    const groups = groupLabels([
      item('shenzhen', 100, 100, {
        name: 'Shenzhen',
        km: 11090,
        detail: '11,090 km',
        priority: 1,
        site: true,
      }),
      item('frm-guangming', 104, 101, {
        name: 'Guangming',
        km: 11080,
        detail: '11,080 km',
        priority: 4,
        site: true,
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      name: 'Shenzhen · 2 candidate sites',
      detail: '11,080–11,090 km',
      members: ['shenzhen', 'frm-guangming'],
    });
  });

  it('counts only candidate sites in a merged label, and says places when a company address is merged in', () => {
    const [label] = groupLabels([
      item('site', 0, 0, { site: true, name: 'Sakai', km: null, detail: null, priority: 1 }),
      item('company', 3, 0, { name: 'XDS', km: null, detail: null, priority: 2 }),
    ]);
    expect(label?.name).toBe('Sakai · 2 places');
  });

  it('gives a merged label no second line when the members are not all active', () => {
    const [label] = groupLabels([
      item('a', 0, 0, { active: true }),
      item('b', 3, 0, { active: false, km: null, detail: null }),
    ]);
    expect(label?.detail).toBeNull();
  });
});

describe('kmRange and countryOf', () => {
  it('writes one distance when the two are equal, and a range when they differ', () => {
    expect(kmRange(8650, 8650)).toBe('8,650 km');
    expect(kmRange(11080, 11090)).toBe('11,080–11,090 km');
  });

  it('reads the country from the bundle label', () => {
    expect(countryOf('Shenzhen, China')).toBe('China');
    expect(countryOf("Côte d'Ivoire")).toBe("Côte d'Ivoire");
    expect(countryOf('Ehime, Japan · region')).toBe('Japan');
  });

  it('captions a cluster with its candidate-site count, singular for one', () => {
    expect(clusterCaption(Array(7).fill('China'))).toBe('7 candidate sites in China');
    expect(clusterCaption(['Japan'])).toBe('1 candidate site in Japan');
  });

  it('gives the count and the number of countries, and no origin claim', () => {
    expect(clusterCaption(['China', 'China', 'China', 'Japan', 'Malaysia'])).toBe(
      '5 candidate sites in 3 countries',
    );
    expect(clusterCaption(['China', 'China', 'China', 'Japan', 'Malaysia'])).not.toContain('most');
  });
});
