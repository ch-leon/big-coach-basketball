import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildKit, hashString } from '../../../src/art/match/kit';
import { appearanceFor, FOOT, WIDTH, type Appearance } from '../../../src/art/prototype/player';
import { cheerOf, finishPicture } from '../../../src/labs/art/trial/finish';
import { drawFrame, frameKey, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { MID_X } from '../../../src/match/core/field';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';
import { playerPicture } from '../../../src/match/view/playerPicture';
import { CHEER_BASE, CHEER_TWIN, SCORER_CHEERS, TRY_CHEERS, scorerCheer, type TryCheer } from '../../../src/match/view/tryCheer';
import { tryShot } from '../../../src/match/view/tryShot';

const kit = buildKit(0x19304d, 0xef3146, 'v');
const builds: Record<string, Appearance> = {
  'tall, heavy': { ...appearanceFor('A', 'prop'), build: 'stocky', stature: 2 },
  'short, lean': { ...appearanceFor('B', 'winger'), build: 'lean', stature: -2 },
  'athletic': { ...appearanceFor('C', 'centre'), build: 'athletic', stature: 0 },
};
const athletic = builds.athletic!;
const scorer: PlayerSnap = { who: 'A', side: 'home', slot: 8, x: 99, y: 15, pose: 'celebrate', headX: 1, speed: 0, tryTick: 400, celebrationTick: 400 };
const snap: Snapshot = { tick: 400, label: 'Try', events: [], phase: { kind: 'try', since: 400 },
  players: [scorer], ball: { holder: { side: 'home', slot: 8 }, x: 99, y: 15, lift: 0 } };
const all = [...SCORER_CHEERS, ...TRY_CHEERS];
type Style = typeof all[number];

/** Home attacking either try line, with the field drawn either way round: he ends up at both screen edges. */
const WAYS = [{ x: 99, dir: 1 }, { x: 1, dir: 1 }, { x: 99, dir: -1 }, { x: 1, dir: -1 }] as const;
type Way = typeof WAYS[number];

/** The scorer `age` ticks into his reaction (20 ticks after the award). */
function score(style: Style, age: number, way: Way = WAYS[0], reduced = false, visualAge = age) {
  const cheer = (TRY_CHEERS as readonly string[]).includes(style) ? style as TryCheer : undefined;
  const action = cheer ? CHEER_BASE[cheer] : style as typeof SCORER_CHEERS[number];
  const left = (way.x < MID_X ? -1 : 1) * way.dir < 0;
  const p: PitchPicture = { action, ...(cheer ? { cheer } : {}), who: 'A', possession: true,
    frame: Math.floor(age / 3) % 6, left, facing: left ? 'back' : 'front' };
  return finishPicture(p, { ...scorer, x: way.x }, { ...snap, tick: 420 + age }, way.dir, reduced, 420 + visualAge);
}

afterEach(() => { vi.restoreAllMocks(); });

describe('the scorer picks his reaction without a dice roll (#1615)', () => {
  it('gives the same man and try the same reaction, and keeps the original pick for the original renderer', () => {
    const random = vi.spyOn(Math, 'random');
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const who = `squad-${i}`, tick = 300 + i * 7;
      const pick = scorerCheer(who, tick);
      expect(scorerCheer(who, tick)).toEqual(pick);
      expect(pick.action).toBe(SCORER_CHEERS[hashString(`${who}/${tick}`) % 4]);
      if (pick.cheer) expect(pick.cheer).toBe(CHEER_TWIN[pick.action]);
      seen.add(pick.cheer ?? pick.action);
    }
    expect(seen).toEqual(new Set(all));
    expect(random).not.toHaveBeenCalled();
  });

  it('hands the twin to the awarded scorer only, and never touches the snapshot', () => {
    const random = vi.spyOn(Math, 'random');
    const holder = { side: 'home' as const, slot: 8 };
    const twins = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const p = Object.freeze({ ...scorer, who: `squad-${i}` });
      const picture = playerPicture(p, p, 425, holder, 1);
      const pick = scorerCheer(p.who, 400);
      expect(picture.action).toBe(pick.action);
      expect(picture.cheer).toBe(pick.cheer);
      expect(picture.possession).toBe(true);
      expect(playerPicture(p, p, 425, holder, 1)).toEqual(picture);
      if (picture.cheer) twins.add(picture.cheer);
      // A mate celebrating without the try keeps the plain reaction.
      const { tryTick: _awarded, ...withoutTry } = p;
      const mate = Object.freeze({ ...withoutTry, slot: 3 });
      expect(playerPicture(mate, mate, 425, null, 1).cheer).toBeUndefined();
    }
    expect(twins).toEqual(new Set(TRY_CHEERS));
    expect(random).not.toHaveBeenCalled();
  });

  it('keys the frame on the twin, and keeps every other part of the picture', () => {
    const person = uniform('home', 'A', kit, athletic);
    for (const cheer of TRY_CHEERS) {
      for (const way of WAYS) {
        const twin = score(cheer, 12, way), plain = score(CHEER_BASE[cheer], 12, way);
        expect(cheerOf(twin)).toBe(cheer);
        expect(cheerOf(plain)).toBe(CHEER_BASE[cheer]);
        expect(frameKey(person, twin, 0, 88)).not.toBe(frameKey(person, plain, 0, 88));
        const { cheer: _, ...rest } = twin;
        expect(rest).toEqual(plain);
      }
    }
  });
});

describe('the twins in the close-up', () => {
  it('draws eight different silhouettes mid-reaction, at either end of the screen', () => {
    const person = uniform('home', 'A', kit, { ...athletic, number: 9 });
    // One way round per screen edge: the other two draw the same pictures.
    for (const way of [WAYS[0], WAYS[1]]) {
      const shapes = all.map(style => drawFrame(person, score(style, 12, way), 0, 88).data.filter((_, i) => i % 4 === 3).join(','));
      expect(new Set(shapes).size).toBe(all.length);
    }
  }, 30_000);

  it.each(Object.keys(builds))('keeps boots planted, the oval tucked and the man in his frame for a %s build', name => {
    const look = builds[name]!;
    const person = uniform('home', 'A', kit, look);
    for (const cheer of TRY_CHEERS) {
      for (const way of WAYS) {
        const entry = matchPose(look, score(cheer, 0, way), 0);
        for (let age = 0; age < 30; age++) {
          const p = score(cheer, age, way);
          expect(p.lift).toBe(0);
          expect(p.possession).toBe(true);
          const q = matchPose(look, p, 0);
          expect(q.near.ankle, `${cheer} ${age}`).toEqual(entry.near.ankle);
          expect(q.far.ankle, `${cheer} ${age}`).toEqual(entry.far.ankle);
          expect(q.carry.wrist[0] - q.centre[0]).toBeCloseTo(entry.carry.wrist[0] - entry.centre[0]);
          expect(q.carry.wrist[1] - q.centre[1]).toBeCloseTo(entry.carry.wrist[1] - entry.centre[1]);
          for (const [x, y] of [q.free.elbow, q.free.wrist, q.neck, q.hip, q.near.knee, q.far.knee]) {
            expect(x).toBeGreaterThan(8);
            expect(x).toBeLessThan(4 * WIDTH - 8);
            expect(y).toBeGreaterThan(8);
            expect(y).toBeLessThan(4 * FOOT);
          }
          // The picture is drawn in his own frame and mirrored whole: the same
          // reaction facing the other way is the same pose, and the ball crosses over.
          const turned = { ...p, left: !p.left };
          expect(matchPose(look, turned, 0)).toEqual(q);
          expect(hand(person, turned, 0).x).toBeCloseTo(-hand(person, p, 0).x);
        }
        expect(matchPose(look, score(cheer, 29, way), 0)).toEqual(entry);
      }
    }
  });

  it('flexes, cups an ear, rides the jet ski and bows', () => {
    for (const look of Object.values(builds)) {
      for (const way of WAYS) {
        const pose = (style: Style, age: number) => matchPose(look, score(style, age, way), 0);
        const rise = pose('point', 0);

        const flex = pose('flex', 6);
        expect(flex.free.elbow[0]).toBeGreaterThan(flex.free.shoulder[0] + 25);
        expect(Math.abs(flex.free.elbow[1] - flex.free.shoulder[1])).toBeLessThan(6);
        expect(flex.free.wrist[1]).toBeLessThan(flex.free.shoulder[1] - 20);
        expect(flex.free.wrist[0]).toBeLessThan(flex.free.elbow[0]);
        expect(pose('flex', 9).free.wrist[1]).toBeGreaterThan(flex.free.wrist[1] + 8);
        expect(pose('flex', 12).free.wrist).toEqual(flex.free.wrist);
        // He leans in to admire it from either side: only the bow is held back from behind.
        const admire = pose('flex', 20);
        expect(admire.headLift).toBe((rise.headLift ?? 0) + 2);
        expect(admire.neck[1] - admire.hip[1]).toBeCloseTo(rise.neck[1] - rise.hip[1] + 3);

        const ear = pose('cupEar', 12);
        expect(ear.farHand).toBe('signal');
        expect(ear.free.wrist[1]).toBeLessThan(ear.free.shoulder[1] - 25);
        expect(Math.abs(ear.free.wrist[0] - ear.free.shoulder[0])).toBeLessThan(16);
        expect(ear.neck[0] - ear.hip[0]).toBeGreaterThan(rise.neck[0] - rise.hip[0] + 5);

        const ski = pose('jetSki', 12);
        expect(ski.hip[1]).toBeGreaterThanOrEqual(rise.hip[1] + 11);
        expect(ski.far.knee[0] - ski.near.knee[0]).toBeGreaterThan(rise.far.knee[0] - rise.near.knee[0] + 15);
        expect(ski.farHand ?? 'fist').toBe('fist');
        expect(Math.abs(ski.free.wrist[1] - ski.free.elbow[1])).toBeLessThan(4);
        const chop = [6, 7, 8, 9, 10, 11].map(age => pose('jetSki', age).hip[1]);
        expect(new Set(chop).size).toBeGreaterThan(1);

        const bow = pose('bow', 12), flourish = pose('bow', 4);
        expect(flourish.free.wrist[1]).toBeLessThan(flourish.free.shoulder[1] - 15);
        expect(bow.neck[1]).toBeGreaterThan(rise.neck[1] + 15);
        expect(bow.free.wrist[0]).toBeLessThan(bow.free.shoulder[0]);
        if (score('bow', 12, way).facing === 'front') {
          expect(bow.headLift).toBeGreaterThan(5);
          expect(bow.neck[1] - bow.hip[1]).toBeGreaterThan(rise.neck[1] - rise.hip[1] + 10);
          expect(bow.freeArmOverShirt).toBe(true);
          expect(pose('bow', 25).headLift ?? 0).toBeLessThan(bow.headLift!);
        } else {
          // The hand is across his belly, on the far side of the shirt.
          expect(bow.freeArmOverShirt).toBeFalsy();
          expect(bow.headLift).toBe(rise.headLift);
        }
      }
    }
  });
});

describe('the scorer from behind', () => {
  // The number is printed last, so anything it overlaps shows through as a number on his hair or his arm.
  it.each(Object.keys(builds))('prints the number on the shirt through every reaction for a %s build', name => {
    const { number: _printed, ...look } = builds[name]!;
    const other = (change: Partial<Appearance>) => uniform('home', 'A', kit, { ...look, ...change });
    const bare = other({}), numbered = other({ number: 10 });
    const hair = other({ hair: 0x00ff00 }), skin = other({ skin: 0x00ff00 });
    // Arms up is left out: at the top of the leap the frame's edge holds the head down onto the collar.
    for (const style of all.filter(style => style !== 'celebrate')) {
      for (const age of [0, 4, 9, 12, 17, 22, 26]) {
        const p = score(style, age, WAYS[1]);
        expect(p.facing).toBe('back');
        const draw = (person: typeof bare) => new Uint32Array(drawFrame(person, p, 0, 88).data.slice().buffer);
        const plain = draw(bare), print = draw(numbered), dyed = draw(hair), tanned = draw(skin);
        let printed = 0, off = 0;
        for (let i = 0; i < plain.length; i++) {
          if (print[i] === plain[i]) continue;
          printed++;
          if (dyed[i] !== plain[i] || tanned[i] !== plain[i]) off++;
        }
        expect(printed, `${style} ${age}`).toBeGreaterThan(0);
        // On a lean back the outline of two digits can just touch the arm beside it.
        expect(off, `${style} ${age}`).toBeLessThanOrEqual(3);
      }
    }
  }, 60_000);
});

describe('reduced motion and the try around the reaction', () => {
  it('plays whole ticks and holds the chop still, with the same gesture', () => {
    for (const way of WAYS) {
      for (const cheer of TRY_CHEERS) {
        const reduced = score(cheer, 9, way, true, 8.6);
        expect(reduced.scoreAge).toBe(29);
        expect(reduced.reducedDive).toBe(true);
        expect(reduced.lift).toBe(0);
        expect(score(cheer, 9, way, false, 8.6).scoreAge).toBe(28.5);
      }
      for (const cheer of ['jetSki', 'cupEar'] as const) {
        const hips = Array.from({ length: 14 }, (_, i) => matchPose(athletic, score(cheer, 6 + i, way, true), 0).hip[1]);
        expect(new Set(hips).size).toBe(1);
      }
      for (const age of [6, 12, 18]) {
        for (const cheer of TRY_CHEERS) {
          const full = matchPose(athletic, score(cheer, age, way), 0), still = matchPose(athletic, score(cheer, age, way, true), 0);
          expect(still.free.wrist[0] - still.free.shoulder[0]).toBeCloseTo(full.free.wrist[0] - full.free.shoulder[0]);
          expect(still.free.wrist[1] - still.free.shoulder[1]).toBeCloseTo(full.free.wrist[1] - full.free.shoulder[1]);
          expect(still.farHand).toBe(full.farHand);
        }
      }
    }
  });

  it('leaves the ball with the scorer and the shot and award clock as they were', () => {
    for (const cheer of TRY_CHEERS) {
      for (let age = 20; age < 50; age++) {
        const s = { ...snap, tick: 400 + age };
        const base = { action: CHEER_BASE[cheer], who: 'A', possession: true, frame: 0, left: false, facing: 'front' } as const;
        const twin = finishPicture({ ...base, cheer }, scorer, s, 1);
        const plain = finishPicture(base, scorer, s, 1);
        expect(twin.scoreAge).toBe(plain.scoreAge);
        expect(twin.possession).toBe(true);
        expect(tryShot(s)).toEqual({ side: 'home', slot: 8, age });
      }
    }
    // Anyone but the awarded scorer, and every phase after the try, is left alone.
    const p: PitchPicture = { action: 'fistPump', cheer: 'flex', who: 'A', possession: true, frame: 0, left: false, facing: 'front' };
    expect(finishPicture(p, scorer, { ...snap, tick: 430, phase: { kind: 'conversion', since: 450 } })).toBe(p);
    expect(finishPicture(p, { ...scorer, slot: 7 }, { ...snap, tick: 430 })).toBe(p);
  });
});
