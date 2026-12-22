import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Plan, TaskProgress } from '../../core/plan';
import { PRACTICE_ASSESSMENT } from '../../core/plan-logic';
import { SECTIONS } from '../../core/sections';
import { Language } from '../../i18n/language';

/** Days until the exam and today's tasks. */
@Component({
  selector: 'app-today-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @let tp = t().plan;
    <section class="card">
      <header>
        <h2>{{ tp.todayTitle }}</h2>
        @if (plan.ready()) {
          <strong>{{ tp.daysLeft(plan.daysLeft()) }}</strong>
        }
      </header>
      @if (failed()) {
        <p class="muted">{{ t().loadError.text }}</p>
      } @else if (!plan.ready()) {
        <p class="muted"><span class="spinner" aria-hidden="true"></span> {{ tp.loading }}</p>
      } @else {
        <p class="muted">{{ tp.phases[plan.phase()] }}</p>
        @if (plan.phase() === 'learn' || plan.phase() === 'review') {
          <p class="muted">{{ tp.started(plan.sectionsStarted(), plan.sectionsTotal) }}</p>
        }
        <ul>
          @for (x of rows(); track $index) {
            <li [class.done]="x.complete">
              <span class="mark" aria-hidden="true">{{ x.complete ? '✓' : '○' }}</span>
              <a [routerLink]="x.path" [queryParams]="x.params">{{ x.label }}</a>
              @if (x.target > 0) {
                <span class="muted">{{ x.done }}/{{ x.target }}</span>
              }
              @if (x.notes) {
                <a class="notes" routerLink="/notes" [queryParams]="{ s: x.notes }" [attr.aria-label]="t().nav.notes + ' ' + x.notes">
                  {{ t().nav.notes }}
                </a>
              }
              @if (x.complete) {
                <span class="sr-only">{{ tp.done }}</span>
              }
            </li>
          }
        </ul>
        @if (allDone()) {
          <p>{{ tp.allDone }}</p>
        }
        @if (plan.phase() === 'review') {
          <p>
            <a [href]="practiceAssessment" target="_blank" rel="noopener">{{ tp.officialOpen }}</a>
          </p>
        }
      }
      <ng-content />
    </section>
  `,
  styles: `
    header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      flex-wrap: wrap;
    }
    h2,
    p {
      margin: 0 0 8px;
    }
    ul {
      list-style: none;
      margin: 0 0 8px;
      padding: 0;
      display: grid;
      gap: 6px;
    }
    li {
      display: flex;
      gap: 8px;
      align-items: baseline;
    }
    .notes {
      font-size: 0.85rem;
    }
    li.done a:not(.notes) {
      text-decoration: line-through;
      color: var(--muted);
    }
    li.done .mark {
      color: var(--ok);
      font-weight: 700;
    }
  `,
})
export class TodayCard {
  protected readonly plan = inject(Plan);
  private readonly language = inject(Language);
  protected readonly t = this.language.t;
  protected readonly failed = signal(false);
  protected readonly practiceAssessment = PRACTICE_ASSESSMENT;

  protected readonly rows = computed(() => this.plan.tasks().map((x) => this.row(x)));
  protected readonly allDone = computed(() => {
    const rows = this.rows().filter((r) => r.target > 0);
    return rows.length > 0 && rows.every((r) => r.complete);
  });

  constructor() {
    afterNextRender(() => {
      this.plan.load().catch(() => this.failed.set(true));
    });
  }

  private row({ task, done, target }: TaskProgress) {
    const tp = this.t().plan;
    const base = { done, target, complete: target > 0 && done >= target, notes: '' };
    switch (task.kind) {
      case 'section':
        return {
          ...base,
          label: tp.taskSection(task.target, this.nameOf(task.section)),
          path: '/practice',
          params: { domain: Number(task.section.charAt(0)), section: task.section, count: task.target },
          notes: task.section,
        };
      case 'quick':
        return { ...base, label: tp.taskQuick(task.target), path: '/cards', params: { s: 'due' } };
      case 'deck':
        return {
          ...base,
          label: tp.taskDeck(task.ids.length, this.nameOf(task.section)),
          path: '/cards',
          params: { s: task.section },
        };
      case 'cards':
        return { ...base, label: tp.taskCards(task.target), path: '/study', params: { s: 'all', f: 'due', m: 'cards' } };
      case 'mistakes':
        return { ...base, label: tp.taskMistakes(task.ids.length), path: '/practice', params: { mistakes: 1 } };
      case 'mock':
        return { ...base, label: tp.taskMock(task.target), path: '/mock', params: { count: task.target } };
      case 'cheat':
        return { ...base, label: tp.taskCheat, path: '/cheat-sheet', params: {} };
    }
  }

  private nameOf(section: string): string {
    const s = SECTIONS.find((x) => x.id === section);
    return s ? `${s.id} ${this.language.isRoman() ? s.ro : s.en}` : section;
  }
}
