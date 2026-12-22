// tests/labs/trial/standing.test.ts — the small movements of a man standing out of the play (#1724).
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { profileAppearanceKey } from '../../../src/data/playerAppearance';
import { drawFrame, frameKey, uniform, type HeadStore } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { STANDING, standing, type Stand } from '../../../src/labs/art/trial/standing';
import { FrameStore } from '../../../src/labs/art/trial/store';
import { TrialView } from '../../../src/labs/art/trial/view';
import { copySnapshot, type PlayerSnap, type Snapshot } from '../../../src/match/core/snapshot';
import { DEFAULT_AWAY, DEFAULT_HOME, labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';
import { screenHeading } from '../../../src/match/view/screenFacing';
import { scene } from './scene';

const STANDS: readonly Stand[] = ['nearFoot', 'farFoot', 'lookAhead', 'lookBehind', 'shakeIn', 'shakeOut', 'hipsUp', 'hips', 'pointUp', 'point'];
const look = appearanceFor(profileAppearanceKey('v1-local-123'), 'fullback');
const wearer = uniform('home', 'x', buildKit(0x263f73, 0xe43146, 'v'), look);
const idle: PitchPicture = { who: 'x', action: 'idle', frame: 0, facing: 'front', left: false, possession: false };

/** Every picture of a real match's opening, as the view hands it to the painter. */
const sheets = { home: labSheet(DEFAULT_HOME), away: labSheet(DEFAULT_AWAY) };
function film(seed: number, from: number, to: number) {
  const sim = new LiveSim(sheets.home, sheets.away, seed);
  const shots: Snapshot[] = [copySnapshot(sim.snapshot())];
  while (sim.tick < to) {
    sim.step();
    shots.push(copySnapshot(sim.snapshot()));
  }
  const world = scene({ contact: true });
  const view = new TrialView(world.surface, sheets);
  view.drawing.select(88);
  const order = (view.drawing as unknown as { order: { person: PlayerSnap; picture: PitchPicture }[] }).order;
  const frames = shots.flatMap((s, i) => {
    if (!i || s.tick < from) return [];
    view.draw(shots[i - 1]!, s, 1);
    return [{ s, men: order.map(({ person, picture }) => ({ person, picture })) }];
  });
  view.drawing.dispose(false);
  return { shots, frames };
}
const opening = film(1, 1, 700);

afterEach(() => { vi.unstubAllGlobals(); });

const near = (s: Snapshot, p: PlayerSnap) => Math.hypot(s.ball.x - p.x, s.ball.y - p.y);

describe('standing players', () => {
  it('moves different men in different ways and at different times before the kick-off', () => {
    const starts = new Map<string, number>(), kinds = new Set<string>();
    for (const { s, men } of opening.frames) {
      if (s.tick > 39) break;
      for (const { person, picture } of men) if (picture.stand) {
        kinds.add(picture.stand);
        const who = `${person.side}/${person.slot}`;
        if (!starts.has(who)) starts.set(who, s.tick);
      }
    }
    expect(starts.size).toBeGreaterThanOrEqual(12);
    expect(new Set(starts.values()).size).toBeGreaterThanOrEqual(5);
    expect(kinds.size).toBeGreaterThanOrEqual(5);
  });

  it('leaves everyone near a live ball alone, and lets the others only shift or look', () => {
    let quiet = 0;
    for (const { s, men } of opening.frames) for (const { person, picture } of men) {
      if (!picture.stand) continue;
      expect(picture.action).toBe('idle');
      expect(picture.possession).toBe(false);
      if (STANDING.dead.includes(s.phase!.kind)) continue;
      quiet++;
      expect(near(s, person)).toBeGreaterThanOrEqual(15);
      expect(['nearFoot', 'farFoot', 'lookAhead', 'lookBehind']).toContain(picture.stand);
      expect(s.ball.flight).toBeUndefined();
    }
    expect(quiet).toBeGreaterThan(0);
  });

  it('points only from the side without the ball, with it dead, and at a team-mate (#672)', () => {
    let points = 0;
    for (const { s, men } of opening.frames) for (const { person, picture } of men) {
      if (picture.stand !== 'point' && picture.stand !== 'pointUp') continue;
      points++;
      expect(STANDING.dead).toContain(s.phase!.kind);
      const attacking = s.ball.holder?.side ?? s.attacking;
      expect(attacking).toBeDefined();
      expect(person.side).not.toBe(attacking);
      expect(s.players.some(q => q.side === person.side && q.slot !== person.slot && !q.binned
        && screenHeading(q.x - person.x, q.y - person.y, 1).x * (picture.left ? -1 : 1) > .6)).toBe(true);
    }
    expect(points).toBeGreaterThan(0);
  });

  it('turns the head toward the ball', () => {
    let looks = 0;
    for (const { s, men } of opening.frames) for (const { person, picture } of men) {
      if (picture.stand !== 'lookAhead' && picture.stand !== 'lookBehind') continue;
      looks++;
      const right = (picture.stand === 'lookAhead') !== picture.left;
      expect(screenHeading(s.ball.x - person.x, s.ball.y - person.y, 1).x > 0).toBe(right);
    }
    expect(looks).toBeGreaterThan(0);
  });

  it('shows the same pictures again on a replay and when seeking straight to a tick', () => {
    const again = film(1, 20, 60);
    for (const { s, men } of again.frames) {
      const first = opening.frames.find(f => f.s.tick === s.tick)!;
      expect(men.map(m => m.picture)).toEqual(first.men.map(m => m.picture));
    }
  });

  it('holds every standing man in one picture with reduced motion on, the waiting kicker included', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const { frames } = film(1, 1, 60); // the kicker waiting, then the kick-off
    const last = new Map<string, { key: string; pose: string; tick: number }>();
    const checked: Record<string, number> = {};
    for (const { s, men } of frames) for (const { person, picture: p } of men) {
      expect(p.stand).toBeUndefined();
      if ((p.strideFrame ?? -1) >= 0 || !['idle', 'carry', 'ready', 'blowing'].includes(p.action) || p.stop) continue;
      if (p.action === 'ready' && p.frame === 2) continue; // coming up out of the crouch
      const who = `${person.side}/${person.slot}`;
      const pose = [p.action, p.facing, p.left, p.possession, p.tired, p.lookUp].join();
      const key = frameKey(wearer, p, 0, 88), before = last.get(who);
      if (before?.tick === s.tick - 1 && before.pose === pose) {
        expect(key).toBe(before.key);
        checked[p.action] = (checked[p.action] ?? 0) + 1;
      }
      last.set(who, { key, pose, tick: s.tick });
    }
    expect(checked.idle).toBeGreaterThan(200);
    expect(checked.carry).toBeGreaterThan(20);
  }, 20_000);

  it.each(['idle', 'carry', 'ready', 'blowing'] as const)('draws one %s picture for a standing man in reduced motion, and leaves a moving one alone', action => {
    const s = opening.shots[20]!, man = s.players[0]!;
    const show = (extra: Partial<PitchPicture>) => standing({ ...idle, action, possession: action === 'carry', ...extra }, man, man, s, 1, true);
    const keys = [0, 1].flatMap(frame => [{}, { breathe: true }, { blink: true }]
      .map(extra => frameKey(wearer, show({ frame, ...extra } as Partial<PitchPicture>), 0, 88)));
    expect(new Set(keys).size).toBe(1);
    const moving = { ...idle, action, frame: 1, strideFrame: 3 };
    expect(standing(moving, man, man, s, 1, true)).toBe(moving);
  });

  it('starts a gesture from its beginning when the ball goes dead, however the clock stood', () => {
    const s = opening.shots[20]!;
    const man = { ...s.players.find(q => q.side === 'away')!, speed: 0 };
    for (let slot = 0; slot < 9; slot++) for (const since of [1, 517, 3834]) {
      const p = { ...man, slot };
      const shown = Array.from({ length: 60 }, (_, i) =>
        standing(idle, p, p, { ...s, tick: since + i, phase: { kind: 'penalty', since } }, 1, false).stand);
      const first = shown.findIndex(Boolean);
      expect(first).toBeLessThan(22);
      expect(['hips', 'point']).not.toContain(shown[first]); // these two are raised first
      expect(shown.slice(first, first + 16).every(Boolean)).toBe(true);
    }
  });

  it('looks the right way when the pitch is mirrored', () => {
    const s = opening.shots[20]!;
    const p = { ...s.players.find(q => q.side === 'away')!, speed: 0, x: s.ball.x + 10, y: s.ball.y };
    let looks = 0;
    for (const dir of [1, -1]) for (let tick = 1; tick < 1500; tick++) {
      const { stand } = standing(idle, p, p, { ...s, tick }, dir, false);
      if (stand !== 'lookAhead' && stand !== 'lookBehind') continue;
      looks++;
      expect(stand === 'lookAhead').toBe(screenHeading(-10, 0, dir).x > 0);
    }
    expect(looks).toBeGreaterThan(40);
  });

  it('ends the gesture as soon as he moves, kicks, or a kick-off is in the air', () => {
    const s = opening.shots[20]!;
    const p = { ...s.players.find(q => !s.ball.holder || q.side !== s.ball.holder.side)!, speed: 0 };
    const at = Array.from({ length: 200 }, (_, i) => ({ ...s, tick: i + 1 })).find(t => standing(idle, p, p, t, 1, false).stand)!;
    expect(at).toBeDefined();
    expect(standing(idle, { ...p, speed: .4 }, p, at, 1, false)).toEqual(idle);
    expect(standing(idle, p, { ...p, speed: .4 }, at, 1, false)).toEqual(idle);
    expect(standing(idle, { ...p, kick: { startedTick: 1, strikeTick: 5, untilTick: 9, kind: 'punt' } }, p, at, 1, false)).toEqual(idle);
    const flight = { via: 'kick' as const, from: { x: 50, y: 30 }, to: { x: 80, y: 30 }, startedTick: 1, arrivesTick: 60, fromLift: 0 };
    expect(standing(idle, p, p, { ...at, ball: { ...at.ball, flight } }, 1, false)).toEqual(idle);
  });

  it('keeps both boots planted and draws each movement differently from every side', () => {
    for (const facing of ['front', 'back', 'side'] as const) {
      const base = matchPose(look, { ...idle, facing }, 0);
      const pictures = new Set<string>(), keys = new Set<string>();
      for (const stand of [undefined, ...STANDS]) {
        if (facing === 'side' && stand === 'lookAhead') continue; // already in profile
        const p: PitchPicture = { ...idle, facing, ...(stand ? { stand } : {}) };
        const q = matchPose(look, p, 0);
        expect([q.near.ankle, q.far.ankle]).toEqual([base.near.ankle, base.far.ankle]);
        keys.add(frameKey(wearer, p, 0, 88));
        pictures.add(Buffer.from(drawFrame(wearer, p, 0, 88).data).toString('base64'));
      }
      expect(pictures.size).toBe(facing === 'side' ? STANDS.length : STANDS.length + 1);
      expect(keys.size).toBe(pictures.size);
    }
  });

  it('reuses a turned head without changing a pixel', () => {
    const heads: HeadStore = new FrameStore(24, 500_000);
    for (const facing of ['front', 'back', 'side'] as const) for (const stand of [undefined, 'lookAhead', 'lookBehind', undefined] as const) {
      const p: PitchPicture = { ...idle, facing, ...(stand ? { stand } : {}) };
      expect(drawFrame(wearer, p, 0, 88, heads).data).toEqual(drawFrame(wearer, p, 0, 88).data);
    }
    expect(heads.stats().hits).toBeGreaterThan(0);
  }, 20_000);
});
