import { describe, expect, it } from 'vitest';

import { countTierIds } from '../../data';
import { testBikeBundle } from '../../test/fixtures/bundle';

import { buildJourney } from './buildJourney';
import { bundleCounts, candidateSiteCount } from './counts';
import { glanceFor } from './glance';

function wheelsetNode() {
  const node = testBikeBundle.nodes.find((candidate) => candidate.id === 'wheelset');
  if (node === undefined) {
    throw new Error('Test Bike wheelset node missing');
  }
  return node;
}

const steps = buildJourney(testBikeBundle);

describe('glanceFor', () => {
  it('counts the whole bundle for the overview', () => {
    const overview = steps.find((step) => step.kind === 'overview');
    if (overview === undefined) {
      throw new Error('no overview step');
    }
    const glance = glanceFor(testBikeBundle, overview);
    expect(glance.openQuestions).toBe(testBikeBundle.gaps.length);
    expect(glance.sites).toBe(bundleCounts(testBikeBundle).candidateSites);
    expect(glance.sites).toBe(candidateSiteCount(testBikeBundle, testBikeBundle.hero_node_ids));
    expect(glance.cited + glance.probable).toBe(overview.claimIds.length);
  });

  it('counts the hero chain for a part step, and its open questions', () => {
    const part = steps.find((step) => step.kind === 'part');
    if (part?.nodeId == null) {
      throw new Error('no part step');
    }
    const glance = glanceFor(testBikeBundle, part);
    const heroGaps = testBikeBundle.gaps.filter((gap) => gap.node_ids.includes(part.nodeId ?? ''));
    expect(glance.openQuestions).toBeGreaterThanOrEqual(heroGaps.length);
    expect(glance.makers).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(glance.sites)).toBe(true);
  });

  it('gives the same chain numbers for a part step and its materials step', () => {
    const part = steps.find((step) => step.kind === 'part');
    const materials = steps.find((step) => step.kind === 'materials');
    if (part === undefined || materials === undefined) {
      throw new Error('steps missing');
    }
    const a = glanceFor(testBikeBundle, part);
    const b = glanceFor(testBikeBundle, materials);
    expect([a.makers, a.sites, a.materials, a.openQuestions]).toEqual([
      b.makers,
      b.sites,
      b.materials,
      b.openQuestions,
    ]);
  });

  it('counts only questions relevant to the selected part', () => {
    const bundle = {
      ...testBikeBundle,
      nodes: [
        ...testBikeBundle.nodes,
        {
          ...wheelsetNode(),
          id: 'power_meter',
          label: 'Power meter',
        },
      ],
      gaps: [
        {
          id: 'frame-factory',
          title: 'Frame factory unconfirmed',
          description: '',
          node_ids: ['frame', 'frame_plant'],
        },
        {
          id: 'meter-electronics',
          title: 'Power meter electronics source unknown',
          description: '',
          node_ids: ['power_meter', 'frame_plant'],
        },
      ],
    };
    const frame = buildJourney(bundle).find(
      (step) => step.kind === 'part' && step.nodeId === 'frame',
    );
    if (frame === undefined) throw new Error('frame step missing');
    expect(glanceFor(bundle, frame).openQuestions).toBe(1);
  });
});

describe('evidenceMix', () => {
  it('counts cited and probable claims once each and ignores unknown ids', () => {
    const claims = new Map(testBikeBundle.claims.map((claim) => [claim.id, claim] as const));
    const cited = testBikeBundle.claims.find((claim) => claim.tier === 'cited');
    const probable = testBikeBundle.claims.find((claim) => claim.tier === 'probable');
    if (cited === undefined || probable === undefined) {
      throw new Error('fixture needs both tiers');
    }
    expect(countTierIds([cited.id, cited.id, probable.id, 'missing'], claims)).toEqual({
      cited: 1,
      probable: 1,
    });
  });
});
