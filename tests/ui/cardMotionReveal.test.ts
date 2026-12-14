import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { selectPack } from '../../src/content';
import { bus } from '../../src/core/events';
import { getState, loadState, type GameState } from '../../src/core/state';
import { plantCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import * as motion from '../../src/ui/cardMotion';
import { openCardPick } from '../../src/ui/cardWeek';
import { closeModal } from '../../src/ui/dom';
import { StubNode, stubDocument } from './stubDom';

let base: GameState;
beforeAll(async () => {
  selectPack('au');
  base = await prepareLeagueCareer({ clubName: 'Card FC', seed: 7, cardWeek: true });
});

// Keep animations pending until the pick actually cancels them.
class MotionNode extends StubNode {
  events = new EventTarget();
  animations: { id: string; cancel: () => void }[] = [];
  animate() {
    const animation = { id: '', finished: new Promise<void>(() => {}), cancel: vi.fn() };
    this.animations.push(animation);
    return animation;
  }
  override addEventListener(name: string, fn: () => void) {
    super.addEventListener(name, fn);
    this.events.addEventListener(name, fn);
  }
  override getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 150, width: 100, height: 150 }; }
  cloneNode() { return new MotionNode(this.tagName); }
  getAttributeNames() { return []; }
  override querySelectorAll(selector: string) { return selector === '*' ? this.all() : super.querySelectorAll(selector); }
}

beforeEach(() => {
  bus.clear();
  stubDocument();
  const events = new EventTarget();
  Object.assign(document, {
    documentElement: new MotionNode('html'),
    createElement: (tag: string) => new MotionNode(tag),
    addEventListener: events.addEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('innerWidth', 667);
  vi.stubGlobal('innerHeight', 375);
});
afterEach(() => { closeModal(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function deal(state = structuredClone(base)) {
  const next = plantCard(state, 'cashInjection');
  if (typeof next === 'string') throw new Error(next);
  loadState(next);
  const screen = openCardPick()! as unknown as MotionNode;
  const face = screen.querySelector('[data-card-select="0"]') as MotionNode;
  const visibility = face.animations.find(a => a.id === 'card-reveal-visibility')!;
  expect(visibility.cancel).not.toHaveBeenCalled();
  return { screen, face, visibility };
}

it('a tap skips the reveal and still selects the card', () => {
  const { screen, face, visibility } = deal();
  screen.click(); // capture phase in the stub DOM
  face.click();
  expect(visibility.cancel).toHaveBeenCalled();
  expect(face.getAttribute('aria-pressed')).toBe('true');
});

it('scrolling the pick skips the reveal', () => {
  const { screen, visibility } = deal();
  (screen.querySelector('.nrl-pick-scroll') as MotionNode).events.dispatchEvent(new Event('scroll'));
  expect(visibility.cancel).toHaveBeenCalled();
});

it.each([false, true])('focus during the deal, keyboard navigation = %s', keyboard => {
  const { face, visibility } = deal();
  if (keyboard) document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Tab' }));
  const focus = new Event('focus');
  Object.defineProperty(focus, 'target', { value: face });
  document.dispatchEvent(focus);
  expect(visibility.cancel).toHaveBeenCalledTimes(keyboard ? 1 : 0);
});

it('flies a new card into the hand, then merges the duplicate in place', () => {
  vi.spyOn(document, 'querySelector').mockReturnValue(null); // No hand tray mounted.
  const take = vi.spyOn(motion, 'takeCardMotion').mockImplementation(() => undefined);
  const duplicate = vi.spyOn(motion, 'duplicateCardMotion').mockImplementation(() => undefined);
  const choose = (state: GameState) => {
    const { face, screen } = deal(state);
    face.click();
    screen.querySelector('[data-card-choice="0"]')!.click();
    closeModal();
  };
  const state = structuredClone(base);
  state.cardWeek!.offers = [];
  state.cardWeek!.owed = 0;
  choose(state);
  expect(take).toHaveBeenCalledOnce();
  expect(duplicate).not.toHaveBeenCalled();
  choose(getState());
  expect(take).toHaveBeenCalledOnce();
  expect(duplicate).toHaveBeenCalledOnce();
  expect(duplicate.mock.calls[0]![2]).toBe(2);
});
