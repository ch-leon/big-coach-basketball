// The lab's #212 comparison. Replay to the same screens at either basket, including a
// fractional frame when the runner knows the decision but the people watching don't.
import { describe, expect, it } from 'vitest';
import { Runner } from '../../../src/match/core/engine';
import { labSides } from '../../../src/match/hoops/sheets';
import { hoopsFactory } from '../../../src/match/hoops/sim';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { lookAt, newPick, readMoments } from '../../../src/match/hoops/view/anim';
import { pictureKey } from '../../../src/match/hoops/view/art/hooper/frames';
import { holding, screenAction } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';
import { Stage } from '../../../src/match/hoops/view/stage';

function lab(home = 'red') {
  const teams = labSides(home, 'blue');
  const r = new Runner<HoopsSnapshot>(hoopsFactory(teams.home, teams.away), 7);
  const stage = new Stage(r.cur);
  const picture = (i: number) => stage.bodies[i]!.picture;
  function seek(tick: number, alpha = 1) {
    r.seek(tick);
    readMoments(r.history, tick, stage.moments, r.cur.men);
    stage.update(r.prev, r.cur, alpha, 0, true, r.history);
    return r.cur;
  }
  return { stage, seek, picture };
}

describe('using a ball screen', () => {
  it('shortens a moving step from the call, braces on the decision and turns only on the cut', () => {
    const { seek, picture, stage } = lab();
    const sequence = [658, 663, 664, 665, 670, 673].map((tick) => {
      const s = seek(tick);
      expect(stage.bodies.filter((b) => holding(b.picture))).toHaveLength(1);
      if (tick === 664) {
        expect(s.screen).toMatchObject({ by: 4, user: 0, choice: 'under' });
        expect(picture(4).moving).toBe(true);
        expect(picture(5).anim).toBe('drop');
        expect(picture(0).anim).toBe('protect');
      }
      return picture(4).anim;
    });
    expect(sequence).toEqual(['run', 'brace', 'brace', 'roll', 'roll', 'run']);
    expect(picture(0).anim).toBe('pass');
    expect(seek(717).ball).toMatchObject({ kind: 'pass', fate: 'thrown-away' });
    expect(stage.bodies.some((b) => screenAction(b.picture.anim))).toBe(false);
  });

  it('keeps a stationary base wide and still, with a separate moving picture in the cache', () => {
    const { seek, picture, stage } = lab();
    seek(664);
    const p = { ...picture(4), moving: false, frame: 0 };
    const pose = (frame: number, moving: boolean) => hooperPose(stage.bodies[4]!.hooper.look, { ...p, frame, moving });
    const feet = pose(0, false);
    expect(feet.far.ankle[0] - feet.near.ankle[0]).toBeGreaterThan(60);
    for (let frame = 1; frame < 8; frame++) {
      expect(pose(frame, false).near.ankle).toEqual(feet.near.ankle);
      expect(pose(frame, false).far.ankle).toEqual(feet.far.ankle);
    }
    expect(pose(2, true).near.ankle[1]).toBeLessThan(feet.near.ankle[1]);
    expect(pictureKey(p)).not.toEqual(pictureKey({ ...p, moving: true }));
  });

  it('switches only at the event and turns each defender towards his actual new mark', () => {
    const { seek, picture } = lab();
    const old = seek(3293).screen!;
    seek(3294, 0.99);
    expect(picture(old.onBig).anim).not.toBe('switch');
    expect(picture(old.onBall).anim).not.toBe('switch');
    const s = seek(3294);
    expect(s.screen).toMatchObject({ choice: 'switch', onBall: old.onBig, onBig: old.onBall });
    for (const [id, target] of [[old.onBall, old.by], [old.onBig, old.user]] as const) {
      expect(picture(id).anim).toBe('switch');
      const v = { x: 0, y: 0 };
      lookAt(s, id, { ...newPick(), anim: 'switch' }, v);
      const from = s.players[id]!.at, to = s.players[target]!.at;
      expect(v).toEqual({ x: to.x - from.x, y: to.y - from.y });
    }
  });

  it('shows the hedge only when the big steps out to help', () => {
    const { seek, picture } = lab();
    const sc = seek(3053).screen!;
    expect(sc.choice).toBe('hedge');
    expect(picture(sc.onBig).anim).not.toBe('hedge');
    expect(seek(3054).players[sc.onBig]!.job).toBe('help');
    expect(picture(sc.onBig).anim).toBe('hedge');
  });

  it('follows the actual cut and drive on Up High and stops on a broken play', () => {
    const { seek, picture, stage } = lab('red.highscreen');
    const sc = seek(93).screen!;
    expect(sc.choice).toBe('over');
    expect(picture(sc.onBall).anim).toBe('trail');
    expect(seek(94).players[sc.by]!.job).toBe('cut');
    expect(picture(sc.by).anim).toBe('roll');
    expect(picture(sc.user).anim).toBe('dribble');
    expect(seek(7823).events.some((e) => e.kind === 'play' && e.detail === 'covered')).toBe(true);
    expect(stage.bodies.some((b) => screenAction(b.picture.anim))).toBe(false);
    seek(93);
    expect(picture(sc.onBall).anim).toBe('trail');
  });
});
