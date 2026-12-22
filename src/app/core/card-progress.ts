import { Injectable, computed, signal } from '@angular/core';
import { AGAIN_DELAY, CardState, DAY, Rating, isDue, schedule } from './srs';

/** Schedule of every quick card that was rated, by card id. */
type CardsState = Record<string, CardState>;

const STORAGE_KEY = 'az104-cards-v1';

function clean(value: unknown): CardsState {
  const out: CardsState = {};
  if (typeof value !== 'object' || value === null) return out;
  for (const [id, card] of Object.entries(value as Record<string, Partial<CardState> | null>)) {
    if (!/^C[1-5]\.\d-\d{2}$/.test(id) || !card) continue;
    const { due, ivl, reps } = card;
    if ([due, ivl, reps].every((n) => Number.isFinite(n))) out[id] = { due: due!, ivl: ivl!, reps: reps! };
  }
  return out;
}

function readStorage(): CardsState {
  try {
    if (typeof localStorage === 'undefined') return {};
    return clean(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/**
 * Progress with the quick cards, saved in this browser. Apart from StudyProgress, because the plan
 * and the dashboard count the cards there as exam questions.
 */
@Injectable({ providedIn: 'root' })
export class CardProgress {
  private readonly state = signal(readStorage());

  /** Cards whose last rating was Hard or Good. */
  readonly knownIds = computed(() => new Set(Object.keys(this.state()).filter((id) => this.state()[id].ivl > 0)));

  card(id: string): CardState | undefined {
    return this.state()[id];
  }

  dueIds(now: number): string[] {
    return Object.keys(this.state()).filter((id) => isDue(this.state()[id], now));
  }

  /** When the card was last rated, or 0 when it never was. */
  ratedAt(id: string): number {
    const c = this.state()[id];
    return c ? c.due - (c.ivl === 0 ? AGAIN_DELAY : c.ivl * DAY) : 0;
  }

  rate(id: string, rating: Rating, now = Date.now()): void {
    this.restore({ ...this.state(), [id]: schedule(this.state()[id], rating, now) });
  }

  snapshot(): CardsState {
    return this.state();
  }

  /** Replaces all progress, leaving out entries that aren't valid. */
  restore(value: unknown): void {
    const next = clean(value);
    this.state.set(next);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable: progress lasts for this visit only.
    }
  }
}
