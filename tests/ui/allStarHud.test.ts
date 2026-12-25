// The All-Star panel asks again when a pick could not be saved, and only then.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StarHud, type HudFacts } from '../../src/match/hoops/allstar/hud';
import { DunkShow, ThreeShow } from '../../src/match/hoops/allstar/show';
import { labSides } from '../../src/match/hoops/sheets';
import { type StubNode, stubDocument } from './stubDom';

const { home: crew, away: field } = labSides('red72', 'blue72');
const setup = { seed: 2, field: field.players.slice(0, 4), ours: 0 };
const names = setup.field.map((p) => ({ name: p.name, club: '' }));
const facts = (event: HudFacts['event']): HudFacts => ({ event, names, ours: 0, muted: false, result: null });
const q = (sel: string): StubNode => (document.body as unknown as StubNode).querySelector(sel)!;
let kept = false;
const hooks = { dunk: vi.fn(() => kept), threes: vi.fn(() => kept), skip: vi.fn(), mute: vi.fn(), leave: vi.fn() };
let hud: StarHud;
beforeEach(() => { stubDocument(); kept = false; vi.clearAllMocks(); hud = new StarHud(hooks); });
afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); });

it('for a dunk', () => {
  const show = new DunkShow({ field, crew }, setup, []);
  while (show.part !== 'wait') show.step();
  hud.syncDunks(show, facts('dunk'));
  const hard = q('[data-dunk-pick="hard"]');
  hard.click();
  expect(hard.disabled).toBe(false);
  kept = true;
  hard.click();
  expect(hooks.dunk).toHaveBeenCalledTimes(2);
  expect(hard.disabled).toBe(true);
  expect(q('[data-dunk-pick="easy"]').disabled).toBe(true);
});
it('for the money rack', () => {
  const show = new ThreeShow({ field, crew }, setup, () => null);
  while (show.part !== 'wait') show.step();
  hud.syncThrees(show, facts('threes'), setup);
  const go = q('[data-threes-go]');
  go.click();
  expect(go.disabled).toBe(false);
  kept = true;
  go.click();
  expect(go.disabled).toBe(true);
});
