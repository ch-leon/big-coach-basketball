import { describe, expect, it } from 'vitest';
import { dunkFor, sheetFigure } from '../../../src/art/playerFigure';
import { Runner } from '../../../src/match/core/engine';
import { labSides } from '../../../src/match/hoops/sheets';
import { hoopsFactory } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { readMoments } from '../../../src/match/hoops/view/anim';
import { callFor, DUNK_STYLES, STYLES, styleOf } from '../../../src/match/hoops/view/show/styles';
import { Stage } from '../../../src/match/hoops/view/stage';

const { home, away } = labSides('red', 'blue');
const factory = hoopsFactory(home, away);
const shot = (tick: number, man: number): HoopsEvent =>
  ({ tick, kind: 'shot', player: 4, man, side: 'home', zone: 'rim', contest: 'open', text: '' });

function draw(r: Runner<HoopsSnapshot>, stage: Stage) {
  const { history, prev, cur } = r;
  readMoments(history, cur.tick, stage.moments, cur.men, stage.dunks);
  stage.update(prev, cur, 1, 0, true, history);
  return stage.show;
}

describe('signature finishes', () => {
  it('lets each of the eight be a favourite and keeps the contest and reel in charge', () => {
    const signatures = new Set(Array.from({ length: 100 }, (_, i) => dunkFor('career/' + i)));
    expect(signatures).toEqual(new Set(DUNK_STYLES));
    for (const style of DUNK_STYLES) {
      const e = { ...shot(1, 2), style };
      expect(styleOf([e, { ...e, kind: 'make', dunk: true }, { ...e, tick: 50 }], 2)).toBe(style);
    }
  });

  it('takes the permanent look over roster position and keeps it on a new sheet', () => {
    const entry = { id: 'original', name: 'A', position: 'PG' as const, appearanceKey: 'red/2' };
    const s = factory(1).snapshot();
    const club = new Stage(s, m => m.id === 4 ? sheetFigure(entry, m.rosterKey) : null);
    const moved = new Stage(s, m => m.id === 19 ? sheetFigure({ ...entry, id: 'transfer', position: 'C' }, m.rosterKey) : null);
    const history = [shot(100, 4)];
    expect(styleOf(history, 0, s.men, new Stage(s).dunks)).toBe('reverse');
    expect(styleOf(history, 0, s.men, club.dunks)).toBe('windmill');
    expect(styleOf([{ ...shot(105, 19), side: 'away', player: 9 }], 0, s.men, moved.dunks)).toBe('windmill');
  });

  it('uses the reserve actually on court, after a seek and a fresh start', () => {
    const r = new Runner(factory, 7);
    const stage = new Stage(r.cur);
    expect(stage.dunks.preferred[14]).toBe('windmill');
    expect(stage.dunks.preferred[19]).toBe('tomahawk');
    r.seek(6478);
    const events = structuredClone(r.history);
    expect(r.cur.players[9]!.man).toBe(19);
    expect(draw(r, stage)).toMatchObject({ who: 9, part: 'air', style: 'tomahawk' });
    expect(stage.bodies[9]!.picture.anim).toBe('dunkOne');
    expect(r.history).toEqual(events);
    r.seek(6485);
    expect(draw(r, stage)).toMatchObject({ who: 9, part: 'after', style: 'tomahawk' });
    expect(callFor(stage.moments.style, false, 6485)).toBe('CHOPPED IT!');
    r.seek(6478);
    expect(draw(r, stage)).toEqual(draw(r, new Stage(r.cur)));
    expect(r.history).toEqual(events);
  });

  it('leaves two other made dunks between extreme tricks, even when different specialists have space', () => {
    const s = factory(1).snapshot();
    const history: HoopsEvent[] = [];
    // Each specialist would use a trick at this tick on an empty history.
    const attempts = [[1727, 0], [2238, 13], [7811, 11], [9943, 0]] as const;
    const picks = attempts.map(([tick, man]) => {
      const e = shot(tick, man);
      expect(STYLES[styleOf([e], 0, s.men)].big).toBe(3);
      history.push(e, { ...e, tick: e.tick + 10, kind: 'make', dunk: true });
      return styleOf(history, history.length - 2, s.men);
    });
    expect(picks.map(x => STYLES[x].big === 3)).toEqual([true, false, false, true]);
    expect(new Set(picks.slice(0, 3)).size).toBe(3);
    expect(styleOf([{ ...shot(7811, 11), contest: 'tight' }], 0, s.men)).not.toBe('flip');
    expect(styleOf([shot(7811, 11)], 0, s.men)).toBe('flip');
  });
});
