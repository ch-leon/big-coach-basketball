// tests/match/hoops/reel.test.ts — the banners and the commentary under the ways of
// watching: nothing from the parts a reel skips, nothing left over from before a cut, the
// right ones after it, and neither when only the result was asked for.
import { beforeAll, describe, expect, it } from 'vitest';
import { Watch, type WatchMode } from '../../../src/match/hoops/highlights/watch';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { BANNER, newDesk, readBanners, type Banner } from '../../../src/match/hoops/view/banners';
import { tickerModel } from '../../../src/match/hoops/view/ticker';
import { Commentary, type Call } from '../../../src/match/hoops/words/commentary';

/** The lab's two talkers, wired to the match as boot.ts wires them. */
class Box {
  readonly cuts: number[] = [];
  readonly watch = new Watch(() => void this.cuts.push(this.ctrl.tick));
  readonly words: Commentary;
  readonly ctrl: HoopLabController;
  /** Where the reel waited for the coach. */
  readonly stops = new Set<number>();
  banner: Banner | null = null;
  /** What was on screen at each frame. */
  readonly shown: { tick: number; cut: number; banner: Banner | null; call: Call | null; line: string | null }[] = [];

  constructor(seed: number, mode: WatchMode) {
    const words = (this.words = new Commentary(seed));
    const desk = newDesk();
    this.ctrl = new HoopLabController(parseHoopLabHash(`#hooplab?seed=${seed}`), (r) => {
      const seen = !this.watch.skipping;
      this.banner = readBanners(desk, r.cur, seen);
      words.hear(r.cur, seen, this.banner?.kind === 'milestone' ? this.banner.man : undefined);
    });
    this.watch.open(this.ctrl);
    this.watch.choose(mode);
  }

  look(): void {
    this.shown.push({ tick: this.ctrl.tick, cut: this.cuts[this.cuts.length - 1] ?? 0, banner: this.banner, call: this.words.now, line: tickerModel(this.words.calls, 1)?.text ?? null });
  }

  playOut(): this {
    this.look();
    while (!this.ctrl.runner.finished) {
      this.ctrl.update(50);
      this.look();
      this.watch.frame();
      this.look();
      // The reel waits for the coach at a break: play on, as he would.
      if (this.watch.waiting) {
        this.stops.add(this.ctrl.tick);
        this.ctrl.runner.play();
      }
    }
    return this;
  }
}

describe('a reel', () => {
  /** Five reels, and on until one has a banner in it: which seed that is changes with the engine. */
  const FEWEST = 5;
  const MOST = 40;
  const reels = new Map<number, Box>();
  beforeAll(() => {
    let banner = false;
    for (let seed = 1; seed <= FEWEST || !banner; seed++) {
      if (seed > MOST) throw new Error(`No banner in ${MOST} reels`);
      const box = new Box(seed, 'highlights').playOut();
      banner ||= box.shown.some((x) => x.banner);
      reels.set(seed, box);
    }
  }, 120_000);

  it('clears both at every cut, and shows nothing from before it', () => {
    for (const { cuts, shown } of reels.values()) {
      expect(cuts.length).toBeGreaterThan(5);
      for (const cut of cuts) expect(shown.find((x) => x.tick === cut && x.cut === cut)).toMatchObject({ banner: null, call: null, line: null });
      for (const { cut, tick, banner, call } of shown) {
        if (banner) expect(banner.tick, banner.title).toBeGreaterThan(cut);
        if (call) expect(call.of, call.text).toBeGreaterThan(cut);
        if (call) expect(call.tick).toBeLessThanOrEqual(tick);
      }
    }
  });

  it('says something in nearly every clip, and has the score right', () => {
    let clips = 0;
    let quiet = 0;
    for (const { cuts, stops, shown, ctrl } of reels.values()) {
      const score = new Map<number, string>();
      let home = 0;
      let away = 0;
      for (const e of ctrl.runner.history) {
        if (e.kind === 'make') e.side === 'home' ? (home += e.points!) : (away += e.points!);
        score.set(e.tick, `${Math.max(home, away)}–${Math.min(home, away)}`);
      }
      for (const cut of cuts) {
        // A cut to a stop shows no play: it asks the coach what he wants.
        if (stops.has(cut)) continue;
        clips++;
        if (!shown.some((x) => x.cut === cut && x.line)) quiet++;
      }
      for (const { call } of shown) {
        const said = call?.text.match(/\d+–\d+/)?.[0];
        if (said) expect(said, call!.text).toBe(score.get(call!.of));
      }
    }
    expect(quiet / clips).toBeLessThan(0.1);
  });

  it('counts what it skipped: each banner is one the full match has at that tick, word for word', () => {
    for (const [seed, { shown }] of reels) {
      const full = new Set<string>();
      const desk = newDesk();
      const c = new HoopLabController(parseHoopLabHash(`#hooplab?seed=${seed}`), (r) => {
        // Every one it calls, those that never got the screen too.
        desk.free = 0;
        desk.up = null;
        for (const b of [readBanners(desk, r.cur), ...desk.waiting]) if (b) full.add(`${b.tick} ${b.title}`);
      });
      c.seek(Infinity);
      for (const { banner } of shown) if (banner && banner.kind !== 'closing') expect(full.has(`${banner.tick} ${banner.title}`), banner.title).toBe(true);
    }
  });

  it('ends on the same last word as any match, and a scrub back says what was said there', () => {
    const box = reels.get(4)!;
    expect(box.words.now?.key).toMatch(/^end/);
    const full = new Box(4, 'full');
    full.ctrl.seek(3000);
    box.ctrl.seek(3000);
    expect(box.words.calls).toEqual(full.words.calls);
    expect(box.banner).toEqual(full.banner);
  });
});

describe('only the result', () => {
  it('says and shows nothing, and both are back once it is wound back', () => {
    const box = new Box(7, 'result');
    expect(box.ctrl.runner.finished).toBe(true);
    expect([box.banner, box.words.now, tickerModel(box.words.calls, 1)]).toEqual([null, null, null]);
    box.ctrl.seek(2000);
    expect(box.words.now).not.toBeNull();
  });
});

describe('the dunk reel', () => {
  it('cannot be watched as highlights or a result, and the choice is kept for the match after it', () => {
    const w = new Watch();
    w.open(new HoopLabController(parseHoopLabHash('#hooplab?seed=4')));
    w.choose('highlights');
    const dunks = new HoopLabController(parseHoopLabHash('#hooplab?seed=4&reel=all'));
    w.open(null);
    for (const mode of ['result', 'highlights', 'full'] as const) w.choose(mode);
    dunks.play();
    w.frame();
    expect([w.off, w.mode, w.progress, dunks.tick]).toEqual([true, 'highlights', '', 0]);
    const after = new HoopLabController(parseHoopLabHash('#hooplab?seed=4'));
    w.open(after);
    expect([w.off, after.runner.playing, after.tick > 0]).toEqual([false, true, true]);
  });
});

describe('what a cut lands on', () => {
  const opening = new HoopLabController(parseHoopLabHash('#hooplab?seed=1')).runner.cur;
  const at = (tick: number, game: number, events: Partial<HoopsEvent>[] = []): HoopsSnapshot =>
    ({ ...opening, tick, phase: 'half-court', clock: { ...opening.clock, quarter: 4, game }, events: events.map((e) => ({ tick, text: '', ...e }) as HoopsEvent) });
  const three = { kind: 'make', side: 'home', points: 3, man: 1 } as const;

  it('is still called a close finish if it is one, and only once', () => {
    const d = newDesk();
    expect(readBanners(d, at(1, BANNER.closeFrom - 1), false)).toBeNull();
    expect(readBanners(d, at(2, BANNER.closeFrom - 2))).toMatchObject({ kind: 'closing', tick: 2 });
    expect(readBanners(d, at(3, BANNER.closeFrom - 3), false)).toBeNull();
    expect(readBanners(d, at(4, BANNER.closeFrom - 4))).toBeNull();
  });

  it('is the next step of a run and of a man\'s night, not the one that was skipped', () => {
    const d = newDesk();
    for (const t of [1, 2, 3]) expect(readBanners(d, at(t, 200, [three]), false)).toBeNull();
    expect(readBanners(d, at(4, 200))).toBeNull();
    expect(readBanners(d, at(5, 200, [three]))).toMatchObject({ kind: 'milestone', man: 1, title: expect.stringMatching(/^12 POINTS/) });
  });

  it('is not called twice over: with a man\'s points on the banner, the commentary finds something else', () => {
    const heard = (tallied?: number): string => {
      const c = new Commentary(3);
      const snap = (tick: number): HoopsSnapshot => ({ ...at(tick, 90, [{ ...three, zone: 'three' }]), score: { home: 3 * tick, away: 40 } });
      for (const t of [1, 2, 3]) c.hear(snap(t), false);
      c.hear(snap(4), true, tallied);
      return c.now!.key;
    };
    expect(heard()).toBe('make:tally');
    expect(heard(2)).toBe('make:tally');
    expect(heard(1)).toMatch(/^make:(?!tally)/);
  });
});
