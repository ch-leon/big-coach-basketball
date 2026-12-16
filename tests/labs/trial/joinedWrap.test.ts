import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CONTACT_FOOT, CONTACT_H, CONTACT_W, CONTACT_X, standContact } from '../../../src/art/prototype/contact';
import { appearanceFor } from '../../../src/art/prototype/player';
import { contactCaseAt, caseDefinition, caseSnapshot, type ContactCaseId } from '../../../src/labs/art/contactCases';
import { drawPair, pairPose } from '../../../src/labs/art/trial/duo';
import { uniform } from '../../../src/labs/art/trial/frame';
import { hold } from '../../../src/labs/art/trial/hold';
import type { ContactPlayer } from '../../../src/match/core/snapshot';
import { advanceContactAnimation, type ContactAnimation } from '../../../src/match/view/contactAnimation';
import { contactLayout } from '../../../src/match/view/contactLayout';

const home = buildKit(0x263363, 0xdb1071, 'v');
const away = buildKit(0x3e693f, 0xffcd51, 'v');
const wear = (p: ContactPlayer) => uniform(p.side, p.who, p.side === 'home' ? home : away, appearanceFor(p.who));
const look = (p: ContactPlayer) => wear(p).look;

function stage(state: ContactAnimation, left: boolean) {
  const people = [state.contact.carrier, ...state.contact.defenders];
  const at = [[CONTACT_X, CONTACT_FOOT], [102, 78], [116, 81], [36, 77]] as const;
  const points = people.map((player, i) => ({ player, x: at[i]![0] * (left ? -1 : 1), y: at[i]![1] }));
  const raw = contactLayout(state, points, left)!;
  const staged = hold(raw, state, p => ({
    person: wear(p),
    player: { ...p, x: 40, y: 20, speed: 0, headX: left ? -1 : 1, pose: 'tackled' },
    picture: { who: p.who, action: 'tackled', facing: left ? 'back' : 'front', left, frame: 0, possession: p.side === 'home' },
  }), left ? -1 : 1);
  expect(staged.feet).toBe(raw.feet);
  return staged.pose;
}

function frame(id: ContactCaseId, tick: number, variation = 0) {
  return contactCaseAt(id, (tick + .1) / 20, variation).state!;
}

describe('joined wraps in the 88 px trial', () => {
  it.each([false, true])('unloads the first pair as the second defender plants with left=%s', left => {
    const pictures = [18, 19, 20, 21, 22].map(tick => stage(frame('two', tick), left));
    const drops = pictures.map(layout => {
      const baseline = standContact(layout, look);
      const picture = pairPose(layout, wear, 88);
      return [picture.carrier.pose.shoulder[1] - baseline.carrier.pose.shoulder[1],
        picture.defenders[0]!.pose.shoulder[1] - baseline.defenders[0]!.pose.shoulder[1]];
    });
    expect(drops[1]).toEqual(drops[0]);
    for (const i of [0, 1]) {
      expect(drops[2]![i]).toBeGreaterThan(drops[3]![i]!);
      expect(drops[2]![i]).toBeLessThan(drops[1]![i]!);
      expect(drops[3]![i]).toBeGreaterThan(0);
      expect(drops[4]![i]).toBe(0);
    }
    expect(pairPose(pictures[2]!, wear, 88).defenders[1]!.pose.shoulder[1])
      .toBeGreaterThan(standContact(pictures[2]!, look).defenders[1]!.pose.shoulder[1]);
  });

  it('keeps the first pair loaded when a short tackle becomes a low fall', () => {
    const state = frame('two', 17);
    const resolvedTick = state.tick;
    const contact = { ...state.contact, outcome: 'tackle' as const, resolvedTick, releaseTick: resolvedTick + 5 };
    const fall: ContactAnimation = { ...state, contact, kind: 'low', phase: 'ground', resolvedTick };
    const initial = stage(fall, false);
    expect(initial.brace).toEqual(stage(state, false).brace);
    expect(initial.brace).toBeGreaterThan(0);
    expect(stage({ ...fall, tick: resolvedTick + 1 }, false).brace).toBeLessThan(initial.brace!);
    expect(stage({ ...fall, tick: resolvedTick + 4 }, false).brace).toBeUndefined();
  });

  it.each([false, true])('compresses the low tackler and staggers the far arrival with left=%s', left => {
    const second = stage(frame('two', 22), left);
    const arrival = stage(frame('three', 24), left);
    const third = stage(frame('three', 27), left);
    expect(second.joinedBrace).toEqual([0, 1]);
    expect(arrival.joinedBrace).toEqual([0, expect.closeTo(2 / 3), 0]);
    expect(third.joinedBrace).toEqual([0, .6, 1]);
    expect(stage(frame('two', 18), left).joinedBrace).toBeUndefined();
    expect(stage(frame('two', 19), left).joinedBrace).toBeUndefined();
    expect(stage(frame('two', 20), left).joinedBrace![1]).toBeLessThan(second.joinedBrace![1]!);
    for (const layout of [second, third]) {
      const baseline = standContact(layout, look);
      const picture = pairPose(layout, wear, 88);
      expect(pairPose(layout, wear, 44)).toEqual(baseline);
      expect(picture.carrier).toEqual(baseline.carrier);
      expect(picture.defenders[0]).toEqual(baseline.defenders[0]);
      expect(picture.owner).toBe(baseline.owner);
      expect(picture.ball).toEqual(baseline.ball);
      for (const [i, defender] of picture.defenders.entries()) {
        const prior = baseline.defenders[i]!;
        expect(defender.pose.foot).toBe(prior.pose.foot);
        expect(defender.pose.farFoot).toBe(prior.pose.farFoot);
        expect(defender.arms.map(arm => arm.hand)).toEqual(prior.arms.map(arm => arm.hand));
        expect(defender.grip).toBe(prior.grip);
        if (i === 0) continue;
        expect(defender.pose.knee).not.toEqual(prior.pose.knee);
        const dx = defender.pose.head[0] - prior.pose.head[0];
        expect(i === 1 ? dx : -dx).toBeGreaterThan(2);
      }
      const low = picture.defenders[1]!;
      expect(low.pose.shoulder[1] - baseline.defenders[1]!.pose.shoulder[1]).toBeGreaterThan(2);
      if (picture.defenders[2]) expect(low.pose.shoulder[1]).toBeGreaterThan(picture.defenders[2].pose.shoulder[1] + 5);

      const facing = left ? 'back' : 'front';
      const pixels = drawPair(layout, wear, facing, left, 88).data;
      const oldLayout = { ...layout };
      delete oldLayout.joinedBrace;
      const oldPixels = drawPair(oldLayout, wear, facing, left, 88).data;
      const noBall = drawPair(layout, wear, facing, left, 88, false).data;
      expect(pixels.reduce((changed, value, i) => changed + Number(value !== oldPixels[i]), 0)).toBeGreaterThan(200);
      expect(pixels.reduce((changed, value, i) => changed + Number(value !== noBall[i]), 0)).toBeGreaterThan(12);
    }
  });

  it.each([1, 2])('gives an arriving upper and low tackler different levels for approach %s', variation => {
    const layout = stage(frame('three', 27, variation), false);
    const baseline = standContact(layout, look);
    const picture = pairPose(layout, wear, 88);
    const [first, upper, low] = picture.defenders;
    expect(first).toEqual(baseline.defenders[0]);
    expect(upper!.role).toBe('upper');
    expect(low!.role).toBe('low');
    expect(upper!.pose.head[1] - baseline.defenders[1]!.pose.head[1]).toBeLessThan(1.5);
    expect(low!.pose.head[1] - baseline.defenders[2]!.pose.head[1]).toBeGreaterThan(4);
  });

  it('keeps the joined poses clear of the published sprite edges', () => {
    for (const id of ['two', 'three'] as const) for (const variation of [0, 1, 2]) for (const left of [false, true]) {
      for (let tick = 20; tick < caseDefinition(id).end + 4; tick++) {
        const layout = stage(frame(id, tick, variation), left);
        if (!layout.joinedBrace) continue;
        const pixels = drawPair(layout, wear, left ? 'back' : 'front', left, 88);
        expect([pixels.w, pixels.h]).toEqual([2 * CONTACT_W, 2 * CONTACT_H]);
        let edgeAlpha = 0;
        for (let x = 0; x < pixels.w; x++) edgeAlpha += pixels.get(x, 0).alpha + pixels.get(x, pixels.h - 1).alpha;
        for (let y = 0; y < pixels.h; y++) edgeAlpha += pixels.get(0, y).alpha + pixels.get(pixels.w - 1, y).alpha;
        expect(edgeAlpha, `${id} at tick ${tick}, approach ${variation}, left ${left}`).toBe(0);
      }
    }
  });

  it('rebuilds the same loads when seeking and fades into the recorded finish', () => {
    const def = caseDefinition('three');
    let previous: ContactAnimation | null = null;
    for (let tick = 12; tick <= 33; tick++) {
      const snapshot = caseSnapshot('three', tick);
      const contact = snapshot.contact ?? snapshot.events[0]?.contact;
      expect(contact).toBeDefined();
      contact!.joinedTicks = def.joins.slice(0, contact!.defenders.length).map(t => snapshot.tick - tick + t);
      contact!.phaseTick = contact!.startedTick;
      previous = advanceContactAnimation(previous, snapshot);
      if (tick !== 27 && tick !== 33) continue;
      const seek = advanceContactAnimation(null, snapshot)!;
      expect(stage(seek, false)).toEqual(stage(previous!, false));
    }
    expect(stage(frame('three', 34), false).joinedBrace![2]).toBeLessThan(stage(frame('three', 33), false).joinedBrace![2]!);
    const ground = stage(frame('three', 37), false);
    expect(ground.joinedBrace).toBeUndefined();
    expect(pairPose(ground, wear, 88)).toEqual(standContact(ground, look));
    expect(stage(frame('break', 29), false).joinedBrace).toBeUndefined();
    expect(stage(frame('wrap', 23), false).joinedBrace).toBeUndefined();
  });

  it('unloads immediately when a quick finish overtakes a closing grip', () => {
    const state = frame('three', 25);
    const resolvedTick = state.tick;
    const contact = { ...state.contact, resolvedTick, releaseTick: resolvedTick + 3, outcome: 'tackle' as const };
    const finish = { ...state, contact, resolvedTick };
    const loads = stage(finish, false).joinedBrace!;
    expect(loads[2]).toBeGreaterThan(0);
    expect(stage({ ...finish, tick: state.tick + 1 }, false).joinedBrace![2]).toBeLessThan(loads[2]!);
    expect(stage({ ...finish, tick: state.tick + 2 }, false).joinedBrace).toBeUndefined();
  });
});
