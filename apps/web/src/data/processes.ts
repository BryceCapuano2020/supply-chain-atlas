import type { Bundle, ProcessStep } from '../contract/types';

/** The manufacturing steps of one node, in order. */
export function processesForNode(bundle: Bundle, nodeId: string): ProcessStep[] {
  return bundle.processes
    .filter((step) => step.node_id === nodeId)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
