import type { ClaimScope, ClaimStatus, SourceKind, Tier } from '../contract/types';

/** The one definition of each word the atlas uses for a tier, a status, a scope and a source kind. */
export const TIER_LABEL: Record<Tier, string> = {
  cited: 'Cited',
  probable: 'Context',
};

/** The tier of a statement, in words, for the drawer groups. */
export const TIER_NOTE: Record<Tier, string> = {
  cited: 'A quoted source supports this statement. Check its scope to see what it applies to.',
  probable: 'Context or inference; the scope shows what the statement applies to.',
};

/** The marks the atlas draws, defined once for the stage, the method and the tier legend (E2). */
export type LegendKind = 'cited' | 'probable' | 'site' | 'possible' | 'purchase';

export interface LegendItem {
  kind: LegendKind;
  term: string;
  meaning: string;
}

export const LEGEND_ITEMS: readonly LegendItem[] = [
  {
    kind: 'cited',
    term: 'Cited',
    meaning: 'a quoted source supports the statement; its scope shows what it applies to.',
  },
  {
    kind: 'probable',
    term: 'Context',
    meaning: 'background information or inference; the scope shows what the statement applies to.',
  },
  {
    kind: 'site',
    term: 'Company site',
    meaning: 'a site on record for its maker; not confirmed for this part.',
  },
  {
    kind: 'possible',
    term: 'Possible path',
    meaning: 'not a recorded shipment; drawn to show distance.',
  },
  {
    kind: 'purchase',
    term: "Sold here (owner's account)",
    meaning: "where the owner bought it, from the owner's own account. No line joins it to a part.",
  },
];

export const STATUS_LABEL: Record<ClaimStatus, string> = {
  documented: 'Documented in a source',
  manufacturer_claim: "Manufacturer's own claim",
  inferred: 'Inferred from sources',
  anecdotal: 'Anecdotal report',
  owner_reported: "Owner's account",
  unknown: 'Status unknown',
  industry_typical: 'Industry-level data',
};

export const SCOPE_LABEL: Record<ClaimScope, string> = {
  published_build: "This product's published build",
  company_context: 'Company context',
  owner_unit: "The owner's own unit",
  other_units: 'About a different model',
  industry_context: 'Industry context',
};

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  manufacturer: 'Manufacturer',
  retailer: 'Retailer',
  government: 'Government',
  reportage: 'News reporting',
  regulatory_mirror: 'Regulatory record',
  owner_anecdote: 'Owner account',
  owner_statement: 'Owner statement',
  contractor: 'Contractor',
  industry_reporting: 'Industry reporting',
  manufacturer_catalog: 'Manufacturer catalog',
  industry_data: 'Industry data',
  trade_statistics: 'Trade statistics',
  government_data: 'Government data',
};

/** The tag on a quote that could not be checked again. Words, never colour alone. */
export const UNVERIFIED_TAG = 'Not checked again';
/** The sentence under that tag: the research date's capture could not confirm the quote. */
export const UNVERIFIED_NOTE =
  'This page could not be checked again on the research date to confirm the quote.';
