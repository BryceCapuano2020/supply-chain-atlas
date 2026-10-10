import type { ClaimScope, ClaimStatus, Tier } from '../../contract/types';

export const TIER_LABEL: Record<Tier, string> = {
  cited: 'Cited',
  probable: 'Probable',
};

/** The tier of a statement, in words, for the drawer groups. */
export const TIER_NOTE: Record<Tier, string> = {
  cited: 'A source says this about this product.',
  probable: 'Typical for the industry, not confirmed for this product.',
};

/** The four kinds of mark the atlas draws. The one definition used by the stage, method and tier legend (E2). */
export type LegendKind = 'cited' | 'probable' | 'site' | 'possible';

export interface LegendItem {
  kind: LegendKind;
  term: string;
  meaning: string;
}

export const LEGEND_ITEMS: readonly LegendItem[] = [
  { kind: 'cited', term: 'Cited', meaning: 'a source says this about this product.' },
  {
    kind: 'probable',
    term: 'Probable',
    meaning: 'typical for the industry, not confirmed for this product.',
  },
  {
    kind: 'site',
    term: 'Company site',
    meaning: 'a site the maker operates; not confirmed for this part.',
  },
  {
    kind: 'possible',
    term: 'Possible path',
    meaning: 'not a recorded shipment; drawn to show distance.',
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
  company_context: 'The company behind it',
  owner_unit: "The owner's own unit",
  other_units: 'About a different model',
  industry_context: 'Industry-wide, not this product',
};

const UTC_DATE = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const UTC_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Formats a bundle date (`2026-01-15`) or timestamp (`2026-10-10T03:17:03Z`) in UTC. */
export function formatUtc(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const day = UTC_DATE.format(date);
  return value.includes('T') ? `${day}, ${UTC_TIME.format(date)} UTC` : `${day} UTC`;
}
