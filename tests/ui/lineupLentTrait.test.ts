// Specials 4/6 (#1583): the Lineup marks a trait that worn-in gear lends, and reads it out
// on the card's label. The label must read cleanly whether or not the card already has one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../src/art/portrait', async original => ({ ...await original<typeof import('../../src/art/portrait')>(), portraitDataUrl: () => '' }));
import { stubDocument, type StubNode } from './stubDom';
import { bus } from '../../src/core/events';
import { getState, setState, type Player } from '../../src/core/state';
import * as saves from '../../src/core/save';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openLineupScreen } from '../../src/ui/screens/lineup';
import { applyGear, grantGear, previewGear, wornGear } from '../../src/systems/gear';
import { gearDef } from '../../src/data/gear';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { setCareerNamespace } from '../../src/core/storage/local';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();

const body = (): StubNode => document.body as unknown as StubNode;
function put(playerId: string | null): void {
  const state = grantGear(getState(), 'kevsLastPair', gearDef('kevsLastPair').source).state;
  const result = previewGear(state, 'kevsLastPair', playerId);
  if (!result.ok) throw Error(result.message);
  setState({ clubLoop: applyGear(state, result.preview).clubLoop });
}
const wearerCard = (): StubNode => body().querySelector(`[data-player-open="${wearer}"]`)!;

let wearer: string;
beforeEach(async () => {
  bus.clear(); setCareerNamespace(null);
  vi.spyOn(saves, 'save').mockImplementation(() => {});
  await leagueCareer();
  while (getState().week < 4) playSlot();
  wearer = getState().lineup.starters[0]!;
  setState({ squad: getState().squad.map((p: Player) => p.id === wearer ? { ...p, traits: [{ id: 'jets', level: 1 }] } : p) });
  put(wearer);
  playSlot();
  expect(wornGear(getState(), wearer)?.wornIn).toBe(true);
  stubDocument();
});
afterEach(() => { closeModal(); closeScreen(); bus.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("the Lineup's lent-trait label", () => {
  it('adds the lent trait to the label the card already has', () => {
    openLineupScreen();
    const card = wearerCard();
    expect(card.querySelector('[data-lent-trait="marksman"]')).not.toBeNull();
    const label = card.getAttribute('aria-label')!;
    expect(label).not.toMatch(/null/);
    expect(label).toMatch(/^\S.*fit \d+%\./);
    expect(label).toContain(". Wearing Kev's Last Pair. Big Boot II, lent by Kev's Last Pair");
  });

  it('reads only the lent trait when the card has no label of its own, never "null"', () => {
    // Stand in for a card drawn without an aria-label: its label reads as missing throughout.
    const proto = Object.getPrototypeOf(document.createElement('button')) as StubNode;
    const original = proto.getAttribute;
    proto.getAttribute = function (this: StubNode, k: string) {
      if (k === 'aria-label' && this.className.split(' ').includes('nrl-pcard')) return null;
      return original.call(this, k);
    };
    try {
      openLineupScreen();
    } finally {
      proto.getAttribute = original;
    }
    const card = wearerCard();
    expect(card.querySelector('[data-lent-trait="marksman"]')).not.toBeNull();
    const label = card.attrs['aria-label']!;
    expect(label).not.toMatch(/null/);
    expect(label.startsWith("Big Boot II, lent by Kev's Last Pair")).toBe(true);
  });

  it('marks nothing once the boots come off', () => {
    put(null);
    openLineupScreen();
    expect(wearerCard().querySelector('[data-lent-trait]')).toBeNull();
    expect(wearerCard().getAttribute('aria-label')).not.toContain('lent by');
  });
});
