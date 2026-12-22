import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Busy } from '../../core/busy';
import { CardProgress } from '../../core/card-progress';
import { withRetry } from '../../core/retry';
import { SECTIONS } from '../../core/sections';
import { registerShortcuts } from '../../core/shortcuts';
import { Rating, nextInterval } from '../../core/srs';
import { DOMAINS } from '../../data/schema';
import { Language } from '../../i18n/language';
import { FullScreenButton } from '../../shared/full-screen-button';
import { LoadError } from '../../shared/load-error';
import { Loader } from '../../shared/loader';
import { RichText } from '../../shared/rich-text';

/** One fact: front and back in [English, Roman Urdu]. */
interface QuickCard {
  id: string;
  f: [string, string];
  b: [string, string];
}

/** Decks that aren't a section. */
const MIXED = 'all';
const DUE = 'due';

export function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

@Component({
  selector: 'app-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RichText, FullScreenButton, Loader, LoadError],
  templateUrl: './cards.html',
  styleUrl: './cards.css',
})
export class Cards {
  /** Optional ?s=4.3 query parameter: a section, "due" or "all". Without it the page lists the decks. */
  readonly s = input<string>();

  private readonly progress = inject(CardProgress);
  private readonly language = inject(Language);
  private readonly busy = inject(Busy);

  protected readonly t = this.language.t;
  protected readonly isRoman = this.language.isRoman;
  private readonly lang = computed(() => (this.isRoman() ? 1 : 0));

  /** The cards of every section; null while loading. */
  private readonly bySection = signal<Record<string, QuickCard[]> | null>(null);
  protected readonly loaded = computed(() => this.bySection() !== null);
  protected readonly failed = signal(false);
  private readonly now = signal(Date.now());

  private readonly byId = computed(() => {
    const map = new Map<string, { card: QuickCard; section: string }>();
    for (const [section, cards] of Object.entries(this.bySection() ?? {})) {
      for (const card of cards) map.set(card.id, { card, section });
    }
    return map;
  });
  protected readonly total = computed(() => this.byId().size);
  protected readonly dueCount = computed(() => this.dueIds().length);

  protected readonly domains = computed(() => {
    const known = this.progress.knownIds();
    return DOMAINS.map((d) => ({
      id: d.id,
      decks: SECTIONS.filter((x) => x.domain === d.id).map((x) => {
        const cards = this.bySection()?.[x.id] ?? [];
        return {
          id: x.id,
          name: this.nameOf(x.id),
          known: cards.filter((c) => known.has(c.id)).length,
          total: cards.length,
        };
      }),
    }));
  });

  protected readonly deck = computed(() => {
    const s = this.s();
    return s === MIXED || s === DUE || SECTIONS.some((x) => x.id === s) ? (s as string) : null;
  });
  /** The section of the deck, or null for the mixed decks. */
  protected readonly section = computed(() => SECTIONS.find((x) => x.id === this.deck()) ?? null);
  protected readonly title = computed(() => {
    const tc = this.t().cards;
    const deck = this.deck();
    return deck === MIXED ? tc.mixed : deck === DUE ? tc.due : deck ? `${deck} ${this.nameOf(deck)}` : tc.title;
  });
  protected readonly nextDeck = computed(() => {
    const section = this.section();
    return section ? (SECTIONS[SECTIONS.indexOf(section) + 1]?.id ?? null) : null;
  });

  private readonly source = computed(() => ({ deck: this.deck(), cards: this.byId() }));
  protected readonly queue = linkedSignal({
    source: this.source,
    computation: () => untracked(() => this.deckIds()),
  });
  protected readonly pos = linkedSignal({ source: this.source, computation: () => 0 });
  /** A new object for every turn, so that the next card starts as a new element with its front up. */
  protected readonly turns = computed(() => {
    const id = this.queue()[this.pos()];
    return id ? [{ id }] : [];
  });
  protected readonly flipped = linkedSignal({ source: this.turns, computation: () => false });

  protected readonly current = computed(() => {
    const hit = this.byId().get(this.turns()[0]?.id ?? '');
    if (!hit) return null;
    const { card, section } = hit;
    return {
      id: card.id,
      section,
      name: this.nameOf(section),
      front: card.f[this.lang()],
      back: card.b[this.lang()],
    };
  });

  protected readonly ratings = computed(() => {
    const ts = this.t().study;
    const state = this.progress.card(this.current()?.id ?? '');
    return (['again', 'hard', 'good'] as const).map((value, i) => {
      const days = nextInterval(state, value);
      return { value, key: `${i + 1}`, label: ts[value], when: days === 0 ? ts.inMinutes(10) : ts.inDays(days) };
    });
  });

  constructor() {
    registerShortcuts(
      () => this.t().cards.title,
      () => {
        const tk = this.t().keys;
        const open = () => !!this.current();
        return !this.deck()
          ? []
          : [
              { keys: ['Space', 'Enter'], label: tk.flip, run: () => this.flip(), when: open },
              ...this.ratings().map((r) => ({
                keys: [r.key],
                label: r.label,
                run: () => this.rate(r.value),
                when: () => open() && this.flipped(),
              })),
              { keys: ['ArrowRight'], label: tk.nextCard, run: () => this.step(1), when: open },
              { keys: ['ArrowLeft'], label: tk.prevCard, run: () => this.step(-1), when: () => this.pos() > 0 },
              { keys: ['s'], label: tk.shuffle, run: () => this.shuffle(), when: () => this.queue().length > 1 },
              { keys: ['r'], label: this.t().study.restart, run: () => this.restart() },
            ];
      },
    );
    afterNextRender(async () => {
      const download = withRetry(() => import('../../data/cards.json'));
      this.busy.track(download);
      try {
        this.bySection.set((await download).default as unknown as Record<string, QuickCard[]>);
      } catch {
        this.failed.set(true);
      }
    });
  }

  protected flip(): void {
    this.flipped.update((on) => !on);
  }

  protected step(delta: 1 | -1): void {
    this.pos.update((p) => Math.min(this.queue().length, Math.max(0, p + delta)));
  }

  protected rate(rating: Rating): void {
    const id = this.current()?.id;
    if (!id) return;
    this.progress.rate(id, rating);
    if (rating === 'again') this.queue.update((q) => [...q, id]);
    this.pos.update((p) => p + 1);
    this.now.set(Date.now());
  }

  protected shuffle(): void {
    this.queue.update(shuffled);
    this.pos.set(0);
  }

  protected restart(): void {
    this.now.set(Date.now());
    this.queue.set(this.deckIds());
    this.pos.set(0);
  }

  private swipeStart: { x: number; y: number } | null = null;

  protected touchStart(event: TouchEvent): void {
    const t = event.changedTouches[0];
    const scrolls = event.target instanceof Element && event.target.closest('.scroll');
    this.swipeStart = event.touches.length === 1 && !scrolls ? { x: t.clientX, y: t.clientY } : null;
  }

  /** A swipe to the left shows the next card, to the right the previous one. */
  protected touchEnd(event: TouchEvent): void {
    const start = this.swipeStart;
    this.swipeStart = null;
    if (!start) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - start.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(t.clientY - start.y)) this.step(dx < 0 ? 1 : -1);
  }

  private dueIds(): string[] {
    return this.progress.dueIds(this.now()).filter((id) => this.byId().has(id));
  }

  private deckIds(): string[] {
    const deck = this.deck();
    if (deck === DUE) return shuffled(this.dueIds());
    if (deck === MIXED) return shuffled([...this.byId().keys()]);
    return (this.bySection()?.[deck ?? ''] ?? []).map((c) => c.id);
  }

  private nameOf(section: string): string {
    const x = SECTIONS.find((y) => y.id === section);
    return x ? (this.isRoman() ? x.ro : x.en) : '';
  }
}
