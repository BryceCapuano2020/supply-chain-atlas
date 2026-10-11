import { memo, useId, useMemo, useState, type JSX } from 'react';

import { GAP_PREVIEW_COUNT, openQuestionsFor } from '../../data';

import styles from './GapsPanel.module.css';
import shared from './shared.module.css';

import type { Bundle, Gap } from '../../contract/types';

interface GapsPanelProps {
  bundle: Bundle;
  /** Scope to one part: shows the first few open questions with a disclosure for the rest. */
  nodeId?: string | null;
  /** Level of the panel heading, so it sits under the right parent. */
  headingLevel?: 2 | 3;
}

function plural(count: number): string {
  return `${count} open ${count === 1 ? 'question' : 'questions'}`;
}

/** One open question: its title, what is not known, and the parts it concerns when the list spans them. */
function GapItem({ gap, parts }: { gap: Gap; parts?: string | undefined }): JSX.Element {
  return (
    <li className={styles['item']}>
      <h4 className={styles['itemTitle']}>{gap.title}</h4>
      <p className={styles['description']}>{gap.description}</p>
      {parts !== undefined && <p className={styles['parts']}>Parts: {parts}</p>}
    </li>
  );
}

/** One part's open questions behind a disclosure button. */
function GroupDisclosure({
  label,
  gaps,
  labels,
}: {
  label: string;
  gaps: readonly Gap[];
  labels: ReadonlyMap<string, string>;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <li className={styles['group']}>
      <button
        type="button"
        className={styles['groupButton']}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        <span className={styles['groupName']}>{label}</span>
        <span className={styles['groupCount']}>{gaps.length}</span>
      </button>
      <ul id={panelId} className={styles['list']} hidden={!open}>
        {gaps.map((gap) => {
          const parts = gap.node_ids
            .map((id) => labels.get(id))
            .filter((name): name is string => name !== undefined);
          return (
            <GapItem
              key={gap.id}
              gap={gap}
              parts={parts.length > 0 ? parts.join(', ') : undefined}
            />
          );
        })}
      </ul>
    </li>
  );
}

/**
 * The open questions. Scoped to a part, a short list with "Show all". Whole product, one disclosure
 * per part, laid out in two columns so the page stays short.
 */
function GapsPanelView({ bundle, nodeId, headingLevel = 2 }: GapsPanelProps): JSX.Element {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const headingId = useId();
  const scopeId = nodeId ?? null;
  const scopeLabel =
    scopeId === null
      ? 'all parts'
      : (bundle.nodes.find((node) => node.id === scopeId)?.label ?? scopeId);
  const [showAll, setShowAll] = useState(false);
  const labels = useMemo(
    () => new Map(bundle.nodes.map((node) => [node.id, node.label])),
    [bundle],
  );
  const componentNodes = useMemo(
    () =>
      bundle.hero_node_ids.flatMap((id) => {
        const node = bundle.nodes.find((candidate) => candidate.id === id);
        return node?.kind === 'component' ? [node] : [];
      }),
    [bundle],
  );
  const groups = useMemo(() => {
    const assigned = new Set<string>();
    const partGroups = componentNodes.map((node) => {
      const questions = openQuestionsFor(bundle, node.id);
      questions.forEach((gap) => assigned.add(gap.id));
      return { nodeId: node.id, label: node.label, gaps: questions };
    });
    const unassigned = bundle.gaps.filter((gap) => !assigned.has(gap.id));
    return unassigned.length > 0
      ? [...partGroups, { nodeId: null, label: 'Across the study', gaps: unassigned }]
      : partGroups;
  }, [bundle, componentNodes]);
  const gaps = scopeId === null ? bundle.gaps : openQuestionsFor(bundle, scopeId);
  const shown = showAll ? gaps : gaps.slice(0, GAP_PREVIEW_COUNT);

  return (
    <section className={styles['panel']} aria-labelledby={headingId}>
      <div className={styles['head']}>
        <p className={shared['kicker']}>{plural(gaps.length)}</p>
        <Heading id={headingId} className={styles['title']}>
          Open questions: {scopeLabel}
        </Heading>
      </div>

      {gaps.length === 0 ? (
        <p className={styles['empty']}>
          {scopeId === null
            ? 'No open questions recorded.'
            : 'No open questions recorded for this part.'}
        </p>
      ) : scopeId === null ? (
        <>
          <p className={styles['description']}>
            The total counts each question once. Part groups use the same related-question lists as
            the parts table, so a shared question can appear in more than one group.
          </p>
          <ul className={styles['groups']}>
            {groups.map((group) => (
              <GroupDisclosure
                key={group.nodeId ?? 'whole'}
                label={group.label}
                gaps={group.gaps}
                labels={labels}
              />
            ))}
          </ul>
        </>
      ) : (
        <>
          <ul className={styles['list']}>
            {shown.map((gap) => (
              <GapItem key={gap.id} gap={gap} />
            ))}
          </ul>
          {gaps.length > GAP_PREVIEW_COUNT && (
            <button
              type="button"
              className={styles['showAll']}
              aria-expanded={showAll}
              onClick={() => {
                setShowAll((value) => !value);
              }}
            >
              {showAll ? 'Show fewer' : `Show all ${gaps.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export const GapsPanel = memo(GapsPanelView);
