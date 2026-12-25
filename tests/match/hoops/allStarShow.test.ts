// The All-Star contests as they are seen: each show gets to its end, waits for the coach and for
// nobody else, agrees with the rules it is showing, and never loses the ball or a man.
import { describe, expect, it } from 'vitest';
import { TICK_S } from '../../../src/match/core/engine';
import { DUNK_STYLES } from '../../../src/match/hoops/view/show/styles';
import { outcome } from '../../../src/match/hoops/allstar/contest';
import { dunkContest } from '../../../src/match/hoops/allstar/dunks';
import type { Tier } from '../../../src/match/hoops/allstar/knobs';
import { DunkShow, ThreeShow, type StarSheets } from '../../../src/match/hoops/allstar/show';
import type { ThreePick } from '../../../src/match/hoops/allstar/threes';
import { labSides } from '../../../src/match/hoops/sheets';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { readMoments } from '../../../src/match/hoops/view/anim';
import { Stage } from '../../../src/match/hoops/view/stage';

const { home: crew, away: field } = labSides('red72', 'blue72');
const sheets: StarSheets = { field, crew };
const setup = (seed: number) => ({ seed, field: field.players.slice(0, 4), ours: 0 });
/** Two and a half minutes: a contest is about one. */
const LONGEST = 150 / TICK_S;

function sane(s: HoopsSnapshot): void {
  // (One check a tick: an `expect` for every man is most of a minute.)
  const lost = s.players.filter(({ at }) => !(at.x > -3 && at.x < 32 && at.y > -1 && at.y < 16.3));
  if (lost.length) throw Error(`tick ${s.tick}: ${lost.map((p) => `${p.name} at ${p.at.x}, ${p.at.y}`).join('; ')}`);
}

describe('the dunk contest on the court', () => {
  it('waits for each of the coach’s picks, then plays to the podium', () => {
    const kinds = new Set<string>();
    let flops = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const picks: Tier[] = [];
      const show = new DunkShow(sheets, setup(seed), picks);
      let asked = 0;
      while (show.part !== 'podium' && show.tick < LONGEST) {
        show.step();
        const s = show.snapshot();
        sane(s);
        for (const e of s.events) { if (e.dunk) kinds.add(String(e.style)); if (e.flop) flops++; }
        if (show.part === 'wait') { asked++; picks.push((['hard', 'mid', 'easy'] as const)[(seed + picks.length) % 3]!); }
      }
      expect(show.part, `seed ${seed}`).toBe('podium');
      expect(asked).toBeGreaterThanOrEqual(2);
      expect(outcome(setup(seed), { event: 'dunk', dunks: picks })!.places).toEqual(dunkContest(seed, setup(seed).field, 0, picks).places);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(DUNK_STYLES.length - 1);
    expect(flops).toBeGreaterThan(10);
  });
  it('stands still until he picks', () => {
    const show = new DunkShow(sheets, setup(2), []);
    for (let i = 0; i < LONGEST; i++) show.step();
    expect(show.part).toBe('wait');
  });
  it('is drawn with every man and the ball somewhere, makes and flops alike', () => {
    const show = new DunkShow(sheets, setup(4), ['hard', 'hard', 'hard', 'hard']);
    let prev = structuredClone(show.snapshot());
    const stage = new Stage(prev);
    const history: HoopsEvent[] = [];
    while (show.part !== 'podium' && show.tick < LONGEST) {
      show.step();
      const cur = structuredClone(show.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments, cur.men);
      for (let k = 0; k < 3; k++) {
        stage.update(prev, cur, k / 3, 1 / 60, prev.tick === 0 && k === 0);
        expect(stage.bodies.every((b) => Number.isFinite(b.x) && Number.isFinite(b.ground))).toBe(true);
      }
      prev = cur;
    }
    expect(show.part).toBe('podium');
  });
});

describe('the shootout on the court', () => {
  it('waits for the money rack and the pace, then plays to the podium', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let pick: ThreePick | null = null;
      const show = new ThreeShow(sheets, setup(seed), () => pick);
      let waited = false;
      while (show.part !== 'podium' && show.tick < LONGEST * 1.5) {
        show.step();
        sane(show.snapshot());
        if (show.part === 'wait') { waited = true; pick = { rack: seed % 5, pace: (['quick', 'steady', 'slow'] as const)[seed % 3]! }; }
      }
      expect(show.part, `seed ${seed}`).toBe('podium');
      expect(waited).toBe(true);
    }
  });
});
