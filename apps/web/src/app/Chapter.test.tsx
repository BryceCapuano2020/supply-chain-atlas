import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { testBikeBundle } from '../test/fixtures/bundle';
import { testKettleBundle } from '../test/fixtures/kettle';
import { makeBundle, makeClaim } from '../test/helpers';

import { OverviewDossier, PartDossier, SITES_NOTE } from './Chapter';
import { buildDossier, overviewRows } from './chapterModel';
import { disputeMatrix, disputesForPart } from './sections/disputes';

import type { Bundle, Claim } from '../contract/types';

type OpenEvidence = (claimIds: string[], title: string) => void;

function claimsOf(bundle: Bundle): Map<string, Claim> {
  return new Map(bundle.claims.map((claim) => [claim.id, claim]));
}

function renderDossier(bundle: Bundle, nodeId: string) {
  const onOpenEvidence = vi.fn<OpenEvidence>();
  const dossier = buildDossier(bundle, nodeId, claimsOf(bundle));
  if (dossier === null) {
    throw new Error(`no dossier for ${nodeId}`);
  }
  const disputes = disputesForPart(disputeMatrix(bundle), nodeId);
  render(
    <PartDossier
      bundle={bundle}
      dossier={dossier}
      disputes={disputes}
      onOpenEvidence={onOpenEvidence}
    />,
  );
  return { onOpenEvidence };
}

/** The kettle with the heating element's maker, sites and materials, and a disputed body. */
function disputedKettle(): Bundle {
  return makeBundle({
    ...testKettleBundle,
    sources: [
      ...testKettleBundle.sources,
      {
        id: 'src-review',
        title: 'Body review',
        publisher: 'Test Review Desk',
        url: 'https://example.test/review',
        kind: 'reportage',
        retrieved_at: '2026-01-22T09:00:00Z',
      },
    ],
    claims: [
      ...testKettleBundle.claims,
      makeClaim({
        id: 'body-a',
        subject_id: 'body',
        predicate: 'body_material',
        value: 'Steel',
        conflicts_with: ['body-b'],
      }),
      makeClaim({
        id: 'body-b',
        subject_id: 'body',
        predicate: 'body_material',
        value: 'Glass',
        conflicts_with: ['body-a'],
        citations: [
          {
            source_id: 'src-review',
            snapshot_id: 'snap-review',
            locator: 'p',
            quote: 'quoted text',
          },
        ],
      }),
    ],
  });
}

describe('PartDossier', () => {
  it('names the part as the heading, with its lead statements numbered and each with its evidence', () => {
    renderDossier(testKettleBundle, 'heating_element');
    expect(screen.getByRole('heading', { level: 2, name: 'Heating element' })).toBeInTheDocument();
    expect(screen.getByText('Key findings')).toBeInTheDocument();
    const leadId =
      testKettleBundle.nodes.find((node) => node.id === 'heating_element')?.lead_claim_ids?.[0] ??
      '';
    const statement = testKettleBundle.claims.find((claim) => claim.id === leadId)?.statement ?? '';
    expect(statement).not.toBe('');
    expect(screen.getByText(statement)).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Key facts for Heating element' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Factory', { exact: true })).toBeInTheDocument();
    expect(screen.getByText('Unconfirmed for this part')).toBeInTheDocument();
  });

  it('outlines the chain: the maker, its site under it with the E1 note, and the materials with their inputs', () => {
    renderDossier(testKettleBundle, 'heating_element');
    const makers = screen.getByRole('list', { name: 'Companies named for Heating element' });
    expect(within(makers).getByText('Test Element Works')).toBeInTheDocument();
    expect(within(makers).getByText(SITES_NOTE)).toBeInTheDocument();
    const sites = within(makers).getByRole('list', { name: 'Sites of Test Element Works' });
    expect(within(sites).getByText('Company site')).toBeInTheDocument();

    const materials = screen.getByRole('list', { name: 'Materials of Heating element' });
    expect(within(materials).getByText('Nichrome')).toBeInTheDocument();
    const inputs = within(materials).getByRole('list', { name: 'Inputs to Nichrome' });
    expect(within(inputs).getByText('Nickel')).toBeInTheDocument();
  });

  it('shows recorded makers and omits an empty material section', () => {
    renderDossier(testKettleBundle, 'body');
    expect(screen.getByRole('list', { name: 'Companies named for Body' })).toBeInTheDocument();
    expect(
      screen.queryByText('No material chain is recorded for this part.'),
    ).not.toBeInTheDocument();
  });

  it('says that nothing upstream is recorded for a part with no chain at all', () => {
    renderDossier(testKettleBundle, 'lid');
    expect(
      screen.getByText('Specification recorded; upstream research not completed.'),
    ).toBeInTheDocument();
  });

  it('shows the first three open questions and a disclosure for the rest', () => {
    const bundle: Bundle = {
      ...testKettleBundle,
      gaps: Array.from({ length: 5 }, (_, index) => ({
        id: `gap-${index}`,
        title: `Question ${index}`,
        description: `Unknown ${index}.`,
        node_ids: ['heating_element'],
      })),
    };
    renderDossier(bundle, 'heating_element');
    expect(screen.getByText('Question 2')).toBeInTheDocument();
    expect(screen.queryByText('Question 3')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5 open questions' }));
    expect(screen.getByText('Question 4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('lists the disputes of this part, and says so for a part with none', () => {
    renderDossier(disputedKettle(), 'body');
    expect(screen.getByText('Two listings, two values')).toBeInTheDocument();
    expect(screen.getByText('Test Review Desk')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'View evidence: Body, listed value, Test Review Desk',
      }),
    );
    renderDossier(testKettleBundle, 'lid');
    expect(
      screen.queryByRole('complementary', { name: 'Questions and disputes for Lid' }),
    ).not.toBeInTheDocument();
  });

  it('opens all the evidence for the part from its header button', () => {
    const { onOpenEvidence } = renderDossier(testKettleBundle, 'heating_element');
    fireEvent.click(screen.getByRole('button', { name: 'All evidence for Heating element' }));
    expect(onOpenEvidence).toHaveBeenCalledWith(expect.any(Array), 'Heating element');
  });

  it('shows how each step of manufacture is described: by the source it cites', () => {
    renderDossier(testBikeBundle, 'frame');
    expect(
      screen.getByRole('heading', { level: 3, name: 'Manufacturing evidence' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Described by')).toBeInTheDocument();
    expect(screen.getByText('Test Cycle Co.')).toBeInTheDocument();
  });
});

describe('OverviewDossier', () => {
  it('compares the traced parts side by side, and opens a part from its own button', () => {
    const onSelectNode = vi.fn<(nodeId: string) => void>();
    const onOpenEvidence = vi.fn<OpenEvidence>();
    render(
      <OverviewDossier
        rows={overviewRows(testKettleBundle)}
        onSelectNode={onSelectNode}
        onOpenEvidence={onOpenEvidence}
      />,
    );
    expect(
      screen.getByRole('region', { name: 'The parts in depth, side by side' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Heating element' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Body' })).toBeInTheDocument();
    expect(screen.getAllByText('Brand / manufacturer')).toHaveLength(2);
    expect(screen.getAllByText('Material coverage')).toHaveLength(2);
    expect(screen.getAllByText('General context').length).toBeGreaterThan(0);
    expect(
      screen.getByText(/“Specified” materials are linked to the part by a source/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Open a part to read its chain/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Explore part: Body' }));
    expect(onSelectNode).toHaveBeenCalledWith('body');
  });
});
