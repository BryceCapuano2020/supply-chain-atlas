import type { Rect } from './labels';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface LabelDomClasses {
  label: string;
  labelActive: string;
  name: string;
  detail: string;
  leader: string;
  exit: string;
}

/** A label as the DOM shows it: the name, and a second line when there is one. */
export interface LabelText {
  name: string;
  detail: string | null;
  active: boolean;
}

interface LabelEntry {
  element: HTMLSpanElement;
  text: LabelText | null;
  width: number;
  height: number;
  placed: string;
}

/**
 * The text layer of the globe: one absolutely positioned element per label, the leader ticks, and
 * the exit tag. Text is real DOM, so it stays crisp at any density and can be selected. Positions are
 * written as transforms, and only when they change, so a frame that moves nothing writes nothing.
 */
export class LabelDom {
  private readonly labels = new Map<string, LabelEntry>();
  private readonly leaders = new Map<string, SVGLineElement>();
  private exitText = '';
  private exitPlaced = '';

  constructor(
    private readonly host: HTMLElement,
    private readonly leaderHost: SVGSVGElement,
    private readonly exitTag: HTMLElement,
    private readonly classes: LabelDomClasses,
  ) {}

  /** Writes the text of a label when it changed, shows it, and returns its measured box. */
  measure(key: string, text: LabelText): { width: number; height: number } {
    const entry = this.entryFor(key);
    if (!sameText(entry.text, text)) {
      entry.text = text;
      entry.element.className = [this.classes.label, text.active ? this.classes.labelActive : '']
        .filter(Boolean)
        .join(' ');
      const name = document.createElement('span');
      name.className = this.classes.name;
      name.textContent = text.name;
      entry.element.replaceChildren(name);
      if (text.detail !== null) {
        const detail = document.createElement('span');
        detail.className = this.classes.detail;
        detail.textContent = text.detail;
        entry.element.append(detail);
      }
    }
    entry.element.style.display = '';
    entry.width = entry.element.offsetWidth;
    entry.height = entry.element.offsetHeight;
    return { width: entry.width, height: entry.height };
  }

  /** Moves a measured label to a top-left corner in px, and shows it. */
  place(key: string, left: number, top: number): void {
    const entry = this.entryFor(key);
    const transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    if (entry.placed !== transform) {
      entry.placed = transform;
      entry.element.style.transform = transform;
    }
    entry.element.style.display = '';
  }

  /** The leader tick from a displaced label's dot to the nearest point of the label. */
  leader(key: string, from: { x: number; y: number }, to: { x: number; y: number }): void {
    let line = this.leaders.get(key);
    if (line === undefined) {
      line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('class', this.classes.leader);
      this.leaderHost.append(line);
      this.leaders.set(key, line);
    }
    line.setAttribute('x1', from.x.toFixed(1));
    line.setAttribute('y1', from.y.toFixed(1));
    line.setAttribute('x2', to.x.toFixed(1));
    line.setAttribute('y2', to.y.toFixed(1));
    line.style.display = '';
  }

  /** Hides every label and every leader that is not in the given sets. */
  hideExcept(shown: ReadonlySet<string>, leaders: ReadonlySet<string>): void {
    for (const [key, entry] of this.labels) {
      if (!shown.has(key)) {
        entry.element.style.display = 'none';
      }
    }
    for (const [key, line] of this.leaders) {
      if (!leaders.has(key)) {
        line.style.display = 'none';
      }
    }
  }

  /** The exit tag's text, measured. Shown, so it has a size. */
  measureExit(text: string): { width: number; height: number } {
    if (this.exitText !== text) {
      this.exitText = text;
      this.exitTag.textContent = text;
    }
    this.exitTag.style.display = '';
    return { width: this.exitTag.offsetWidth, height: this.exitTag.offsetHeight };
  }

  placeExit(left: number, top: number): void {
    const transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    if (this.exitPlaced !== transform) {
      this.exitPlaced = transform;
      this.exitTag.style.transform = transform;
    }
    this.exitTag.style.display = '';
  }

  hideExit(): void {
    this.exitTag.style.display = 'none';
  }

  /** The rectangle a placed label covers, for the exit tag to keep clear of. */
  rectOf(key: string, left: number, top: number): Rect | null {
    const entry = this.labels.get(key);
    if (entry === undefined) {
      return null;
    }
    return { left, top, right: left + entry.width, bottom: top + entry.height };
  }

  private entryFor(key: string): LabelEntry {
    const existing = this.labels.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const element = document.createElement('span');
    element.setAttribute('aria-hidden', 'true');
    element.style.display = 'none';
    this.host.append(element);
    const entry: LabelEntry = { element, text: null, width: 0, height: 0, placed: '' };
    this.labels.set(key, entry);
    return entry;
  }
}

function sameText(a: LabelText | null, b: LabelText): boolean {
  return a !== null && a.name === b.name && a.detail === b.detail && a.active === b.active;
}
