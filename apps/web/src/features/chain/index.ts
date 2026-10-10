import { lazy } from 'react';

export { buildChainModel, chainTiers } from './model';

/** The diagram's layout is its own chunk: the first screen does not wait for it. */
export const ChainDiagram = lazy(() =>
  import('./ChainDiagram').then((module) => ({ default: module.ChainDiagram })),
);
