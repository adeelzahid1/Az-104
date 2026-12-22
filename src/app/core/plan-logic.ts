import { Evidence, estimate } from './readiness';

export interface SectionState {
  id: string;
  /** Share of the exam this section stands for. */
  weight: number;
  /** Questions in the bank. */
  size: number;
  evidence: Evidence | undefined;
  /** Quick cards of this section that were never rated. */
  newCards: string[];
}

export type Task =
  | { kind: 'section'; section: string; target: number }
  /** As many of the due quick cards as fit; any of them counts, because the page shows them mixed. */
  | { kind: 'quick'; ids: string[]; target: number }
  /** New quick cards of a section. */
  | { kind: 'deck'; section: string; ids: string[] }
  | { kind: 'cards'; target: number }
  | { kind: 'mistakes'; ids: string[] }
  | { kind: 'mock'; target: number }
  | { kind: 'cheat' };

export type Phase = 'learn' | 'review' | 'light' | 'exam' | 'past';

/** Microsoft's own free practice test for AZ-104. It opens on AI Skills Navigator. */
export const PRACTICE_ASSESSMENT = 'https://aka.ms/AZ104-PA';

export type Minutes = 30 | 60 | 90;

export interface PlanInput {
  daysLeft: number;
  minutes: Minutes;
  sections: SectionState[];
  /** Exam flashcards that are due. */
  due: number;
  /** Quick cards that are due. */
  quickIds: string[];
  mistakeIds: string[];
  /** Days since the last mock exam, or null when there was none. */
  lastMockDays: number | null;
}

const MIN_PER_QUESTION = 2;
const MIN_PER_CARD = 0.5;
const MIN_PER_QUICK = 0.25;
const MIN_PER_MISTAKE = 1.5;
const SIZES = [20, 10, 5];
/** Share of the day for flashcards, quick cards and earlier mistakes. */
const SHARES = {
  learn: { cards: 0.25, quick: 0.1, mistakes: 0.2 },
  review: { cards: 0.3, quick: 0.1, mistakes: 0.3 },
  light: { cards: 0.3, quick: 0.1, mistakes: 0.4 },
};
/** Answered questions at which a section counts as covered. */
const COVERED = 30;

/** Local calendar day as yyyy-mm-dd. */
export function dayKey(time: number): string {
  const d = new Date(time);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Midnight (local) at the start of a yyyy-mm-dd day. */
export function dayStart(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** Whole calendar days from one day to another; rounding absorbs daylight saving changes. */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayStart(to) - dayStart(from)) / 86_400_000);
}

export function phaseOf(daysLeft: number): Phase {
  if (daysLeft < 0) return 'past';
  if (daysLeft === 0) return 'exam';
  if (daysLeft <= 2) return 'light';
  return daysLeft <= 14 ? 'review' : 'learn';
}

/** How much a section needs work: exam weight times what is still missing. */
export function priority(s: SectionState): number {
  const coverage = Math.min(1, (s.evidence?.n ?? 0) / Math.min(COVERED, Math.max(1, s.size)));
  return s.weight * (1 - estimate(s.evidence) * coverage);
}

/** Today's work, within the minutes available. */
export function buildTasks(input: PlanInput): Task[] {
  const { minutes, sections, due, quickIds, mistakeIds, lastMockDays } = input;
  const phase = phaseOf(input.daysLeft);
  if (phase === 'past') return [];
  if (phase === 'exam') return [{ kind: 'cheat' }];

  const share = SHARES[phase];
  const tasks: Task[] = [];
  let left: number = minutes;
  const quick = Math.min(quickIds.length, Math.floor((minutes * share.quick) / MIN_PER_QUICK));
  if (quick) tasks.push({ kind: 'quick', ids: quickIds, target: quick });
  left -= quick * MIN_PER_QUICK;

  const cards = Math.min(due, Math.floor((minutes * share.cards) / MIN_PER_CARD));
  if (cards) tasks.push({ kind: 'cards', target: cards });
  left -= cards * MIN_PER_CARD;

  const mistakes = mistakeIds.slice(0, Math.floor((minutes * share.mistakes) / MIN_PER_MISTAKE));
  if (phase === 'light') {
    if (mistakes.length) tasks.push({ kind: 'mistakes', ids: mistakes });
    return [...tasks, { kind: 'cheat' }];
  }

  const everyDays = phase === 'learn' ? 7 : 3;
  if (lastMockDays === null || lastMockDays >= everyDays) {
    return [...tasks, { kind: 'mock', target: minutes >= 90 ? 40 : 20 }];
  }

  if (mistakes.length) tasks.push({ kind: 'mistakes', ids: mistakes });
  left -= mistakes.length * MIN_PER_MISTAKE;

  // Also in the last two weeks a section without answers can come up: it would be missing in the exam.
  const wanted = phase === 'review' ? 1 : minutes / 30;
  // One section per domain first, so that a day isn't all about the same topic.
  const ranked = [...sections].sort((a, b) => priority(b) - priority(a));
  const domain = (s: SectionState) => s.id.charAt(0);
  const best = ranked.filter((s, i) => ranked.findIndex((x) => domain(x) === domain(s)) === i);
  const chosen = [...best, ...ranked.filter((s) => !best.includes(s))].slice(0, wanted);

  // New quick cards for one section a day, when the questions still fit.
  const fresh = chosen.find((s) => s.newCards.length);
  if (fresh && left - fresh.newCards.length * MIN_PER_QUICK >= wanted * SIZES[SIZES.length - 1] * MIN_PER_QUESTION) {
    tasks.push({ kind: 'deck', section: fresh.id, ids: fresh.newCards });
    left -= fresh.newCards.length * MIN_PER_QUICK;
  }
  const per = SIZES.find((n) => n * MIN_PER_QUESTION <= left / wanted) ?? 5;
  return [
    ...tasks,
    ...chosen.map((s): Task => ({ kind: 'section', section: s.id, target: Math.min(per, s.size) })),
  ];
}
