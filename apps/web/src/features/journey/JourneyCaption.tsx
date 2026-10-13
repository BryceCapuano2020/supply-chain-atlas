import styles from './JourneyCaption.module.css';

import type { JourneyStep } from './buildJourney';

interface JourneyCaptionProps {
  step: JourneyStep;
  finding?: string | undefined;
  supportingLines?: readonly string[] | undefined;
}

/** The finding is the caption's anchor; navigation and source access follow it. */
export function JourneyCaption({ step, finding, supportingLines }: JourneyCaptionProps) {
  const isIntro = step.kind === 'intro' || step.kind === 'explode' || step.kind === 'overview';
  const lines = step.lines.flatMap((line) => {
    if (step.kind !== 'overview') return [line];
    const text = line.text
      .split(/(?<=[.!?])\s+/)
      .filter(
        (sentence) =>
          !/^(?:one|two|three|four|five|\d+)\s+(?:parts? in depth|open questions?)\b/i.test(
            sentence.trim(),
          ),
      )
      .join(' ');
    return text.trim() === '' ? [] : [{ ...line, text }];
  });
  return (
    <section className={styles['band']} aria-label="Current finding">
      <div className={styles['body']}>
        <div className={styles['text']}>
          <p className={styles['meta']}>
            <span>
              {step.kind === 'intro' || step.kind === 'overview'
                ? 'Orientation'
                : isIntro
                  ? step.eyebrow
                  : step.eyebrow.split(' · ')[0]}
            </span>
            {!isIntro && <span>{step.kind === 'materials' ? 'Materials' : 'Maker & factory'}</span>}
          </p>
          <h2 className={styles['title']}>
            {step.kind === 'intro'
              ? 'Explore the parts'
              : step.kind === 'overview'
                ? 'Build overview'
                : step.title}
          </h2>
          {finding !== undefined && <p className={styles['lead']}>{finding}</p>}
          {supportingLines?.map((text) => (
            <p key={text} className={styles['line']}>
              {text}
            </p>
          ))}
          {supportingLines === undefined &&
            lines
              .slice(finding === undefined ? 0 : 1, finding === undefined ? 2 : 3)
              .map((line, lineIndex) => (
                <p
                  key={`${line.text}-${lineIndex}`}
                  className={
                    finding === undefined && lineIndex === 0 ? styles['lead'] : styles['line']
                  }
                >
                  {line.text}
                </p>
              ))}
        </div>
      </div>
    </section>
  );
}
