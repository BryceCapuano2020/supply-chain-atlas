import { describe, expect, it } from 'vitest';

import { chainTree } from '../data';
import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';
import { makeBundle } from '../test/helpers';

import { buildDossier, flattenChain, overviewRows } from './chapterModel';

import type { Bundle, Claim, Edge } from '../contract/types';

function fail(): never {
  throw new Error('expected a chain tree');
}

function claimMap(bundle: Bundle): Map<string, Claim> {
  return new Map(bundle.claims.map((claim) => [claim.id, claim]));
}

/** The fixture with a maker that operates a site and makes a part, and a material with an input. */
function withSupplyChain(): Bundle {
  const bundle = makeBundle();
  const extraEdges: Edge[] = [
    {
      id: 'e-maker-makes',
      source: 'test_cycle',
      target: 'frame',
      relationship: 'makes',
      claim_ids: ['c-company'],
    },
    {
      id: 'e-maker-site',
      source: 'frame_plant',
      target: 'test_cycle',
      relationship: 'operates_site',
      claim_ids: ['c-frame-plant'],
    },
    {
      id: 'e-input',
      source: 'material_input',
      target: 'material_aluminium',
      relationship: 'material_for',
      claim_ids: ['c-material-industry'],
    },
    {
      id: 'e-material',
      source: 'material_aluminium',
      target: 'frame',
      relationship: 'material_for',
      claim_ids: ['c-material-industry'],
    },
  ];
  return {
    ...bundle,
    nodes: [
      ...bundle.nodes,
      {
        id: 'material_input',
        label: 'Raw alumina',
        kind: 'material',
        category: 'material',
        chain_tier: 3,
        claim_ids: [],
      },
    ],
    edges: [...bundle.edges, ...extraEdges],
  };
}

describe('buildDossier', () => {
  it('returns null for a node that is not in the bundle', () => {
    expect(buildDossier(testBikeBundle, 'nope', claimMap(testBikeBundle))).toBeNull();
  });

  it('describes a part with its lead statements, its open questions and its processes', () => {
    const dossier = buildDossier(testBikeBundle, 'frame', claimMap(testBikeBundle));
    expect(dossier?.node.label).toBe('Frame');
    expect(dossier?.hero).toBe(true);
    expect(dossier?.leads.map((claim) => claim.id)).toEqual(['c-frame-spec']);
    expect(dossier?.openQuestions).toEqual([]);
    expect(dossier?.processes.map((step) => step.id)).toEqual(['ps-weld']);
    expect(dossier?.claimIds).toEqual(expect.arrayContaining(['c-frame-spec', 'c-frame-plant']));
    expect(new Set(dossier?.claimIds).size).toBe(dossier?.claimIds.length);
  });

  it('has no maker and no material for a part with neither, so the page can say so', () => {
    const dossier = buildDossier(testBikeBundle, 'wheelset', claimMap(testBikeBundle));
    expect(dossier?.makers).toEqual([]);
    expect(dossier?.materials).toEqual([]);
    expect(dossier?.openQuestions.map((gap) => gap.id)).toEqual(['gap-rims']);
  });

  it('nests the company sites under their maker, and leaves a site with no maker at the top', () => {
    const bundle = withSupplyChain();
    const dossier = buildDossier(bundle, 'frame', claimMap(bundle));
    expect(dossier?.makers.map((maker) => maker.node.id)).toEqual(['test_cycle']);
    expect(dossier?.makers[0]?.tier).toBe('cited');
    expect(dossier?.makers[0]?.sites.map((site) => site.node.id)).toEqual(['frame_plant']);
    expect(dossier?.makers[0]?.sites[0]?.place?.id).toBe('pl-plant');
    expect(dossier?.sites).toEqual([]);
  });

  it('nests the inputs of a material under the material, in the chain of the part', () => {
    const bundle = withSupplyChain();
    const dossier = buildDossier(bundle, 'frame', claimMap(bundle));
    expect(dossier?.materials.map((material) => material.node.id)).toEqual(['material_aluminium']);
    expect(dossier?.materials[0]?.tier).toBe('probable');
    expect(dossier?.materials[0]?.inputs.map((input) => input.node.id)).toEqual(['material_input']);
  });

  it('uses relationship evidence for a chain row tier instead of general material claims', () => {
    const bundle = withSupplyChain();
    const baseClaim = bundle.claims[0];
    if (baseClaim === undefined) throw new Error('Test claim missing');
    const edgeClaim: Claim = {
      ...baseClaim,
      id: 'c-material-link-cited',
      subject_id: 'material_aluminium',
      predicate: 'material_for',
      scope: 'published_build',
      tier: 'cited',
      status: 'documented',
    };
    const linked = {
      ...bundle,
      claims: [...bundle.claims, edgeClaim],
      edges: bundle.edges.map((edge) =>
        edge.id === 'e-material' ? { ...edge, claim_ids: [edgeClaim.id] } : edge,
      ),
    };
    const dossier = buildDossier(linked, 'frame', claimMap(linked));
    expect(dossier?.materials[0]?.tier).toBe('cited');
    expect(dossier?.materials[0]?.scopes).toEqual(['published_build']);
  });

  it('keeps a company-context address separate from production distance', () => {
    const bundle = withSupplyChain();
    const dossier = buildDossier(bundle, 'frame', claimMap(bundle));
    const site = dossier?.makers[0]?.sites[0];
    expect(site?.country).toBe(bundle.places.find((place) => place.id === 'pl-plant')?.country);
    expect(site?.context).toBe(true);
    expect(site?.km).toBeNull();
  });

  it('reads the kettle fixture: a maker with a site, and a two-level material chain', () => {
    const claims = claimMap(testKettleBundle);
    const element = buildDossier(testKettleBundle, 'heating_element', claims);
    expect(element?.makers.map((maker) => maker.node.label)).toEqual(['Test Element Works']);
    expect(element?.makers[0]?.sites.map((site) => site.node.id)).toEqual(['element_plant']);
    expect(element?.materials.map((material) => material.node.id)).toEqual(['nichrome']);
    expect(element?.materials[0]?.inputs.map((input) => input.node.id)).toEqual(['nickel']);

    const body = buildDossier(testKettleBundle, 'body', claims);
    expect(body?.makers.map((maker) => maker.node.label)).toEqual(['Test Body Moulders']);
    expect(body?.materials).toEqual([]);
  });
});

describe('flattenChain', () => {
  it('lists every node of a chain once, depth first, without the root', () => {
    const bundle = withSupplyChain();
    const tree = chainTree(bundle, 'frame');
    expect(tree).not.toBeNull();
    expect(flattenChain(tree ?? fail()).map((member) => member.node.id)).toEqual([
      'test_cycle',
      'frame_plant',
      'material_aluminium',
      'material_input',
    ]);
  });
});

describe('overviewRows', () => {
  it('has one row per hero part, with the counts of its chain', () => {
    const rows = overviewRows(testBikeBundle);
    expect(rows.map((row) => row.node.id)).toEqual(['frame', 'wheelset']);
    expect(rows[0]?.makers).toEqual([]);
    expect(rows[0]?.materials).toBe('Not recorded');
    expect(rows[1]?.openQuestions).toBe(1);
  });

  it('counts the makers and the sites of a chain, from the same tree as the dossier', () => {
    const rows = overviewRows(withSupplyChain());
    const frame = rows.find((row) => row.node.id === 'frame');
    expect(frame?.makers).toEqual(['Test Cycle Co.']);
    expect(frame?.sites).toBe(1);
    expect(frame?.materials).toBe('General context');
  });

  it('covers the kettle fixture: two hero parts, one with no material chain', () => {
    const rows = overviewRows(testKettleBundle);
    expect(rows.map((row) => row.node.label)).toEqual(['Heating element', 'Body']);
    expect(rows[0]?.materials).toBe('General context');
    expect(rows[1]?.materials).toBe('Not recorded');
  });
});
