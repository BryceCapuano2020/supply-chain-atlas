import { describe, expect, it } from 'vitest';
import { buildJourney } from '../features/journey';
import { testBikeBundle } from '../test/fixtures/bundle';
import { chapterNodeId, stageView } from './stageView';

const steps = buildJourney(testBikeBundle);
const byKind = (kind: string) => {
  const step = steps.find((item) => item.kind === kind);
  if (step === undefined) {
    throw new Error(`no ${kind} step in the fixture`);
  }
  return step;
};

describe('stageView', () => {
  it('highlights nothing and keeps the default globe view for the intro and explode steps', () => {
    for (const kind of ['intro', 'explode']) {
      expect(stageView(testBikeBundle, byKind(kind), null)).toMatchObject({
        focusNodeId: null,
        nodeIds: [],
        placeIds: [],
        sitePlaceIds: [],
        globeView: 'default',
      });
    }
  });

  it('shows everything on the overview', () => {
    const view = stageView(testBikeBundle, byKind('overview'), null);
    expect(view.focusNodeId).toBeNull();
    expect(view.nodeIds).toHaveLength(testBikeBundle.nodes.length);
    expect(view.placeIds).toHaveLength(testBikeBundle.places.length);
    expect(view.globeView).toBe('default');
  });

  it('focuses a part step on its hero, with the step lists and possible paths from its places', () => {
    const part = steps.find((item) => item.id === 'part-frame');
    if (part === undefined) {
      throw new Error('no part step for frame');
    }
    const view = stageView(testBikeBundle, part, null);
    expect(view.focusNodeId).toBe('frame');
    expect(view.nodeIds).toEqual(part.nodeIds);
    expect(view.placeIds).toEqual(part.placeIds);
    expect(view.possibleFromPlaceIds).toEqual(part.placeIds);
    expect(view.globeView).toBe('frame');
  });

  it('follows a picked component that has no step, from its own supply chain', () => {
    const view = stageView(testBikeBundle, byKind('overview'), 'material_aluminium');
    expect(view.focusNodeId).toBe('material_aluminium');
    expect(view.globeView).toBe('frame');
    expect(view.nodeIds).toContain('material_aluminium');
  });

  it('ignores a pick that names the step hero, which the step already shows', () => {
    const part = steps.find((item) => item.id === 'part-frame');
    if (part === undefined) {
      throw new Error('no part step for frame');
    }
    expect(stageView(testBikeBundle, part, 'frame').nodeIds).toEqual(part.nodeIds);
  });
});

describe('chapterNodeId', () => {
  it('names the hero of a part step', () => {
    const indexOfPart = steps.findIndex((item) => item.id === 'part-frame');
    expect(chapterNodeId(steps, indexOfPart)).toBe('frame');
  });

  it('has no part for the intro, the exploded view or the overview, so the overview chapter shows', () => {
    expect(chapterNodeId(steps, 0)).toBeNull();
    expect(chapterNodeId(steps, 1)).toBeNull();
    expect(chapterNodeId(steps, steps.length - 1)).toBeNull();
  });
});
