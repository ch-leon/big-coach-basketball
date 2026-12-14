import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CONTACT_FOOT, CONTACT_X, standContact } from '../../../src/art/prototype/contact';
import { appearanceFor } from '../../../src/art/prototype/player';
import { hand, uniform } from '../../../src/labs/art/trial/frame';
import { hold } from '../../../src/labs/art/trial/hold';
import type { ContactPlayer } from '../../../src/match/core/snapshot';
import type { ContactAnimation } from '../../../src/match/view/contactAnimation';
import { contactLayout } from '../../../src/match/view/contactLayout';

const carrier = { side: 'home', slot: 0, who: 'first' } as const;
const defender = { side: 'away', slot: 4, who: 'second' } as const;
const people = [carrier, defender];
const at = people.map((player, i) => ({ player, x: 440 + i * 16, y: 300 }));
const kit = buildKit(0x263363, 0xdb1071, 'v');
const home = uniform('home', 'first', kit, { ...appearanceFor('first', 'prop'), stature: 1 });
const away = uniform('away', 'second', kit, { ...appearanceFor('second', 'winger'), stature: -1 });

function action(tick: number): ContactAnimation {
  return {
    tick, joined: [{ player: defender, tick: 20 }], holder: carrier, kind: 'wrap', variant: 'square', approach: 'front',
    contact: { carrier, defenders: [defender], startedTick: 20, outcome: 'tackle', resolvedTick: 29, releaseTick: 36 },
    resolvedTick: 29, phase: tick >= 29 ? 'ground' : 'contact', phaseTick: tick >= 29 ? 29 : 20,
  };
}

function sample(state: ContactAnimation, left: boolean) {
  const member = (p: ContactPlayer) => ({
    person: p.side === 'home' ? home : away,
    player: { ...p, x: 40, y: 20, speed: 0, headX: 1, pose: 'tackled' },
    picture: { who: p.who, action: 'tackled' as const, facing: 'front' as const, left, frame: 0, possession: p.side === 'home' },
  });
  const raw = contactLayout(state, at, left)!;
  const original = JSON.stringify(raw);
  const staged = hold(raw, state, member, left ? -1 : 1);
  expect(JSON.stringify(raw)).toBe(original);
  expect(staged.feet).toBe(raw.feet);
  const pose = standContact(staged.pose, p => member(p).person.look);
  const body = pose.owner.side === 'home' ? pose.carrier : pose.defenders[0]!;
  const x = pose.owner.side === 'home' ? CONTACT_X : body.pose.hip[0];
  const y = pose.owner.side === 'home' ? CONTACT_FOOT : Math.max(body.pose.foot[1], body.pose.farFoot[1]);
  return { x: (pose.ball[0] + 4 - x) * (left ? -1 : 1), y: pose.ball[1] + 3 - y };
}

describe('trial tackle handoffs', () => {
  it('enters on the carrying arm and finishes at the first play-the-ball pose in either direction', () => {
    for (const left of [false, true]) {
      const p = { who: carrier.who, facing: 'front' as const, frame: 0, left, possession: true };
      const check = (tick: number) => sample(action(tick), left);
      expect(check(20)).toEqual(hand(home, { ...p, action: 'carry' }, 0));
      expect(check(35)).toEqual(hand(home, { ...p, action: 'ptb' }, 0));
      const grounded = check(32);
      expect(grounded.y).toBeLessThan(-3);
      expect(grounded.y).toBeGreaterThan(check(28).y);
    }
  });

  it('exits a bump on the runner and a strip on the stealer, both at the next individual grip', () => {
    for (const left of [false, true]) for (const strip of [false, true]) {
      const state = action(strip ? 32 : 36);
      state.phase = 'escape';
      state.kind = strip ? 'steal' : 'break';
      state.variant = strip ? 'strip' : 'bump';
      state.contact.outcome = strip ? 'strip' : 'break-tackle';
      state.holder = strip ? defender : carrier;
      const owner = strip ? away : home;
      const expected = hand(owner, { who: strip ? defender.who : carrier.who, action: 'carry', frame: 0, possession: true, facing: 'front', left }, 0);
      const p = sample(state, left);
      expect(p.x).toBeCloseTo(expected.x);
      expect(p.y).toBeCloseTo(expected.y);
    }
  });
});
