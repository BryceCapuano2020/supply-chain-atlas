import { describe, expect, it } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { makeBundle, makeStep } from '../test/helpers';

import { processesForNode } from './processes';

describe('processesForNode', () => {
  it('returns the steps of one node sorted by order, then id', () => {
    const bundle = makeBundle({
      processes: [
        makeStep({ id: 'late', node_id: 'frame', order: 3 }),
        makeStep({ id: 'other', node_id: 'wheelset', order: 1 }),
        makeStep({ id: 'b-tie', node_id: 'frame', order: 1 }),
        makeStep({ id: 'a-tie', node_id: 'frame', order: 1 }),
      ],
    });
    expect(processesForNode(bundle, 'frame').map((step) => step.id)).toEqual([
      'a-tie',
      'b-tie',
      'late',
    ]);
  });

  it('does not reorder the bundle array', () => {
    const bundle = makeBundle({
      processes: [
        makeStep({ id: 'z', node_id: 'frame', order: 2 }),
        makeStep({ id: 'y', node_id: 'frame', order: 1 }),
      ],
    });
    processesForNode(bundle, 'frame');
    expect(bundle.processes.map((step) => step.id)).toEqual(['z', 'y']);
  });

  it('returns an empty list for a node without steps', () => {
    expect(processesForNode(testBikeBundle, 'no-such-node')).toEqual([]);
  });
});
