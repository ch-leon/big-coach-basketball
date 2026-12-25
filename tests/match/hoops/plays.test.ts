// tests/match/hoops/plays.test.ts — set plays (spec §7): a side with none on its sheet plays as it
// always did; each play starts, and works or breaks down, for the man it is for; and the lab shows them.
import { describe, expect, it } from 'vitest';
import { attackDir, distToHoop, hoopOf } from '../../../src/match/hoops/court';
import { playParams, playShown, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { MOST_PLAYS, PLAY_IDS, PLAYS, ROLES, STARTER_PLAYS } from '../../../src/match/hoops/plays/book';
import { askForPlay, castFor, bestPlay, offScreenContest, sealContest, suitOf } from '../../../src/match/hoops/plays/run';
import { shotSituationFor } from '../../../src/match/hoops/phases/shot';
import { toward } from '../../../src/match/hoops/positions';
import { playTallies } from '../../../src/match/hoops/plays/show';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides, parseTeamId, withPlays } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { markOf } from '../../../src/match/hoops/state';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { dashes, MARK } from '../../../src/match/hoops/view/playMarks';

const share = (f: (roll: number) => boolean): number => Array.from({ length: 1000 }, (_, i) => f((i + 0.5) / 1000)).filter(Boolean).length / 10;

describe('the book', () => {
  it('gives every man in every play a place on the floor, in the half they attack', () => {
    for (const id of PLAY_IDS) {
      const { spots, steps } = PLAYS[id];
      for (const s of [...ROLES.map((r) => spots[r]), ...steps.flatMap((x) => Object.values(x.to ?? {}))]) {
        expect(s.depth).toBeGreaterThan(0);
        expect(s.depth).toBeLessThan(HOOPS.court.length / 2);
        expect(Math.abs(s.across)).toBeLessThan(HOOPS.court.width / 2);
      }
      expect(steps[0]!.act.kind).toBe('set');
    }
    expect(new Set(PLAY_IDS.map((id) => PLAYS[id].family)).size).toBe(4);
  });

  it('picks the best man for it, and uses all five once', () => {
    const { home, away } = labSides('red', 'blue');
    home.players[2]!.stats.shooting = 99;
    const { players } = new HoopsSim(home, away, 1).state;
    for (const id of PLAY_IDS) expect(new Set(Object.values(castFor(players.slice(0, 5), PLAYS[id]))).size).toBe(5);
    expect(castFor(players.slice(0, 5), PLAYS.stagger).star).toBe(2);
  });
});

describe('the defence’s answers', () => {
  it('a screen and a seal work in their shares, less against a better man and each time they have been seen', () => {
    expect(share((r) => offScreenContest(r, { edge: 0, plan: 0, seen: 0, suit: 0 }))).toBeCloseTo(HOOPS.play.screened, 0);
    expect(share((r) => offScreenContest(r, { edge: -10, plan: 0, seen: 0, suit: 0 }))).toBeLessThan(HOOPS.play.screened);
    expect(share((r) => offScreenContest(r, { edge: 0, plan: 0, seen: 2, suit: 0 }))).toBeCloseTo(HOOPS.play.screened - 2 * HOOPS.play.known, 0);
    expect(share((r) => sealContest(r, { edge: 0, seen: 0, suit: 0 }))).toBeCloseTo(HOOPS.play.sealed, 0);
    expect(share((r) => sealContest(r, { edge: 5, seen: 0, suit: 0 }))).toBeGreaterThan(HOOPS.play.sealed);
  });
});

describe('how a play suits a side', () => {
  const suits = (id: string, play: (typeof PLAY_IDS)[number]): number => {
    const { home, away } = labSides(id, 'blue');
    return suitOf(new HoopsSim(home, away, 1).state.players.slice(0, 5), PLAYS[play]);
  };

  it('a squad built for a play suits it, one built for something else does not, and an ordinary one is in between', () => {
    expect(suits('red.forinside', 'feed')).toBeGreaterThan(suits('red', 'feed') + 3);
    expect(suits('red.forperimeter', 'feed')).toBeLessThan(suits('red', 'feed') - 3);
    expect(suits('red.forperimeter', 'stagger')).toBeGreaterThan(suits('red', 'stagger') + 3);
    expect(suits('red.forgun', 'clearout')).toBeGreaterThan(suits('red', 'clearout') + 3);
    for (const id of PLAY_IDS) expect(Math.abs(suits('red', id))).toBeLessThan(4);
  });

  it('moves how often its screen and its seal work', () => {
    expect(share((r) => offScreenContest(r, { edge: 0, plan: 0, seen: 0, suit: 5 }))).toBeCloseTo(HOOPS.play.screened + 5 * HOOPS.play.suit, 0);
    expect(share((r) => sealContest(r, { edge: 0, seen: 0, suit: -5 }))).toBeCloseTo(HOOPS.play.sealed - 5 * HOOPS.play.suit, 0);
  });

  it('counts in the match: a side that suits a play brings it off more often than one that does not', () => {
    const works = (id: string): number => {
      let run = 0, on = 0;
      for (let seed = 1; seed <= 16; seed++) {
        const { home, away } = labSides(id, 'blue');
        const t = playTallies(runMatch(home, away, { seed }).events).home.feed!;
        run += t?.run ?? 0;
        on += t?.on ?? 0;
      }
      return on / run;
    };
    expect(works('red.forinside.feed')).toBeGreaterThan(works('red.forperimeter.feed') + 0.2);
    // Without it the two are closer: his man is still easier to seal.
    const undo = applyHoops({ 'play.suit': 0, 'play.suitDrive': 0 });
    const plain = works('red.forinside.feed') - works('red.forperimeter.feed');
    undo();
    expect(works('red.forinside.feed') - works('red.forperimeter.feed')).toBeGreaterThan(plain + 0.1);
  }, 60_000);

  it('a shot in close that a play made is a better one, and a lob is not', () => {
    const st = new HoopsSim(labSides('red', 'blue').home, labSides('red', 'blue').away, 1).state;
    const p = st.players[3]!;
    const at = toward(hoopOf('home'), p.body.pos, 1);
    const plan = (oop: boolean): number => shotSituationFor(st, p, at, 'dribble', false, oop).plan!;
    const [before, lob] = [plan(false), plan(true)];
    st.offence = 'home';
    st.play = { id: 'clearout', possession: st.possession, cast: castFor(st.players.slice(0, 5), PLAYS.clearout), suit: 0, turn: 1, started: true, step: 0, since: 0, tried: 0, free: false, on: true };
    expect(plan(false) - before).toBeCloseTo(HOOPS.play.look, 6);
    expect(plan(true)).toBeCloseTo(lob, 6);
    st.play.on = false;
    expect(plan(false)).toBeCloseTo(before, 6);
  });

  it('is what a coach the match plays for goes by', () => {
    const best = (id: string): string | undefined => {
      const { home, away } = labSides(id, 'blue');
      return bestPlay(new HoopsSim(home, away, 1).state, 'home');
    };
    expect(best('red.forinside.stagger.feed')).toBe('feed');
    expect(best('red.forperimeter.feed.stagger')).toBe('stagger');
    expect(best('red')).toBeUndefined();
  });
});

describe('in the match', () => {
  it('a side with no plays runs none, whatever the play knobs say', () => {
    const { home, away } = labSides('red', 'blue');
    const plain = runMatch(home, away, { seed: 3 });
    const undo = applyHoops({ 'play.call': 100, 'play.dead': 100, 'play.follow': 0.1, 'play.spread': 90 });
    try {
      expect(runMatch(home, away, { seed: 3 }).events).toEqual(plain.events);
    } finally {
      undo();
    }
    expect(plain.events.some((e) => e.kind === 'play')).toBe(false);
  });

  it.each(PLAY_IDS)('%s is run, and seen to work and to break down, ending each time in one or the other', (id) => {
    let on = 0;
    let off = 0;
    let points = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const { home, away } = labSides(`red.${id}`, 'blue');
      const { events } = runMatch(home, away, { seed });
      let open: HoopsEvent | null = null;
      for (const e of events) {
        if (e.kind !== 'play') continue;
        expect(e.side).toBe('home');
        expect(e.play).toBe(id);
        expect(open === null).toBe(e.detail === 'start');
        open = e.detail === 'start' ? e : null;
        if (e.detail === 'on') on++;
        else if (e.detail !== 'start') off++;
      }
      expect(open).toBeNull();
      const t = playTallies(events);
      points += t.home[id]?.points ?? 0;
      expect(t.away).toEqual({});
    }
    expect(on).toBeGreaterThan(2);
    expect(off).toBeGreaterThan(2);
    expect(points).toBeGreaterThan(0);
  }, 60_000);

  it('Special Delivery ends in an alley-oop, and Traffic Jam in a corner three by the man it is for', () => {
    const after = (id: 'backdoor' | 'stagger', ok: (e: HoopsEvent, star: number) => boolean): number => {
      let n = 0;
      let good = 0;
      for (let seed = 1; seed <= 16; seed++) {
        const { home, away } = labSides(`red.${id}`, 'blue');
        const { events } = runMatch(home, away, { seed });
        events.forEach((e, i) => {
          if (e.kind !== 'play' || e.detail !== 'on') return;
          const shot = events.slice(i).find((x) => x.kind === 'shot' || x.kind === 'possession' || x.kind === 'foul');
          n++;
          if (shot?.kind === 'shot' && ok(shot, e.player!)) good++;
        });
      }
      expect(n).toBeGreaterThan(5);
      return good / n;
    };
    expect(after('backdoor', (e, star) => e.oop === true && e.player === star)).toBeGreaterThan(0.6);
    expect(after('stagger', (e, star) => e.zone === 'corner' && e.player === star)).toBeGreaterThan(0.7);
  }, 60_000);

  it('the screener in Up High rolls to the rim, whatever the defence does', () => {
    const undo = applyHoops({ 'play.call': 300, 'play.dead': 300 });
    let used = 0;
    let rolled = 0;
    try {
      for (let seed = 1; seed <= 6; seed++) {
        const { home, away } = labSides('red.highscreen', 'blue');
        const sim = new HoopsSim(home, away, seed);
        let roller = -1;
        let from = 0;
        let near = 99;
        const close = (): void => {
          // Given a second to get there.
          if (roller >= 0 && sim.tick - from >= 20) {
            used++;
            if (near < 3) rolled++;
          }
          roller = -1;
        };
        while (!sim.finished) {
          const mine = sim.state.play?.started;
          sim.step();
          const st = sim.state;
          const e = sim.snapshot().events.find((x) => x.kind === 'screen');
          if (st.phase.kind !== 'half-court' && st.phase.kind !== 'shot') close();
          if (e && mine) [roller, from, near] = [e.player!, sim.tick, 99];
          if (roller >= 0) near = Math.min(near, distToHoop(st.players[roller]!.body.pos, attackDir('home')));
        }
      }
    } finally {
      undo();
    }
    expect(used).toBeGreaterThan(20);
    expect(rolled / used).toBeGreaterThan(0.6);
  }, 60_000);

  it('the man with the ball can be stripped, or fouled on a reach, while a play is set up', () => {
    const undo = applyHoops({ 'play.call': 300, 'play.dead': 300, 'steal.reachRate': 100 });
    let n = 0;
    try {
      const { home, away } = labSides('red.feed', 'blue');
      const sim = new HoopsSim(home, away, 2);
      while (!sim.finished) {
        const run = sim.state.play;
        const busy = sim.state.phase.kind === 'half-court' && (sim.state.phase.drive || sim.state.phase.post);
        sim.step();
        if (run?.started && !busy && sim.snapshot().events.some((e) => e.kind === 'steal' || (e.kind === 'foul' && e.detail === 'reach'))) n++;
      }
    } finally {
      undo();
    }
    expect(n).toBeGreaterThan(0);
  }, 30_000);

  it('a play the coach asks for is run once, on the next trip that comes to a set', () => {
    const { home, away } = labSides('red', 'blue');
    const sim = new HoopsSim(home, away, 5);
    askForPlay(sim.state, 'feed', 'home');
    const plays: HoopsEvent[] = [];
    while (!sim.finished) {
      sim.step();
      plays.push(...sim.snapshot().events.filter((e) => e.kind === 'play'));
    }
    expect(plays.filter((e) => e.detail === 'start').map((e) => [e.side, e.play])).toEqual([['home', 'feed']]);
  });

  it('is the same match from the same seed, and nobody is left matched up wrong', () => {
    const { home, away } = labSides('red.plays', 'blue.stagger.pop.clearout.zone');
    expect(runMatch(home, away, { seed: 8 }).events).toEqual(runMatch(home, away, { seed: 8 }).events);
    const sim = new HoopsSim(home, away, 8);
    let wrong = 0;
    let shown = 0;
    while (!sim.finished) {
      sim.step();
      const st = sim.state;
      if (st.players.some((p) => markOf(st, markOf(st, p)) !== p)) wrong++;
      const v = sim.snapshot().play;
      if (!v) continue;
      shown++;
      expect(v.side).toBe(st.offence);
      expect(v.runs.every((r) => st.players[r.player]!.side === v.side && r.path.length > 0)).toBe(true);
    }
    expect(wrong).toBe(0);
    expect(shown).toBeGreaterThan(50);
  }, 30_000);
});

describe('in the lab', () => {
  it('reads plays from a team id, three at most', () => {
    expect(parseTeamId('red72.feed.zone').plays).toEqual(['feed']);
    expect(parseTeamId('red.plays').plays).toEqual(STARTER_PLAYS);
    expect(parseTeamId(`red.${PLAY_IDS.join('.')}`).plays).toHaveLength(MOST_PLAYS);
    expect(parseTeamId('red').plays).toBeUndefined();
    expect(withPlays('red72.feed.zone', ['pop'])).toBe('red72.zone.pop');
  });

  it('the picker puts a play in, runs it every time down, and takes it and its knobs out again', () => {
    const p = parseHoopLabHash('#hooplab?seed=4&home=red.zone&away=blue&knobs=shot.three:40');
    const one = playParams(p, 'backdoor');
    expect([one.home, one.away, playShown(one)]).toEqual(['red.zone.backdoor', 'blue', 'backdoor']);
    expect(one.knobs).toMatchObject({ 'shot.three': 40, 'play.call': 300 });
    const both = playParams(one, 'plays');
    expect([both.home, both.away, playShown(both)]).toEqual(['red.zone.plays', 'blue.plays', 'plays']);
    expect(both.knobs).toEqual({ 'shot.three': 40 });
    expect(playParams(both, '')).toMatchObject({ home: 'red.zone', away: 'blue', knobs: { 'shot.three': 40 } });
  });

  it('a route is chalked from clear of his feet to its end, and still on the floor as he runs it', () => {
    const to = { x: 100, y: 0 };
    const far = dashes({ x: 0, y: 0 }, to, MARK.clear);
    expect(far[0]!.x2).toBe(100);
    expect(far[far.length - 1]!.x1).toBeGreaterThanOrEqual(MARK.clear);
    expect(dashes({ x: 30, y: 0 }, to, MARK.clear)[0]).toEqual(far[0]);
    expect(dashes({ x: 95, y: 0 }, to, MARK.clear)).toEqual([]);
  });
});
