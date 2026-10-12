import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { TIER_LABEL } from '../../data';

import styles from './ChainDiagram.module.css';
import { layoutChain, type ChainBox, type ChainChip, type ChainLayout } from './layout';
import { buildChainModel, limitChain } from './model';
import { useElementSize } from './useElementSize';

import type { Bundle, Tier } from '../../contract/types';

/** The plate's size when it has not been measured yet (before layout, and in tests). */
const FALLBACK_SIZE = { width: 540, height: 380 };
/** The figure's padding inside its plate, on each side. */
const PAD = 8;

export interface ChainDiagramProps {
  bundle: Bundle;
  /** The part at the top of the diagram. */
  nodeId: string;
  /** Opens the evidence behind a plate or a step: its claims, its link and its steps. */
  onOpenEvidence: (claimIds: string[], title: string) => void;
  /** Called after the diagram (or its empty state) is mounted and ready to capture. */
  onReady?: (() => void) | undefined;
  className?: string | undefined;
  /**
   * How much the diagram is enlarged on its plate, for the recording. The layout is made at its own size and
   * the drawing is scaled as a whole. Below MIN_CHIP_PX the step chips are not drawn.
   */
  scale?: number | undefined;
  /** Levels drawn below the part: the part is level 0. Undefined draws every level the layout allows. */
  depth?: number | undefined;
  /** False draws the materials without their manufacturing steps, for the recording. Defaults to true. */
  chips?: boolean | undefined;
  /** Reader-only view: show product/build-linked materials and process records; default keeps full context. */
  readerContext?: boolean | undefined;
}

/**
 * A plate's description for a screen reader: its kind, its tier, and its steps in full. The plate's name is
 * its visible text, so a reader hears what a sighted reader sees, and the steps follow as the description.
 */
function boxDescription(box: ChainBox): string {
  if (box.kind === 'more') {
    return `Not drawn. Opens the evidence for the part.`;
  }
  const steps =
    box.steps.length === 0
      ? ''
      : ` Steps: ${box.steps.map((step) => `${step.order} ${step.title}`).join('; ')}.`;
  if (box.kind === 'part') {
    return `Part.${steps}`;
  }
  const tier = box.tier === null ? '' : ` ${TIER_LABEL[box.tier]}.`;
  return `Material.${tier}${steps}`;
}

/** A step chip's description: its full title and its tier in words. Its name is its visible text. */
function chipDescription(chip: ChainChip): string {
  return `Step ${chip.number}: ${chip.title}, ${TIER_LABEL[chip.tier].toLowerCase()}. Opens its evidence.`;
}

/** Below this many px a step's text is too small to read at the output size, so the chip is not drawn. */
export const MIN_CHIP_PX = 14;
/** The chip's text size on the plate, in px, before any scale. */
const CHIP_PX = 11;

/** The class of a plate's border: the part, a cited material, a probable one, or a collapsed box. */
function boxClass(box: ChainBox): string {
  if (box.kind === 'more') {
    return styles['moreBox'] ?? '';
  }
  if (box.kind === 'part') {
    return styles['partBox'] ?? '';
  }
  return box.tier === 'probable' ? (styles['probableBox'] ?? '') : (styles['citedBox'] ?? '');
}

/** The class of a drop, by the tier of the child it reaches: cited solid, probable dashed, collapsed dotted. */
function dropClass(more: boolean, tier: Tier | null): string {
  if (more) {
    return styles['dropMore'] ?? '';
  }
  return tier === 'probable' ? (styles['dropProbable'] ?? '') : (styles['dropCited'] ?? '');
}

/**
 * The chain of one part as a family tree, read top to bottom: the part, then the materials it is made
 * from, then what those are made from. Each level is a row, labelled at the top left and set off by a
 * hairline. The boxes are buttons, each opening its evidence; the manufacturing steps of a box are
 * numbered chips on a rail beside or beneath it, and each chip opens its evidence too. Elbows join a
 * parent's bottom centre to its children's top centres. Cited lines are solid and probable ones dashed,
 * and the tier is named in words on every box and chip.
 *
 * The figure is one tab stop: arrow keys move between the boxes and chips in reading order.
 */
export function ChainDiagram({
  bundle,
  nodeId,
  onOpenEvidence,
  onReady,
  className,
  scale = 1,
  depth,
  chips = true,
  readerContext = false,
}: ChainDiagramProps) {
  const host = useRef<HTMLDivElement>(null);
  const measured = useElementSize(host, FALLBACK_SIZE);
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const model = useMemo(() => {
    const full = buildChainModel(bundle, nodeId, { readerContext });
    return full === null || (depth === undefined && chips)
      ? full
      : limitChain(full, depth ?? Infinity, chips);
  }, [bundle, nodeId, depth, chips, readerContext]);
  // The page draws its chips at their own size. Only an enlarged or reduced plate hides chips too small to read.
  const chipsDrawn = scale === 1 || CHIP_PX * scale >= MIN_CHIP_PX;
  const laid: ChainLayout | null = useMemo(
    () =>
      model === null
        ? null
        : layoutChain(model, {
            width: Math.max(0, (measured.width - PAD * 2) / scale),
            height: Math.max(0, (measured.height - PAD * 2) / scale),
          }),
    [model, measured.width, measured.height, scale],
  );
  const [roving, setRoving] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const readyReported = useRef(false);

  useLayoutEffect(() => {
    if (!readyReported.current && (model === null || laid !== null)) {
      readyReported.current = true;
      onReady?.();
    }
  }, [model, laid, onReady]);

  if (model === null || laid === null) {
    return <p className={styles['empty']}>No chain is recorded for this part.</p>;
  }
  if (readerContext && model.root.children.length === 0 && model.root.steps.length === 0) {
    return (
      <p className={styles['empty']} role="note">
        No material specification is recorded for this build.
      </p>
    );
  }
  const partLabel = model.root.label;
  const current = roving !== null && laid.order.includes(roving) ? roving : (laid.order[0] ?? null);

  const focusAt = (position: number) => {
    const next = laid.order[Math.max(0, Math.min(laid.order.length - 1, position))];
    if (next === undefined) {
      return;
    }
    setRoving(next);
    refs.current.get(next)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const from = laid.order.indexOf(current ?? '');
    const target =
      event.target instanceof HTMLElement ? event.target.dataset['focusId'] : undefined;
    const at = target === undefined ? from : laid.order.indexOf(target);
    if (at < 0) {
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      focusAt(at + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusAt(at - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusAt(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusAt(laid.order.length - 1);
    }
  };

  const plateById = new Map(laid.boxes.map((box) => [box.id, box]));
  const plateIdBase = `${id}-b`;

  return (
    <div
      ref={host}
      className={className ? `${styles['host']} ${className}` : styles['host']}
      data-roving-group=""
    >
      <div
        className={styles['canvas']}
        style={{
          width: laid.width,
          height: laid.height,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        role="group"
        aria-label={`${readerContext ? 'Product-linked materials' : 'Materials evidence and manufacturing context'} for ${partLabel}`}
      >
        <svg
          className={styles['lines']}
          width={laid.width}
          height={laid.height}
          viewBox={`0 0 ${laid.width} ${laid.height}`}
          aria-hidden="true"
          focusable="false"
        >
          {laid.rules.map((y) => (
            <line
              key={`rule-${y}`}
              x1={0}
              x2={laid.width}
              y1={y}
              y2={y}
              className={styles['rule']}
            />
          ))}
          {laid.trunks.map((trunk) => (
            <path key={trunk.id} d={trunk.d} className={styles['trunk']} />
          ))}
          {laid.drops.map((drop) => (
            <path
              key={drop.id}
              d={drop.d}
              className={dropClass(drop.more, drop.tier)}
              data-drop={drop.childId}
            />
          ))}
          {laid.arrows.map((d, index) => (
            <path key={`arrow-${index}`} d={d} className={styles['arrow']} />
          ))}
        </svg>

        {laid.labels.map((label) => (
          <span
            key={`label-${label.depth}`}
            className={styles['rowLabel']}
            style={{ left: label.x, top: label.y }}
          >
            {label.lines.map((line, index) => (
              <span key={index} className={styles['rowLabelLine']}>
                {line}
              </span>
            ))}
          </span>
        ))}

        {laid.boxes.map((box) => (
          <button
            key={box.id}
            ref={(element) => {
              if (element === null) {
                refs.current.delete(box.id);
              } else {
                refs.current.set(box.id, element);
              }
            }}
            type="button"
            className={`${styles['box']} ${boxClass(box)}`}
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
            aria-describedby={`${plateIdBase}-d-${box.id}`}
            data-focus-id={box.id}
            data-plate={box.id}
            data-kind={box.kind}
            data-tier={box.tier ?? undefined}
            tabIndex={box.id === current ? 0 : -1}
            onKeyDown={onKeyDown}
            onFocus={() => {
              setRoving(box.id);
            }}
            onClick={() => {
              if (box.claimIds.length > 0) {
                onOpenEvidence(
                  box.claimIds,
                  box.kind === 'more' ? `${partLabel}: materials not drawn` : box.label,
                );
              }
            }}
          >
            <span className={styles['tier']}>{box.tierText}</span>
            <span className={styles['name']}>
              {box.nameLines.map((line, index) => (
                <span key={index} className={styles['nameLine']}>
                  {line}
                </span>
              ))}
            </span>
            {box.notes.map((note, index) => (
              <span key={`note-${index}`} className={styles['note']}>
                {note}
              </span>
            ))}
          </button>
        ))}

        {chipsDrawn &&
          laid.chips.map((chip) => {
            const owner = plateById.get(chip.boxId);
            return (
              <button
                key={chip.id}
                ref={(element) => {
                  if (element === null) {
                    refs.current.delete(chip.id);
                  } else {
                    refs.current.set(chip.id, element);
                  }
                }}
                type="button"
                className={`${styles['chip']} ${chip.tier === 'probable' ? (styles['chipProbable'] ?? '') : (styles['chipCited'] ?? '')}`}
                style={{ left: chip.x, top: chip.y, width: chip.width, height: chip.height }}
                aria-describedby={`${plateIdBase}-c-${chip.id}`}
                title={chip.title}
                data-focus-id={chip.id}
                data-tier={chip.tier}
                data-owner={owner?.id}
                tabIndex={chip.id === current ? 0 : -1}
                onKeyDown={onKeyDown}
                onFocus={() => {
                  setRoving(chip.id);
                }}
                onClick={() => {
                  if (chip.claimIds.length > 0) {
                    onOpenEvidence(chip.claimIds, chip.title);
                  }
                }}
              >
                {chip.lines.map((line, index) => (
                  <span key={index} className={styles['chipLine']}>
                    {line}
                  </span>
                ))}
              </button>
            );
          })}

        {laid.notes.map((note) => (
          <span
            key={`note-${note.boxId}`}
            className={styles['railNote']}
            style={{ left: note.x, top: note.y }}
          >
            {note.text}
          </span>
        ))}

        {laid.boxes.map((box) => (
          <span
            key={`described-${box.id}`}
            id={`${plateIdBase}-d-${box.id}`}
            className={styles['srOnly']}
          >
            {boxDescription(box)}
            {box.noteHidden && box.railNote !== null ? ` ${box.railNote}.` : ''}
          </span>
        ))}
        {chipsDrawn &&
          laid.chips.map((chip) => (
            <span
              key={`chip-d-${chip.id}`}
              id={`${plateIdBase}-c-${chip.id}`}
              className={styles['srOnly']}
            >
              {chipDescription(chip)}
            </span>
          ))}
      </div>
    </div>
  );
}
