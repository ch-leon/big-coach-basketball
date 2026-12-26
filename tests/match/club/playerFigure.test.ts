import { describe, expect, it } from 'vitest';
import { drillPlayerAppearance } from '../../../src/art/drillPlayer';
import { motionFor, playerFigure, sheetFigure, shotFormFor, statureFor } from '../../../src/art/playerFigure';
import { appearanceFor } from '../../../src/art/prototype/player';
import type { Player } from '../../../src/core/state';
import { generatePlayer, POSITIONS } from '../../../src/data/player';
import { profileAppearanceKey } from '../../../src/data/playerAppearance';
import { hoopsSides, teamSheetFromSquad } from '../../../src/match/club/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { hooperAnchors } from '../../../src/match/hoops/view/art/hooper/body';
import { clubLook, hooperMen } from '../../../src/match/hoops/view/art/hooper/cast';
import { VIEWS } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';
import type { TeamSheet } from '../../../src/sim/events';
import { growAtRollover } from '../../../src/systems/growth';
import { makeRng } from '../../../src/utils/rng';

const rng = makeRng(26);
const squad = Array.from({ length: 10 }, (_, i) => generatePlayer(rng, { position: POSITIONS[i % 5]! }));
const guard = { ...squad[0]!, heightCm: 190, appearanceKey: profileAppearanceKey('v1-local-010') };
const them = teamSheetFromSquad(squad.map(p => ({ ...p, id: 'other-' + p.id })), 'other', 'Other', ['#cccccc', '#222222']);

function team(p: Player, slot: number, club = 'us') {
  const ten = squad.slice();
  ten[0] = ten[slot]!;
  ten[slot] = p;
  return teamSheetFromSquad(ten, club, club, ['#cc2222', '#ffffff'], {
    starters: ten.slice(0, 5), bench: ten.slice(5), rotation: 'standard',
  });
}

function cast(us: TeamSheet, away = false, number = 7) {
  const sides = away ? hoopsSides(them, us) : hoopsSides(us, them);
  const id = sides.men.findIndex(m => m.entry?.id === guard.id);
  const { men } = new HoopsSim(sides.home, sides.away, 7).snapshot();
  men[id]!.num = number;
  return { id, ...hooperMen(men, m => sheetFigure(sides.men[m.id]?.entry, m.rosterKey))[id]! };
}

describe('a club player’s own figure (#200)', () => {
  it('keeps the same face, build and shoes across cover, bench, both kits, changed shirt and transfer', () => {
    const first = cast(team(guard, 0));
    expect(first.id).toBe(0);
    const covered = cast(team({ ...guard, name: 'New Name' }, 3), true, 39);
    expect(covered.id).toBe(13);
    expect(covered.strip).not.toEqual(first.strip);
    const reserve = cast({ ...team(guard, 5, 'new-club'), name: 'Renamed' }, false, 42);
    expect(reserve.id).toBeGreaterThanOrEqual(5);
    expect(covered.look).toEqual({ ...first.look, number: 39 });
    expect(reserve.look).toEqual({ ...first.look, number: 42 });
    expect(first.look).toEqual({ ...appearanceFor(guard.appearanceKey), shotForm: shotFormFor(guard.appearanceKey), motion: motionFor(guard.appearanceKey), stature: -3, number: 7 });
    const { appearanceKey: _key, ...legacy } = guard;
    expect(cast(team(legacy, 4)).look).toEqual({ ...appearanceFor(legacy.id), shotForm: shotFormFor(legacy.id), motion: motionFor(legacy.id), stature: -3, number: 7 });
  });

  it('shows a real rollover on the next sheet and drill while replay keeps the earlier height', () => {
    const replay = team(guard, 0);
    const grown = growAtRollover({ ...guard, age: 19, growth: { fromCm: 190, finalCm: 192, nextSeason: 2 } }, 2);
    expect(grown.heightCm).toBe(192);
    const next = cast(team(grown, 0)).look;
    expect(next.stature).toBe(1);
    expect(cast(replay).look).toEqual({ ...next, stature: -3 });
    expect(clubLook(drillPlayerAppearance(grown.id, grown), 7)).toEqual(next);
    expect(drillPlayerAppearance(guard.id, guard).stature).toBe(-2);
  });

  it('uses three steps, with a neutral fallback for a missing historical height', () => {
    expect([150, 190, 191, 202, 203, 240, undefined].map(statureFor)).toEqual([-2, -2, 0, 0, 2, 2, 0]);
    const old = { name: 'Generated', position: 'PG' as const };
    expect(sheetFigure(old, 'rival/0')).toEqual(sheetFigure({ ...old, position: 'C' }, 'rival/0'));
    expect(sheetFigure(old)?.stature).toBe(0);
  });

  it('keeps feet planted and both grips attached in both directions as the crown rises, including on the bench', () => {
    const looks = [186, 198, 207].map(cm => clubLook(playerFigure(guard.appearanceKey, cm), 7));
    for (const view of VIEWS) for (const left of [true, false]) for (const anim of ['hold', 'seat'] as const) {
      const picture = { anim, view, left, frame: 0, moving: false, ball: anim === 'hold' };
      const poses = looks.map(look => hooperPose(look, picture));
      const anchors = looks.map(look => hooperAnchors(look, picture));
      expect(anchors[0]!.crown.y).toBeGreaterThan(anchors[1]!.crown.y);
      expect(anchors[1]!.crown.y).toBeGreaterThan(anchors[2]!.crown.y);
      for (const p of poses) {
        expect(p.near.ankle).toEqual(poses[0]!.near.ankle);
        expect(p.far.ankle).toEqual(poses[0]!.far.ankle);
        if (anim === 'seat') expect(p.hip).toEqual(poses[0]!.hip);
      }
      if (anim === 'hold') for (const a of anchors) for (const hand of [a.nearHand, a.farHand]) {
        expect(Math.hypot(hand.x - a.ball.x, hand.y - a.ball.y)).toBeLessThan(10);
      }
    }
  });
});
