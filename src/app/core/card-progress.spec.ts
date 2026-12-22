import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import cardsJson from '../data/cards.json';
import { BackupService, parseBackup } from './backup';
import { CardProgress } from './card-progress';
import { AGAIN_DELAY, DAY } from './srs';
import { StudyProgress } from './study-progress';

describe('CardProgress', () => {
  let cards: CardProgress;
  const visit = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    return TestBed.inject(CardProgress);
  };

  beforeEach(() => {
    localStorage.clear();
    cards = visit();
  });
  afterEach(() => localStorage.clear());

  it('schedules rated cards and remembers them on the next visit', () => {
    cards.rate('C1.1-01', 'good', 1000);
    cards.rate('C1.1-02', 'again', 1000);
    expect(cards.dueIds(1000)).toEqual([]);
    expect(cards.dueIds(1000 + AGAIN_DELAY)).toEqual(['C1.1-02']);
    expect(cards.dueIds(1000 + DAY).sort()).toEqual(['C1.1-01', 'C1.1-02']);
    expect([...cards.knownIds()]).toEqual(['C1.1-01']);

    expect(visit().snapshot()).toEqual(cards.snapshot());
  });

  it('does not count as exam flashcards', () => {
    cards.rate('C1.1-01', 'again', 0);
    expect(TestBed.inject(StudyProgress).dueCount(DAY)).toBe(0);
  });

  it('is part of the backup, ignores invalid entries, and old backups still work', () => {
    cards.rate('C5.4-11', 'good', 1000);
    const before = cards.snapshot();
    const backups = TestBed.inject(BackupService);
    const file = JSON.parse(JSON.stringify(backups.create()));
    file.cards['D1-001'] = { due: 1, ivl: 1, reps: 1 };
    file.cards['C1.1-01'] = { due: 'x', ivl: 1, reps: 1 };
    file.cards['C1.1-02'] = null;
    cards.restore({});
    backups.restore(parseBackup(JSON.stringify(file))!);
    expect(cards.snapshot()).toEqual(before);

    delete file.cards;
    backups.restore(parseBackup(JSON.stringify(file))!);
    expect(cards.snapshot()).toEqual(before);
  });

  it('accepts the id of every card', () => {
    const ids = Object.values(cardsJson).flat().map((c) => c.id);
    for (const id of ids) cards.rate(id, 'good', 0);
    expect(cards.knownIds().size).toBe(ids.length);
  });
});
