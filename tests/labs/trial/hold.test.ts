import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CONTACT_FOOT, CONTACT_X, standContact } from '../../../src/art/prototype/contact';
import { appearanceFor } from '../../../src/art/prototype/player';
import { caseSnapshot } from '../../../src/labs/art/contactCases';
import { drawPair, pairPose } from '../../../src/labs/art/trial/duo';
import { hand, uniform } from '../../../src/labs/art/trial/frame';
import { hold } from '../../../src/labs/art/trial/hold';
import type { ContactPlayer } from '../../../src/match/core/snapshot';
import { advanceContactAnimation, type ContactAnimation } from '../../../src/match/view/contactAnimation';
import { contactLayout } from '../../../src/match/view/contactLayout';

const carrier = { side: 'home', slot: 0, who: 'first' } as const;
const defender = { side: 'away', slot: 4, who: 'second' } as const;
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

const wear = (p: ContactPlayer) => p.side === 'home' ? home : away;
const look = (p: ContactPlayer) => wear(p).look;
function stage(state: ContactAnimation, left: boolean) {
  const member = (p: ContactPlayer) => ({
    person: wear(p),
    player: { ...p, x: 40, y: 20, speed: 0, headX: 1, pose: 'tackled' },
    picture: { who: p.who, action: 'tackled' as const, facing: 'front' as const, left, frame: 0, possession: p.side === 'home' },
  });
  const people = [state.contact.carrier, ...state.contact.defenders];
  const at = people.map((player, i) => ({ player, x: 440 + i * 16, y: 300 }));
  const raw = contactLayout(state, at, left)!;
  const original = JSON.stringify(raw);
  const staged = hold(raw, state, member, left ? -1 : 1);
  expect(JSON.stringify(raw)).toBe(original);
  expect(staged.feet).toBe(raw.feet);
  return staged;
}

function sample(state: ContactAnimation, left: boolean) {
  const pose = standContact(stage(state, left).pose, look);
  const body = pose.owner.side === 'home' ? pose.carrier : pose.defenders[0]!;
  const x = pose.owner.side === 'home' ? CONTACT_X : body.pose.hip[0];
  const y = pose.owner.side === 'home' ? CONTACT_FOOT : Math.max(body.pose.foot[1], body.pose.farFoot[1]);
  return { x: (pose.ball[0] + 4 - x) * (left ? -1 : 1), y: pose.ball[1] + 3 - y };
}

describe('trial tackle handoffs', () => {
  it('loads the boots and shoulders as the square one-on-one grip closes, then clears into the recorded fall', () => {
    for (const left of [false, true]) {
      const get = (tick: number) => stage(action(tick), left).pose;
      expect(get(20).brace).toBeUndefined();
      expect(get(22).brace).toBeLessThan(get(23).brace!);
      expect(get(28).brace).toBeLessThan(get(23).brace!);
      expect(get(30).brace).toBeLessThan(get(29).brace!);
      expect(get(33).brace).toBeUndefined();
      const plant = get(23);
      const old = standContact(plant, look);
      const picture = pairPose(plant, wear, 88);
      const held = pairPose(get(28), wear, 88);
      expect(pairPose(plant, wear, 44)).toEqual(old);
      expect(held.carrier.pose.foot).toEqual(picture.carrier.pose.foot);
      expect(held.defenders[0]!.pose.farFoot).toEqual(picture.defenders[0]!.pose.farFoot);
      expect(picture.ball).toEqual(old.ball);
      expect(picture.owner).toBe(old.owner);
      for (const [before, after] of [[old.carrier, picture.carrier], [old.defenders[0]!, picture.defenders[0]!]] as const) {
        expect(after.pose.foot).toBe(before.pose.foot);
        expect(after.pose.farFoot).toBe(before.pose.farFoot);
        expect(after.pose.shoulder[1] - before.pose.shoulder[1]).toBeGreaterThan(2);
        expect(after.pose.knee).not.toEqual(before.pose.knee);
        expect(after.arms.map(a => a.hand)).toEqual(before.arms.map(a => a.hand));
        expect(after.grip).toBe(before.grip);
      }
      for (const facing of ['front', 'back'] as const) {
        const live = drawPair(plant, wear, facing, left, 88);
        const noBall = drawPair(plant, wear, facing, left, 88, false);
        expect(live.data.reduce((count, value, i) => count + Number(value !== noBall.data[i]), 0)).toBeGreaterThan(12);
      }
      const ground = get(33);
      expect(pairPose(ground, wear, 88)).toEqual(standContact(ground, look));
    }
  });

  it('rebuilds the same 88 px wrap from a mid-hold snapshot as from playing through', () => {
    let live: ContactAnimation | null = null;
    for (let tick = 12; tick <= 26; tick++) {
      const snap = caseSnapshot('wrap', tick);
      // Add the join and phase times that modern match records supply.
      const contact = snap.contact!;
      contact.joinedTicks = [contact.startedTick];
      contact.phaseTick = contact.startedTick;
      live = advanceContactAnimation(live, snap);
      if (tick !== 15 && tick !== 26) continue;
      const seek = advanceContactAnimation(null, snap)!;
      expect(seek.joined[0]!.tick).toBeLessThan(snap.tick);
      for (const left of [false, true]) {
        const before = stage(live!, left);
        const after = stage(seek, left);
        expect(before.pose.brace).toBeGreaterThan(0);
        expect(after).toEqual(before);
        const pixels = (pose: typeof before.pose) => drawPair(pose, wear, left ? 'back' : 'front', left, 88).data;
        const expected = pixels(before.pose);
        const actual = pixels(after.pose);
        expect(actual.length).toBe(expected.length);
        expect(actual.every((value, i) => value === expected[i])).toBe(true);
      }
    }
  });

  it('uses the regular contact drawing for non-square and resolved special outcomes', () => {
    const state = action(23);
    expect(stage({ ...state, variant: 'drag' }, false).pose.brace).toBeUndefined();
    expect(stage({ ...state, kind: 'low' }, false).pose.brace).toBeUndefined();
    expect(stage({ ...state, contact: { ...state.contact, outcome: 'held-up' } }, false).pose.brace).toBeUndefined();
  });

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
