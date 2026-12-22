import { Routes } from '@angular/router';

const setup = () => import('./features/setup/setup').then((m) => m.Setup);

export const routes: Routes = [
  {
    path: '',
    title: 'AZ-104 Prep',
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'study',
    title: 'Study · AZ-104 Prep',
    loadComponent: () => import('./features/study/study').then((m) => m.Study),
  },
  {
    path: 'notes',
    title: 'Notes · AZ-104 Prep',
    loadComponent: () => import('./features/notes/notes').then((m) => m.Notes),
  },
  {
    path: 'cards',
    title: 'Quick cards · AZ-104 Prep',
    loadComponent: () => import('./features/cards/cards').then((m) => m.Cards),
  },
  {
    path: 'plan',
    title: 'Plan · AZ-104 Prep',
    loadComponent: () => import('./features/plan/plan').then((m) => m.Plan),
  },
  {
    path: 'labs',
    title: 'Labs · AZ-104 Prep',
    loadComponent: () => import('./features/labs/labs').then((m) => m.Labs),
  },
  {
    path: 'cheat-sheet',
    title: 'Cheat sheet · AZ-104 Prep',
    loadComponent: () => import('./features/cheatsheet/cheatsheet').then((m) => m.Cheatsheet),
  },
  { path: 'practice', title: 'Practice · AZ-104 Prep', loadComponent: setup, data: { mode: 'practice' } },
  { path: 'mock', title: 'Mock exam · AZ-104 Prep', loadComponent: setup, data: { mode: 'exam' } },
  {
    path: 'quiz',
    title: 'Quiz · AZ-104 Prep',
    loadComponent: () => import('./features/quiz/quiz').then((m) => m.Quiz),
  },
  {
    path: 'results',
    title: 'Results · AZ-104 Prep',
    loadComponent: () => import('./features/results/results').then((m) => m.Results),
  },
  {
    path: 'weak-areas',
    title: 'Weak areas · AZ-104 Prep',
    loadComponent: () => import('./features/weak-areas/weak-areas').then((m) => m.WeakAreas),
  },
  { path: '**', redirectTo: '' },
];
