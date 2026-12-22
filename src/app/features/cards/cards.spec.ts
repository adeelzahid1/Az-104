import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import cardsJson from '../../data/cards.json';
import { CardProgress } from '../../core/card-progress';
import { Language } from '../../i18n/language';
import { Cards } from './cards';

const deck = cardsJson['4.1'];
const plain = (text: string) => text.replace(/[*`]/g, '');

describe('Cards', () => {
  let fixture: ComponentFixture<Cards>;
  const page = () => fixture.nativeElement as HTMLElement;
  const button = (text: string) => [...page().querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  const click = async (text: string) => {
    button(text)!.click();
    await fixture.whenStable();
  };
  const open = async (s?: string) => {
    fixture = TestBed.createComponent(Cards);
    fixture.componentRef.setInput('s', s);
    for (let i = 0; i < 100 && !page().querySelector('.deck, .flip, .end'); i++) {
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 20));
    }
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([])] });
    TestBed.inject(Language).set('en');
  });
  afterEach(() => localStorage.clear());

  it('lists a deck for every section', async () => {
    await open();
    expect(page().querySelectorAll('.deck').length).toBe(Object.keys(cardsJson).length);
  });

  it('turns a card, keeps the hidden side away from the keyboard, and starts the next one with its front', async () => {
    await open('4.1');
    expect(page().querySelector('.front .text')?.textContent).toContain(plain(deck[0].f[0]));
    expect(page().querySelector('.back')?.hasAttribute('inert')).toBeTrue();
    expect(button('Good')).toBeUndefined();

    await click('Turn the card');
    expect(page().querySelector('.flip')?.classList).toContain('on');
    expect(page().querySelector('.front')?.hasAttribute('inert')).toBeTrue();
    expect(page().querySelector('.back .text')?.textContent).toContain(plain(deck[0].b[0]));

    const old = page().querySelector('.flip');
    await click('Good');
    expect(page().querySelector('.flip')).not.toBe(old);
    expect(page().querySelector('.flip')?.classList).not.toContain('on');
    expect(page().querySelector('.front .text')?.textContent).toContain(plain(deck[1].f[0]));
    expect([...TestBed.inject(CardProgress).knownIds()]).toEqual([deck[0].id]);
  });

  it('shows a card again at the end of the deck after Again', async () => {
    await open('4.1');
    await click('Turn the card');
    await click('Again');
    expect(page().querySelector('[role=status]')?.textContent).toContain(`2 of ${deck.length + 1}`);
    for (let i = 1; i < deck.length; i++) await click('Next card');
    expect(page().querySelector('.front .text')?.textContent).toContain(plain(deck[0].f[0]));
    await click('Next card');
    expect(page().querySelector('.end')).not.toBeNull();
  });

  it('opens only the cards that are due', async () => {
    TestBed.inject(CardProgress).rate(deck[2].id, 'again', 0);
    await open('due');
    expect(page().querySelector('[role=status]')?.textContent).toContain('1 of 1');
    await click('Turn the card');
    await click('Good');
    expect(page().querySelector('.end')).not.toBeNull();
  });
});
