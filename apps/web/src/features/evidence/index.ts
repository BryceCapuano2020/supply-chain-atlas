import { lazy } from 'react';

export { SiteBadge, TierBadge } from './TierBadge';
export { GapsPanel } from './GapsPanel';
export { LegendSwatch } from './LegendSwatch';
export { ProcessStrip } from './ProcessStrip';
export { safeHref } from './links';
export { selectFocusedEvidence, type FocusedEvidenceInput } from './focusedEvidence';

/** The drawer is opened on demand, so its code (and the claim card's) waits for the first open. */
export const EvidenceDrawer = lazy(() =>
  import('./EvidenceDrawer').then((module) => ({ default: module.EvidenceDrawer })),
);
