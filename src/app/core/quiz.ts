import { Injectable, computed, inject, signal } from '@angular/core';
import { CaseStudy, DOMAINS, Question } from '../data/schema';
import { ExamPart, earnedPoints, examParts, maxPoints } from './exam';
import { MockHistory } from './mock-history';
import { Progress } from './progress';
import { QuestionBank } from './question-bank';
import { readSession, writeSession } from './session-store';
import {
  Answer,
  QuizConfig,
  domainOf,
  initialAnswer,
  isAnswered,
  isCorrect,
  pickQuestions,
  shuffleOptions,
} from './quiz-logic';

export interface Session {
  config: QuizConfig;
  questions: Question[];
  answers: (Answer | null)[];
  /** Practice mode: answer already checked (feedback shown and recorded). */
  checked: boolean[];
  current: number;
  /** Exam parts; practice has one. */
  parts: ExamPart[];
  part: number;
  /** Marked for review. */
  flagged: boolean[];
  /** Answered by the learner. Ordering questions start filled in, so their answer alone says nothing. */
  touched: boolean[];
  /** Milliseconds spent on each question so far. */
  times: number[];
  /** When the current question was opened. */
  enteredAt: number;
  startedAt: number;
  deadline: number | null;
  finishedAt: number | null;
}

export interface QuizResult {
  mode: QuizConfig['mode'];
  total: number;
  correct: number;
  /** Points with partial credit. */
  points: number;
  maxPoints: number;
  /** Share of the points scaled to 1000; the real exam uses a non-linear scale. */
  score: number;
  passed: boolean;
  durationMs: number;
  byDomain: { id: number; name: string; total: number; correct: number }[];
  items: {
    q: Question;
    answer: Answer | null;
    correct: boolean;
    points: number;
    maxPoints: number;
    ms: number;
  }[];
}

/** The real exam allows roughly 100 minutes for about 50 questions. */
const SECONDS_PER_QUESTION = 120;
export const PASS_MARK = 700;

/** Adds the time since the current question was opened to that question. */
function withTime(s: Session, now = Date.now()): Session {
  const spent = Math.max(0, now - s.enteredAt);
  return { ...s, enteredAt: now, times: s.times.map((t, i) => (i === s.current ? t + spent : t)) };
}

/** For every question whether it has a complete answer from the learner. */
export function answeredList(s: Session): boolean[] {
  return s.questions.map((q, i) => isAnswered(q, s.answers[i]) && (q.type !== 'order' || s.touched[i]));
}

@Injectable({ providedIn: 'root' })
export class QuizService {
  private readonly bank = inject(QuestionBank);
  private readonly progress = inject(Progress);
  private readonly mocks = inject(MockHistory);
  private readonly saved = readSession();
  private readonly state = signal<Session | null>(this.saved?.session ?? null);
  private readonly caseStudies = signal<Record<string, CaseStudy>>(this.saved?.cases ?? {});

  readonly session = this.state.asReadonly();
  /** Case study texts for the questions in the current session. */
  readonly cases = this.caseStudies.asReadonly();

  /** A quiz that was started but not finished; it survives a page refresh. */
  readonly unfinished = computed(() => {
    const s = this.state();
    return s && s.finishedAt === null ? s : null;
  });

  readonly result = computed<QuizResult | null>(() => {
    const s = this.state();
    if (!s || s.finishedAt === null) return null;
    const items = s.questions.map((q, i) => ({
      q,
      answer: s.answers[i],
      correct: isCorrect(q, s.answers[i]),
      points: earnedPoints(q, s.answers[i]),
      maxPoints: maxPoints(q),
      ms: s.times[i],
    }));
    const correct = items.filter((i) => i.correct).length;
    const points = items.reduce((sum, i) => sum + i.points, 0);
    const max = items.reduce((sum, i) => sum + i.maxPoints, 0);
    const score = Math.round((points / max) * 1000);
    const byDomain = DOMAINS.map((d) => {
      const inDomain = items.filter((i) => domainOf(i.q) === d.id);
      return {
        id: d.id,
        name: d.name,
        total: inDomain.length,
        correct: inDomain.filter((i) => i.correct).length,
      };
    }).filter((d) => d.total > 0);
    return {
      mode: s.config.mode,
      total: items.length,
      correct,
      points,
      maxPoints: max,
      score,
      passed: score >= PASS_MARK,
      durationMs: s.finishedAt - s.startedAt,
      byDomain,
      items,
    };
  });

  /** Builds a new session. Resolves to the number of questions selected (0 = none matched). */
  async start(config: QuizConfig): Promise<number> {
    const [pool, cases] = await Promise.all([
      this.bank.domains(config.domains),
      this.bank.cases(),
    ]);
    const questions = pickQuestions(
      pool,
      config,
      new Set(this.progress.mistakeIds()),
      Math.random,
      new Set(Object.keys(this.progress.stats())),
    ).map((q) => shuffleOptions(q));
    if (!questions.length) return 0;
    const used = new Set(questions.map((q) => q.caseId));
    this.caseStudies.set(Object.fromEntries(Object.entries(cases).filter(([id]) => used.has(id))));
    const now = Date.now();
    this.state.set({
      config,
      questions,
      answers: questions.map((q) => initialAnswer(q)),
      checked: questions.map(() => false),
      current: 0,
      parts:
        config.mode === 'exam'
          ? examParts(questions)
          : [{ kind: 'main', start: 0, end: questions.length }],
      part: 0,
      flagged: questions.map(() => false),
      touched: questions.map(() => false),
      times: questions.map(() => 0),
      enteredAt: now,
      startedAt: now,
      deadline:
        config.mode === 'exam' && config.timed
          ? now + questions.length * SECONDS_PER_QUESTION * 1000
          : null,
      finishedAt: null,
    });
    this.save();
    return questions.length;
  }

  answer(value: Answer): void {
    this.patch((s) =>
      s.checked[s.current]
        ? s
        : {
            ...s,
            answers: s.answers.map((a, i) => (i === s.current ? value : a)),
            touched: s.touched.map((t, i) => t || i === s.current),
          },
    );
  }

  goTo(index: number): void {
    this.patch((s) => {
      const part = s.parts[s.part];
      let next = Math.min(Math.max(index, part.start), part.end - 1);
      // In a series there is no way back.
      if (part.kind === 'series') next = Math.max(next, s.current);
      return { ...withTime(s), current: next };
    });
  }

  /** Closes the current exam part for good and opens the next one. */
  nextPart(): void {
    this.patch((s) => {
      const next = s.parts[s.part + 1];
      return next ? { ...withTime(s), part: s.part + 1, current: next.start } : s;
    });
  }

  /** Marks the current question for review, or removes the mark. */
  toggleFlag(): void {
    this.patch((s) => ({
      ...s,
      flagged: s.flagged.map((f, i) => (i === s.current ? !f : f)),
    }));
  }

  /** Practice mode: reveal the answer for the current question and record the attempt. */
  check(): void {
    const s = this.state();
    if (!s || s.finishedAt !== null || s.checked[s.current]) return;
    const q = s.questions[s.current];
    const a = s.answers[s.current];
    if (!answeredList(s)[s.current]) return;
    this.progress.record([{ q, correct: isCorrect(q, a) }]);
    this.patch((cur) => ({
      ...cur,
      checked: cur.checked.map((c, i) => (i === cur.current ? true : c)),
    }));
  }

  finish(): void {
    const s = this.state();
    if (!s || s.finishedAt !== null) return;
    const answered = answeredList(s);
    const unrecorded = s.questions
      .map((q, i) => ({ q, a: s.answers[i], i }))
      .filter((x) => !s.checked[x.i] && (s.config.mode === 'exam' || answered[x.i]));
    this.progress.record(unrecorded.map((x) => ({ q: x.q, correct: isCorrect(x.q, x.a) })));
    // When the time ran out while the page was closed, the exam ended at the deadline.
    const finishedAt = Math.min(Date.now(), s.deadline ?? Infinity);
    this.patch((cur) => ({ ...withTime(cur, finishedAt), finishedAt }));
    // An exam that was mostly skipped says nothing about the learner.
    if (s.config.mode === 'exam' && answered.filter(Boolean).length * 2 >= s.questions.length) {
      const r = this.result();
      if (r) {
        this.mocks.add({ t: finishedAt, total: r.total, correct: r.correct, score: r.points / r.maxPoints });
      }
    }
  }

  private patch(fn: (s: Session) => Session): void {
    this.state.update((s) => (s ? fn(s) : s));
    this.save();
  }

  private save(): void {
    const session = this.state();
    if (session) writeSession({ session, cases: this.caseStudies() });
  }
}
