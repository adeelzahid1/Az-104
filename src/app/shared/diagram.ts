import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import diagramsJson from '../data/diagrams.json';
import { Language } from '../i18n/language';
import { RichText } from './rich-text';

/** The same in both languages, or [English, Roman Urdu]. \n starts a new line; the first line is bold. */
type Text = string | [string, string];
/** Accent, good, bad or warning colour. Without a tone it is neutral. */
type Tone = 'a' | 'ok' | 'bad' | 'warn';

export interface DiagramData {
  w: number;
  h: number;
  /** Drawn in order, so a box around others comes first. Its text goes at the top. */
  boxes: { x: number; y: number; w: number; h: number; t: Text; c?: Tone; top?: boolean }[];
  /** Points x, y, x, y… with an arrow at the end, or at both ends. */
  lines?: { p: number[]; c?: Tone; both?: boolean; dash?: boolean }[];
  /** Loose text: x is the middle, or the start. */
  labels?: { x: number; y: number; t: Text; c?: Tone; start?: boolean; plain?: boolean }[];
}

const DIAGRAMS = diagramsJson as unknown as Record<string, DiagramData>;

const LINE = 17;
const HEAD = 10;

/** Arrowhead with its tip at (x, y), coming from (fromX, fromY). */
function head(x: number, y: number, fromX: number, fromY: number): string {
  const length = Math.hypot(x - fromX, y - fromY) || 1;
  const dx = (x - fromX) / length;
  const dy = (y - fromY) / length;
  const [bx, by] = [x - dx * HEAD, y - dy * HEAD];
  const half = HEAD / 2;
  return `${x},${y} ${bx - dy * half},${by + dx * half} ${bx + dy * half},${by - dx * half}`;
}

/** Everything to draw in one language (0 = English, 1 = Roman Urdu), with the position of each text line. */
export function toDrawing(data: DiagramData, lang: 0 | 1) {
  const split = (t: Text) => (typeof t === 'string' ? t : t[lang]).split('\n');
  const boxes = data.boxes.map((b) => {
    const lines = split(b.t);
    const first = b.top ? b.y + LINE + 2 : b.y + b.h / 2 - (lines.length * LINE) / 2 + 13;
    return {
      ...b,
      class: `box ${b.c ?? ''} ${b.top ? 'around' : ''}`,
      cx: b.x + b.w / 2,
      lines: lines.map((text, i) => ({ text, y: first + i * LINE })),
    };
  });
  const lines = (data.lines ?? []).map(({ p, c, both, dash }) => {
    const n = p.length;
    const heads = [head(p[n - 2], p[n - 1], p[n - 4], p[n - 3])];
    if (both) heads.push(head(p[0], p[1], p[2], p[3]));
    return { points: p.join(' '), heads, class: `line ${c ?? ''} ${dash ? 'dash' : ''}` };
  });
  const labels = (data.labels ?? []).map((l) => ({
    x: l.x,
    class: `label ${l.c ?? ''} ${l.start ? 'start' : ''} ${l.plain ? 'plain' : ''}`,
    lines: split(l.t).map((text, i) => ({ text, y: l.y + i * LINE })),
  }));
  const text = [...boxes, ...labels].map((x) => x.lines.map((l) => l.text).join(' ')).filter(Boolean).join('; ');
  return { box: `0 0 ${data.w} ${data.h}`, boxes, lines, labels, text };
}

/** A drawing from diagrams.json with a caption. It follows the language and the theme. */
@Component({
  selector: 'app-diagram',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RichText],
  template: `
    @if (drawing(); as d) {
      <figure>
        <div class="scroll">
          <svg [attr.viewBox]="d.box" role="img" [attr.aria-label]="'Diagram: ' + d.text">
            @for (b of d.boxes; track $index) {
              <rect [attr.class]="b.class" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx="8" />
              @for (l of b.lines; track $index) {
                <text [attr.x]="b.cx" [attr.y]="l.y" [class.strong]="$first">{{ l.text }}</text>
              }
            }
            @for (l of d.lines; track $index) {
              <g [attr.class]="l.class">
                <polyline [attr.points]="l.points" />
                @for (h of l.heads; track $index) {
                  <polygon [attr.points]="h" />
                }
              </g>
            }
            @for (l of d.labels; track $index) {
              <g [attr.class]="l.class">
                @for (x of l.lines; track $index) {
                  <text [attr.x]="l.x" [attr.y]="x.y" [class.strong]="$first">{{ x.text }}</text>
                }
              </g>
            }
          </svg>
        </div>
        <figcaption><app-rich-text [text]="caption()" /></figcaption>
      </figure>
    }
  `,
  styles: `
    figure {
      max-width: 780px;
      margin: 18px 0;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      break-inside: avoid;
    }
    .scroll {
      overflow-x: auto;
    }
    svg {
      display: block;
      width: 100%;
      min-width: 540px;
      height: auto;
    }
    figcaption {
      margin-top: 10px;
      font-size: 0.95rem;
      line-height: 1.55;
    }
    text {
      fill: var(--text);
      font-size: 13px;
      text-anchor: middle;
    }
    .strong {
      font-size: 14px;
      font-weight: 700;
    }
    .start text {
      text-anchor: start;
    }
    .plain text {
      font-size: 13px;
      font-weight: 400;
    }
    .box {
      fill: var(--surface);
      stroke: var(--muted);
      stroke-width: 1.5;
    }
    .box.around {
      fill: var(--surface-2);
      stroke: var(--border);
    }
    .box.a {
      fill: var(--accent-soft);
      stroke: var(--accent);
    }
    .box.ok {
      fill: var(--ok-soft);
      stroke: var(--ok);
    }
    .box.bad {
      fill: var(--bad-soft);
      stroke: var(--bad);
    }
    .box.warn {
      fill: var(--warn-soft);
      stroke: var(--warn);
    }
    .line {
      color: var(--muted);
    }
    .line.a {
      color: var(--accent);
    }
    .line.ok {
      color: var(--ok);
    }
    .line.bad {
      color: var(--bad);
    }
    .line.warn {
      color: var(--warn);
    }
    polyline {
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
    }
    .dash polyline {
      stroke-dasharray: 6 5;
    }
    polygon {
      fill: currentColor;
    }
    .label.a text {
      fill: var(--accent);
    }
    .label.ok text {
      fill: var(--ok);
    }
    .label.bad text {
      fill: var(--bad);
    }
    .label.warn text {
      fill: var(--warn);
    }
    @media print {
      svg {
        min-width: 0;
      }
    }
  `,
})
export class Diagram {
  /** Key in diagrams.json. */
  readonly id = input.required<string>();
  readonly caption = input.required<string>();

  private readonly isRoman = inject(Language).isRoman;
  protected readonly drawing = computed(() => {
    const data = DIAGRAMS[this.id()];
    return data ? toDrawing(data, this.isRoman() ? 1 : 0) : null;
  });
}
