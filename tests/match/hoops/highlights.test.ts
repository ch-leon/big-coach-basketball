// tests/match/hoops/highlights.test.ts — the match in a minute and a half: which moments
// are picked, how long they take, and that cutting between them changes nothing about
// the match, sounds nothing that was skipped and pops nothing up from it.
import { beforeAll, describe, expect, it } from 'vitest';
import { clipAt, cutFrom, joinClips, pickMoments, REEL, reelSeconds, runsOf, stopsOf, type Clip } from '../../../src/match/hoops/highlights/moments';
import type { MatchRecord } from '../../../src/match/hoops/highlights/record';
import { Watch } from '../../../src/match/hoops/highlights/watch';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import type { Side } from '../../../src/match/hoops/court';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { SoundBooth } from '../../../src/match/hoops/sound/booth';
import type { Speaker } from '../../../src/match/hoops/sound/player';
import { readMoments } from '../../../src/match/hoops/view/anim';
import { Stage } from '../../../src/match/hoops/view/stage';

const lab = (seed: number): HoopLabController => new HoopLabController(parseHoopLabHash(`#hooplab?seed=${seed}`));

/** The first seed from `seed` on whose reel starts with a cut: in a few, the first clip is all but at the tip. */
function cutting(seed: number): number {
  for (let s = seed; s < seed + 50; s++) if (cutFrom(pickMoments(lab(s).record()), 0) !== null) return s;
  throw new Error(`No reel that starts with a cut in 50 seeds from ${seed}`);
}
const SEED = cutting(4);
const NEXT = cutting(SEED + 1);

/** A made-up match: four quarters of 2400 ticks with the clock always running, `over` overtimes of 1200, and only the events given. */
const QUARTER = 2400;
type Given = Partial<HoopsEvent> & Pick<HoopsEvent, 'tick' | 'kind' | 'side'>;
const match = (...events: Given[]): MatchRecord => overtimes(0, ...events);
function overtimes(over: number, ...events: Given[]): MatchRecord {
  const end = QUARTER * 4 + 1200 * over;
  const score: Record<Side, number> = { home: 0, away: 0 };
  const all: HoopsEvent[] = [...events, { tick: end, kind: 'end' as const, side: 'home' as const }].map((e) => ({ text: '', ...e }));
  const marks = all.map((e) => {
    if (e.kind === 'make') score[e.side] += e.points!;
    const extra = Math.min(over, Math.floor((e.tick - QUARTER * 4) / 1200) + 1);
    const quarter = e.tick < QUARTER * 4 ? Math.floor(e.tick / QUARTER) + 1 : 4 + extra;
    const horn = quarter <= 4 ? quarter * QUARTER : QUARTER * 4 + 1200 * extra;
    return { tick: e.tick, quarter, game: (horn - e.tick) / 20, score: { ...score } };
  });
  return { events: all, marks, quarters: 4, periods: 4 + over, ticks: end, pos: Array.from({ length: 20 }, (_, i) => (['PG', 'SG', 'SF', 'PF', 'C'] as const)[i % 5]!) };
}
const ball = (tick: number, side: Side) => ({ tick, kind: 'possession' as const, side });
const make = (tick: number, side: Side, more: Partial<HoopsEvent> = {}) => ({ tick, kind: 'make' as const, side, points: 2 as const, zone: 'mid' as const, man: 0, ...more });
/** The clip that shows a tick. */
const at = (clips: readonly Clip[], tick: number): Clip | undefined => clips.find((c) => c.from <= tick && tick <= c.to);

describe('picking the moments', () => {
  it('names what made each basket worth it', () => {
    const reel = pickMoments(match(
      ball(100, 'home'), make(300, 'home', { points: 3 }),
      ball(700, 'away'), make(900, 'away', { zone: 'rim', man: 4 }),
      ball(1300, 'away'), make(1500, 'away', { fouled: true }),
      { tick: 1900, kind: 'steal', side: 'home' }, ball(1900, 'home'), make(1960, 'home', { fast: true, zone: 'rim' }),
      ball(5000, 'away'), make(5200, 'away'),
    ));
    expect(at(reel, 300)!.why).toEqual(['three']);
    expect(at(reel, 900)!.why).toEqual(['dunk']);
    expect(at(reel, 1500)!.why).toEqual(['lead', 'and-one']);
    expect(at(reel, 1960)!.why).toEqual(['lead', 'steal', 'dunk', 'fast-break']);
    expect(at(reel, 5200)!.why).toEqual(['lead', 'last-basket']);
    expect(reel.slice(-1)[0]!.why).toEqual(['full-time']);
  });

  it('shows a basket from its possession, five and a half seconds at most, and a steal from just before it', () => {
    const reel = pickMoments(match(
      ball(200, 'home'), make(400, 'home'),
      ball(1000, 'away'), make(1060, 'away'),
      { tick: 1900, kind: 'steal', side: 'home' }, ball(1900, 'home'), make(2040, 'home'),
    ));
    expect(at(reel, 400)!.from).toBe(400 - REEL.lead * 20);
    expect(at(reel, 1060)!.from).toBe(1000);
    expect(at(reel, 1900)!.from).toBe(1900 - REEL.turn * 20);
    expect(at(reel, 2040)).toBe(at(reel, 1900));
    for (const t of [400, 1060, 2040]) expect(at(reel, t)!.to).toBe(t + REEL.after * 20);
  });

  it('finds a run of eight without reply, free throws counted, and shows the basket that capped it', () => {
    const events = match(make(300, 'home'), make(700, 'home', { points: 3 }), make(1100, 'home', { points: 1, free: { n: 1, of: 1 } }), make(1500, 'home'), make(1900, 'away'), make(2100, 'home'));
    const { inRun, top } = runsOf(events.events);
    expect([...inRun]).toEqual([300, 700, 1500]);
    expect([...top]).toEqual([1500]);
    expect(at(pickMoments(events), 1500)!.why).toContain('run');
    expect(runsOf(match(make(300, 'home'), make(700, 'home', { points: 3 }), make(900, 'away')).events).top.size).toBe(0);
  });

  it('shows the plays of a close last minute, and leaves a settled one alone', () => {
    const late = 4 * QUARTER;
    const finish = [make(late - 900, 'away', { points: 1, free: { n: 1, of: 2 } }), { tick: late - 600, kind: 'steal' as const, side: 'home' as const }, { tick: late - 200, kind: 'miss' as const, side: 'away' as const, zone: 'three' as const }];
    const close = pickMoments(match(make(300, 'home'), ...finish));
    for (const e of finish) expect(at(close, e.tick)?.why, String(e.tick)).toContain('closing');
    const settled = pickMoments(match(...[300, 500, 700, 900].map((t) => make(t, 'home')), ...finish));
    for (const e of finish) expect(at(settled, e.tick), String(e.tick)).toBeUndefined();
  });

  it('puts a finished lob above any other dunk', () => {
    const lob = pickMoments(match(make(300, 'home'), make(900, 'home', { zone: 'rim', oop: true }), make(5200, 'away')));
    expect(at(lob, 900)!.why).toEqual(['alley-oop', 'dunk']);
    // Among more three-point and ones than the reel has room for, it is in.
    const busy = Array.from({ length: 28 }, (_, i) => make(300 + i * 330, i % 2 ? 'home' : 'away', { points: 3, fouled: true }));
    const reel = pickMoments(match(...busy, make(465, 'home', { zone: 'rim', oop: true })));
    expect(at(reel, 465)!.why).toContain('alley-oop');
  });

  it('in overtime shows the points that forced it, and closes on the overtime and not on the fourth', () => {
    const late = 4 * QUARTER;
    const events = [make(300, 'home'), { tick: late - 700, kind: 'steal' as const, side: 'home' as const }, make(late - 400, 'away'), make(late + 300, 'home', { points: 1, free: { n: 1, of: 1 } }), { tick: late + 700, kind: 'steal' as const, side: 'home' as const }];
    const reel = pickMoments(overtimes(1, ...events));
    expect(at(reel, late - 400)!.why).toContain('overtime');
    expect(at(reel, late - 700)).toBeUndefined();
    for (const t of [late + 300, late + 700]) expect(at(reel, t)?.why, String(t)).toContain('closing');
    // A second one: each is accounted for, and only the last is the finish.
    const again = pickMoments(overtimes(2, ...events, make(late + 900, 'away', { points: 1, free: { n: 1, of: 1 } }), make(late + 1500, 'home')));
    expect(at(again, late + 900)!.why).toEqual(['overtime']);
    expect(at(again, late + 700)).toBeUndefined();
    expect(at(again, late + 1500)!.why).toContain('closing');
  });

  it('shows the basket that won an overtime, however much came after it, and a play from one with no points', () => {
    const late = 4 * QUARTER;
    // Ahead for good early, then more in the last minute than there is room for.
    const after = Array.from({ length: 20 }, (_, i) => ({ tick: late + 330 + i * 42, kind: 'steal' as const, side: 'away' as const }));
    const won = pickMoments(overtimes(1, make(300, 'home'), make(late - 400, 'away'), ball(late + 100, 'home'), make(late + 250, 'home'), ...after));
    expect(at(won, late + 250)!.why).toContain('winner');
    const dry = pickMoments(overtimes(2, make(300, 'home'), make(late - 400, 'away'), { tick: late + 500, kind: 'miss', side: 'home', zone: 'mid' }, make(late + 1500, 'home')));
    expect(at(dry, late + 500)!.why).toEqual(['overtime']);
  });

  it('joins clips that nearly touch, in order, and changes none it was given', () => {
    const clips: Clip[] = [{ from: 500, to: 600, why: ['three'] }, { from: 100, to: 200, why: ['dunk'] }, { from: 220, to: 300, why: ['dunk', 'lead'] }];
    expect(joinClips(clips)).toEqual([{ from: 100, to: 300, why: ['dunk', 'lead'] }, { from: 500, to: 600, why: ['three'] }]);
    expect(clips[1]!.to).toBe(200);
  });

  it('cuts only from outside a clip, and not to one about to start', () => {
    const clips: Clip[] = [{ from: 100, to: 200, why: [] }, { from: 500, to: 600, why: [] }];
    expect([0, 70, 150, 200, 599, 600].map((t) => cutFrom(clips, t))).toEqual([100, null, null, 500, null, null]);
    expect([0, 100, 499, 500].map((t) => clipAt(clips, t))).toEqual([0, 1, 1, 2]);
  });
});

describe('real matches', () => {
  it('that go to overtime show every period and what forced it, and finished lobs are shown', () => {
    let lobs = 0;
    let shown = 0;
    let over = 0;
    for (let seed = 1; over < 2 || lobs < 20; seed++) {
      if (seed > 300) throw new Error(`In 300 matches: ${over} overtimes, ${lobs} finished lobs`);
      const m = lab(seed).record();
      const reel = pickMoments(m);
      const oops = m.events.filter((e) => e.kind === 'make' && e.oop);
      lobs += oops.length;
      shown += oops.filter((e) => at(reel, e.tick)).length;
      if (m.periods === m.quarters) continue;
      over++;
      expect(reelSeconds(reel), `seed ${seed}`).toBeLessThan(120);
      expect(reel.some((c) => c.why.includes('overtime')), `seed ${seed}`).toBe(true);
      for (let q = 1; q <= m.periods; q++) expect(reel.some((c) => m.marks.some((k) => k.quarter === q && c.from <= k.tick && k.tick <= c.to)), `seed ${seed} period ${q}`).toBe(true);
    }
    expect(shown / lobs).toBeGreaterThan(0.85);
  }, 120_000);

  it('take 75 to 120 seconds, in order, with the last basket and full time in every one', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const m = lab(seed).record();
      const reel = pickMoments(m);
      expect(reelSeconds(reel), `seed ${seed}`).toBeGreaterThan(75);
      expect(reelSeconds(reel), `seed ${seed}`).toBeLessThan(120);
      reel.forEach((c, i) => {
        expect(c.to).toBeGreaterThan(c.from);
        if (i) expect(c.from - reel[i - 1]!.to).toBeGreaterThan(REEL.join * 20);
      });
      const last = m.events.filter((e) => e.kind === 'make' && !e.free).slice(-1)[0]!;
      expect(at(reel, last.tick)!.why).toContain('last-basket');
      expect(reel.slice(-1)[0]!.to).toBe(m.ticks);
      expect(reel.map((c) => m.marks.filter((k) => k.tick <= c.to).slice(-1)[0]!.quarter)).toEqual(expect.arrayContaining([1, 2, 3, 4]));
      expect(pickMoments(m)).toEqual(reel);
    }
  }, 120_000);
});

const uncoached = (c: HoopLabController) => ({ runner: c.runner, record: () => c.record() });

/** The lab without its browser, run as boot.ts and the scene run them, with the way of watching on top. */
class Room {
  readonly ctrl: HoopLabController;
  readonly watch = new Watch(() => void this.cuts.push(this.ctrl.tick));
  readonly cuts: number[] = [];
  /** Ticks of the events handed to the pop-ups. */
  readonly popped: number[] = [];
  /** Every sound and crowd level, by the frame it came on. */
  readonly heard: { frame: number; tick: number; what: string }[] = [];
  readonly crowd: { frame: number; level: number }[] = [];
  /** Frames on which everything was stopped. */
  readonly hushed = new Set<number>();
  /** The first frame drawn after each cut. */
  readonly after: number[] = [];
  n = 0;
  private last = -1;
  private readonly stage: Stage;
  private readonly booth: SoundBooth;

  constructor(seed: number) {
    this.ctrl = lab(seed);
    const { runner } = this.ctrl;
    this.stage = new Stage(runner.cur);
    const speaker: Speaker = {
      play: (cue) => void this.heard.push({ frame: this.n, tick: runner.tick, what: cue.name }),
      crowd: (level) => void this.crowd.push({ frame: this.n, level }),
      hush: () => void this.hushed.add(this.n),
    };
    this.booth = new SoundBooth(speaker);
    runner.onEvents = (events) => this.popped.push(...events.map((e) => e.tick));
    // Nobody coaching: the reel runs through.
    this.watch.open(uncoached(this.ctrl));
  }

  frame(): void {
    const r = this.ctrl.runner;
    this.n++;
    const dt = 1 / 60;
    r.update(dt * 1000);
    const jumped = this.last < 0 || r.cur.tick < this.last || r.cur.tick - this.last > 12;
    this.last = r.cur.tick;
    readMoments(r.history, r.cur.tick, this.stage.moments);
    this.stage.update(r.prev, r.cur, r.alpha, r.playing ? dt * r.speed : 0, jumped);
    this.booth.frame(r, this.stage, dt);
    const cuts = this.cuts.length;
    this.watch.frame();
    if (this.cuts.length > cuts) this.after.push(this.n + 1);
  }

  playOut(): this {
    while (!this.ctrl.runner.finished) this.frame();
    return this;
  }
}

describe('watching the highlights', () => {
  let room: Room;
  let clips: Clip[];
  let record: MatchRecord;
  beforeAll(() => {
    room = new Room(SEED);
    record = room.ctrl.record();
    clips = pickMoments(record);
    room.frame();
    room.watch.choose('highlights');
    room.playOut();
  });

  it('plays each clip from its start, once, and takes as long as it says', () => {
    expect(room.cuts).toEqual(clips.map((c) => c.from));
    expect(Math.abs(room.n / 60 - reelSeconds(clips))).toBeLessThan(1);
    expect(room.watch.progress).toBe(`${clips.length} of ${clips.length}`);
  });

  it('ends on the very match the full one is', () => {
    const full = lab(SEED);
    full.seek(Infinity);
    expect(room.ctrl.runner.cur).toEqual(full.runner.cur);
    expect(room.ctrl.runner.history).toEqual(full.runner.history);
    expect(record.events).toEqual(full.runner.history);
  });

  it('has the right score wherever it cuts to', () => {
    const other = lab(SEED);
    other.runner.onStep = null;
    const w = new Watch(() => {
      const mark = record.marks.filter((k) => k.tick <= other.tick).slice(-1)[0]!;
      expect(other.runner.cur.score).toEqual(mark.score);
    });
    w.open(uncoached(other));
    w.choose('highlights');
    while (!other.runner.finished) {
      other.update(50);
      w.frame();
    }
    expect.assertions(clips.length);
  });

  it('pops up nothing from what it skipped', () => {
    expect(room.popped.length).toBeGreaterThan(clips.length);
    for (const t of room.popped) expect(clips.some((c) => t > c.from && t <= c.to + 1), String(t)).toBe(true);
  });

  it('cuts in silence: all stopped on the first frame of a clip, and nothing skipped is heard later', () => {
    expect(room.after.length).toBeGreaterThan(5);
    for (const f of room.after) {
      expect(room.hushed.has(f), String(f)).toBe(true);
      expect(room.heard.filter((h) => h.frame === f)).toEqual([]);
      expect(room.crowd.filter((c) => c.frame === f)).toEqual([]);
    }
    const makes = record.events.filter((e) => e.kind === 'make' && clips.some((c) => e.tick > c.from && e.tick <= c.to));
    expect(room.heard.filter((h) => h.what === 'net')).toHaveLength(makes.length);
    // The horn at full time is heard, as in the full match.
    expect(room.heard.slice(-1)[0]!.tick).toBe(record.ticks);
  });
});

describe('choosing how to watch', () => {
  it('goes straight to the result, which is the full match\'s, without a sound or a pop-up', () => {
    const room = new Room(7);
    room.frame();
    room.watch.choose('result');
    room.frame();
    room.frame();
    expect(room.ctrl.runner.finished).toBe(true);
    expect(room.popped).toEqual([]);
    expect(room.heard).toEqual([]);
    expect(room.crowd).toEqual([]);
    const full = lab(7);
    full.seek(Infinity);
    expect(room.ctrl.runner.cur).toEqual(full.runner.cur);
    // Wound back and played, it is watched in full.
    room.ctrl.seek(100);
    room.ctrl.play();
    room.frame();
    expect(room.watch.mode).toBe('full');
    expect(room.ctrl.tick).toBeLessThan(110);
  });

  it('starts again from the tip when the match is over, and carries on from where it is when it isn\'t', () => {
    const c = lab(SEED);
    const w = new Watch();
    w.open(c);
    c.seek(6000);
    w.choose('highlights');
    expect(c.tick).toBeGreaterThanOrEqual(6000);
    expect(c.runner.playing).toBe(true);
    w.choose('result');
    w.choose('full');
    expect([c.tick, c.runner.playing, w.mode, w.progress]).toEqual([0, true, 'full', '']);
  });

  it('keeps its pause, a scrub and the speed: only play cuts', () => {
    const c = lab(SEED);
    const w = new Watch();
    w.open(c);
    c.setSpeed(2);
    w.choose('highlights');
    c.seek(5);
    w.frame();
    expect(c.tick).toBe(5);
    c.play();
    w.frame();
    expect(c.tick).toBe(pickMoments(c.record())[0]!.from);
    expect([c.runner.speed, c.runner.playing]).toEqual([2, true]);
  });

  it('carries over to the next match, but a Flag\'s moment is shown as it was', () => {
    const w = new Watch();
    w.open(lab(SEED));
    expect(w.mode).toBe('full');
    w.choose('highlights');
    const next = lab(NEXT);
    w.open(next);
    expect([w.mode, next.runner.playing, next.tick]).toEqual(['highlights', true, pickMoments(next.record())[0]!.from]);
    const flagged = new HoopLabController(parseHoopLabHash('#hooplab?seed=4&tick=700'));
    w.open(flagged);
    expect([w.mode, flagged.tick, flagged.runner.playing]).toEqual(['full', 700, false]);
  });
});

describe('a coach at the highlights', () => {
  /** Watch the reel through, pressing play at each stop; `at` is told of each. */
  const through = (c: HoopLabController, w: Watch, at: (why: string) => void): void => {
    w.open(c);
    w.choose('highlights');
    for (let guard = 0; !c.runner.finished && guard < 100_000; guard++) {
      c.update(50);
      w.frame();
      if (c.runner.playing || c.runner.finished) continue;
      at(w.waiting!);
      c.play();
    }
  };

  it('finds the breaks, and the first run of eight against him in each half that his timeout did not end', () => {
    const three = (tick: number, side: Side) => make(tick, side, { points: 3 });
    const m = match(three(100, 'away'), three(300, 'away'), three(500, 'away'), three(700, 'away'), { tick: QUARTER - 1, kind: 'quarter-end', side: 'home' }, three(QUARTER + 100, 'home'), three(QUARTER + 200, 'away'), three(QUARTER + 300, 'away'), three(QUARTER + 400, 'away'),
      make(2 * QUARTER + 50, 'home'), three(2 * QUARTER + 100, 'away'), { tick: 2 * QUARTER + 200, kind: 'timeout', side: 'home' }, three(2 * QUARTER + 300, 'away'), three(2 * QUARTER + 400, 'away'), three(2 * QUARTER + 500, 'away'));
    expect(stopsOf(m, 'home')).toEqual([{ tick: 500, why: 'run' }, { tick: QUARTER - 1, why: 'break' }, { tick: 2 * QUARTER + 500, why: 'run' }]);
    expect(stopsOf(m, 'away').map((s) => s.why)).toEqual(['break']);
  });

  it('stops only at the breaks and once a half for a run, and leaves the match as it was', () => {
    for (const seed of [SEED, NEXT, 21]) {
      const c = lab(seed);
      const w = new Watch();
      const seen: string[] = [];
      const at: number[] = [];
      through(c, w, (why) => {
        seen.push(why);
        at.push(c.tick);
      });
      const stops = stopsOf(c.record(), 'home');
      expect(seen).toEqual(stops.map((s) => s.why));
      expect(seen.filter((s) => s === 'break').length).toBeGreaterThanOrEqual(3);
      expect(seen.filter((s) => s === 'run').length).toBeLessThanOrEqual(2);
      at.forEach((t, i) => expect(t - stops[i]!.tick).toBeLessThanOrEqual(2));
      const full = lab(seed);
      full.seek(Infinity);
      expect(c.runner.cur).toEqual(full.runner.cur);
    }
  }, 60_000);

  it('after a call the rest of the reel is the new match, the call first', () => {
    const c = lab(SEED);
    const w = new Watch();
    let from = 0;
    through(c, w, () => {
      if (from) return;
      from = c.tick;
      c.make({ call: 'pace' });
      w.called();
      c.play();
      w.frame();
      // No cut away from it.
      expect(c.tick).toBe(from);
    });
    const events = c.runner.history;
    expect(events.find((e) => e.kind === 'call')).toMatchObject({ detail: 'pace', tick: from });
    // What was watched is what the seed and the call make, and not the match without it.
    expect(events).toEqual(c.record().events);
    expect(events).not.toEqual(lab(SEED).record().events);
  }, 60_000);

  it('several changes while it stands still pick the reel once, as it goes on', () => {
    const c = lab(SEED);
    const w = new Watch();
    let picked = 0;
    w.open({ runner: c.runner, side: 'home', record: () => (picked++, c.record()) });
    w.choose('highlights');
    while (!w.waiting) { c.update(50); w.frame(); }
    expect(picked).toBe(1);
    for (let i = 0; i < 3; i++) { w.called(); w.frame(); }
    expect(picked).toBe(1);
    c.play();
    w.frame();
    w.frame();
    expect(picked).toBe(2);
  }, 60_000);
});
