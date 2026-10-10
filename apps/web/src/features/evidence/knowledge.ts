export interface KnowledgeCounts {
  /** Cited statements about the part. */
  cited: number;
  /** Probable statements about the part (typical for the industry). */
  probable: number;
  /** Open questions filed under the part. */
  open: number;
}

export interface KnowledgeSegment {
  key: 'cited' | 'probable' | 'open';
  count: number;
  /** Share of the bar, from 0 to 1. Zero for every segment when there is nothing to show. */
  share: number;
  /** The count in words, for example "18 cited statements". */
  label: string;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The three segments of the "how much we know" bar, in reading order, with their share of the whole. */
export function knowledgeSegments(counts: KnowledgeCounts): KnowledgeSegment[] {
  const total = counts.cited + counts.probable + counts.open;
  const share = (count: number) => (total === 0 ? 0 : count / total);
  return [
    {
      key: 'cited',
      count: counts.cited,
      share: share(counts.cited),
      label: plural(counts.cited, 'cited statement', 'cited statements'),
    },
    {
      key: 'probable',
      count: counts.probable,
      share: share(counts.probable),
      label: plural(counts.probable, 'probable statement', 'probable statements'),
    },
    {
      key: 'open',
      count: counts.open,
      share: share(counts.open),
      label: plural(counts.open, 'open question', 'open questions'),
    },
  ];
}

/** The bar's numbers in one sentence, so the bar is never read by colour or width alone. */
export function knowledgeSentence(counts: KnowledgeCounts): string {
  return knowledgeSegments(counts)
    .map((segment) => segment.label)
    .join(' · ');
}
