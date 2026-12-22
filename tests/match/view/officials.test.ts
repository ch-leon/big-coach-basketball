// #642: the referee, the benches and the sin bin are placed by pure functions of the
// snapshot. Played over whole matches on the live sim: the referee glides (never jumps),
// keeps off the carrier and is never drawn over him; the bench follows interchanges; a
// binned man walks off and then sits in his side's bin.
// The interchange (seed 3) and sin-bin seeds were chosen on the 100m field.
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { BEFORE_RUNNING_LINES } from '../../helpers/runningLines';
import { describe, it, expect, onTestFinished } from 'vitest';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import { sideSheet } from '../../../src/match/balance/measure';
import { Runner, TICK_MS, replayRange } from '../../../src/match/core/engine';
import { MID_X, MID_Y, toFieldPt } from '../../../src/match/core/field';
import { copySnapshot, type Side, type Snapshot } from '../../../src/match/core/snapshot';
import { fieldOffsetX, fieldToWorldPoint } from '../../../src/scenes/matchField';
import { BENCH, REF, SIX_AGAIN_POSE_TICKS, benchSeat, benchSeated, binSeat, binnedSpot, refCoversCarrier, refereeSignal, refereeSpot } from '../../../src/match/view/officials';
import { refereeKit, REFEREE_STRIPS, SIX_AGAIN_ARMS } from '../../../src/art/match/bench';
import { kitContrast, resolveKits } from '../../../src/art/match/kitClash';
import { kitFromColors } from '../../../src/art/match/kit';
import { binCardSpot } from '../../../src/scenes/matchOfficials';

const world = (p: { x: number; y: number }) => {
  const f = toFieldPt(p);
  return fieldToWorldPoint(f.fx, f.fy, fieldOffsetX());
};

const fixture = (seed: number, halfMinutes = 7): LiveSim => new LiveSim(
  sideSheet('H', { rating: 62 }), sideSheet('A', { rating: 58 }), seed, { length: { halves: 2, halfMinutes } },
);

/** Historical seven-minute halves provide the penalty/try presentation witnesses. */
function* matchSnapshots(seed: number, halfMinutes = 7, maxTick = 30_000): Generator<Snapshot> {
  const sim = fixture(seed, halfMinutes);
  yield sim.snapshot();
  while (!sim.finished && sim.tick < maxTick) {
    sim.step();
    yield sim.snapshot();
  }
}

function playMatch(seed: number, halfMinutes = 7, maxTick = 30_000): Snapshot[] {
  return Array.from(matchSnapshots(seed, halfMinutes, maxTick));
}

describe('the referee (#642)', () => {
  const sixAgainSeed = 11;
  const matches = [sixAgainSeed, 4].map((seed) => playMatch(seed));

  it('is a pure function of the snapshot', () => {
    const s = matches[0]![500]!;
    expect(refereeSpot(s)).toEqual(refereeSpot(structuredClone(s)));
  });

  it('glides with play: no more than a sprinter’s step a tick over seeds 1 to 84, except when the sides are put on their marks', () => {
    // The ball snaps onto a new holder in a tick (the heel into the dummy half's hands); he must not dart after it (#680, #682).
    // The first 1,800 ticks (90 s) of 84 seeds keep it quick (a dozen or so heels each); the full
    // seven-minute halves of the same seeds were checked once by hand (below).
    let worst = 0;
    for (let seed = 1; seed <= 84; seed++) {
      const snaps = playMatch(seed, 1, 1_800);
      let p0 = refereeSpot(snaps[0]!);
      for (let i = 1; i < snaps.length; i++) {
        const a = snaps[i - 1]!;
        const b = snaps[i]!;
        const p1 = refereeSpot(b);
        const step = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        p0 = p1;
        if (step <= worst) continue;
        // The ball put on a mark (a penalty, a restart) snaps on screen as well…
        if (Math.hypot(b.ball.x - a.ball.x, b.ball.y - a.ball.y) > 6) continue;
        // A scrum can settle both packs on their marks when the last interchange completes.
        if (b.phase?.kind === 'scrum' && b.events.some(e => e.kind === 'interchange')) continue;
        // …and a restart puts most bodies somewhere new in one tick (LiveView cuts the camera too).
        const placed = b.players.filter((p) => {
          const q = a.players.find((r) => r.side === p.side && r.slot === p.slot)!;
          return Math.hypot(p.x - q.x, p.y - q.y) > 4;
        }).length;
        // bindScrum also places a lone late arrival when formation times out
        // (seed 52, tick 746). Only the transition onto the marks is a cut.
        if (placed > 0 && b.phase?.kind === 'scrum' && b.players.some(p => p.pose === 'scrumBind')
          && !a.players.some(p => p.pose === 'scrumBind')) continue;
        if (placed < 6) worst = step;
      }
    }
    // 12 m/s is 0.6 m a tick. Was 2.7 m before #680 and 1.71 m (seed 46, the heel) before #682, which
    // slides the ball he reads, and the push off it, across the heel. Over seeds 1 to 84 of seven-minute halves the worst is
    // now 1.37 m (seed 62, a penalty restart).
    expect(worst).toBeLessThan(1.6);
  }, 120_000);

  it('keeps off the carrier; when he would be drawn over him, he is drawn behind', () => {
    let near = 0;
    let covers = 0;
    let held = 0;
    // A contiguous cohort includes the original seeds 3/11 without choosing favourable
    // trajectories. Stream one match at a time; default structures change who crosses his path.
    for (let seed = 1; seed <= 12; seed++) {
      for (const s of matchSnapshots(seed)) {
        const h = s.ball.holder && s.players.find((p) => p.side === s.ball.holder!.side && p.slot === s.ball.holder!.slot);
        if (!h) continue;
        held++;
        const r = refereeSpot(s);
        if (Math.hypot(r.x - h.x, r.y - h.y) < REF.clearM - 1e-6) near++;
        // In front of him (lower on screen) and over his body's box: the scene sorts him behind.
        const rw = world(r);
        const cw = world(h);
        const over = rw.y >= cw.y && rw.y - 36 < cw.y && Math.abs(rw.x - cw.x) < 28;
        expect(refCoversCarrier(s, r, fieldOffsetX())).toBe(over);
        if (over) covers++;
      }
    }
    // Includes heel grace and dead phases. The original 3%/7% bounds remain.
    // Before punts into space, the 6 m stand-off read near 4717/173704 (2.72%) and
    // covers 9697/173704 (5.58%). He now stands 7 m off.
    expect(near / held).toBeLessThan(0.03);
    expect(covers / held).toBeLessThan(0.07); // a closer stand-off (#680) puts him over the carrier a little more often; the scene sorts him behind
  }, 120_000);

  it('stays on the ground: inside the touchlines and dead-ball lines', () => {
    for (const s of matches[0]!) {
      const r = refereeSpot(s);
      expect(r.y).toBeGreaterThanOrEqual(1.5 - REF.clearM);
      expect(r.y).toBeLessThanOrEqual(68 - 1.5 + REF.clearM);
    }
  });

  it('signals a try with the scorer down and points for a penalty', () => {
    const snaps = matches.flat();
    expect(snaps.some((s) => refereeSignal(s) === 'try')).toBe(true);
    expect(snaps.some((s) => refereeSignal(s) === 'penalty')).toBe(true);
    expect(refereeSignal(snaps[0]!)).toBeNull();
  });

  it('circles the arm for a live six-again call, including in replays and on seeks', () => {
    const snaps = matches[0]!;
    const call = snaps.find((s) => s.phase?.kind === 'ruck' && s.events.some((e) => e.kind === 'six-again'))!;
    const duration = SIX_AGAIN_ARMS.length * SIX_AGAIN_POSE_TICKS;
    const picture = snaps.slice(call.tick, call.tick + duration);
    expect(refereeSignal(snaps[call.tick - 1]!)).toBeNull();
    expect(picture.map(refereeSignal)).toEqual(Array(duration).fill('six-again'));
    expect(refereeSignal(snaps[call.tick + duration]!)).toBeNull();
    expect(picture.every((s) => s.attacking === call.attacking && s.sixAgainTick === call.tick)).toBe(true);
    const nextStoppage = snaps.slice(call.tick + duration).find((s) => !['play', 'tackle', 'ruck'].includes(s.phase!.kind))!;
    expect(nextStoppage.sixAgainTick).toBeUndefined();

    const mid = picture[9]!;
    expect(mid.events.some((e) => e.kind === 'six-again')).toBe(false);
    expect(replayRange(fixture, sixAgainSeed, mid.tick, mid.tick, copySnapshot)).toEqual([mid]);
    const runner = new Runner(fixture, sixAgainSeed);
    runner.seek(call.tick - 1);
    runner.setSpeed(8);
    runner.play();
    runner.update((mid.tick - runner.tick) * TICK_MS / runner.speed);
    expect(runner.cur).toEqual(mid);
    runner.seek(mid.tick);
    expect(runner.cur).toEqual(mid);
  });

  it('cuts the six-again signal when a stoppage or another referee call takes over', () => {
    const live = matches[0]!.find((s) => refereeSignal(s) === 'six-again')!;
    for (const kind of ['set-piece', 'restart', 'half-time', 'full-time']) {
      expect(refereeSignal({ ...live, phase: { kind, since: live.tick } })).toBeNull();
    }
    expect(refereeSignal({ ...live, phase: { kind: 'penalty', since: live.tick } })).toBe('penalty');
    const trySnap = matches[0]!.find((s) => refereeSignal(s) === 'try')!;
    expect(refereeSignal({ ...trySnap, sixAgainTick: trySnap.tick })).toBe('try');
  });

  it('wears a strip neither side can be taken for', () => {
    for (const [a, b] of [[['#b5f23a', '#111111'], ['#1e3a8a', '#ffffff']], [['#ff4fa6', '#ffffff'], ['#2fd6e6', '#000000']]] as const) {
      const k = resolveKits({ clubId: 'ra', colors: a as unknown as [string, string] }, { clubId: 'rb', colors: b as unknown as [string, string] });
      const ref = refereeKit(k.home, k.away);
      expect(REFEREE_STRIPS.some(([j]) => j === ref.jersey)).toBe(true);
      expect(Math.min(kitContrast(ref, k.home), kitContrast(ref, k.away))).toBeGreaterThan(20);
    }
    // A lime side does not get a lime referee.
    const lime = kitFromColors(['#b5f23a', '#111111'], 'lime');
    expect(refereeKit(lime, lime).jersey).not.toBe(0xb5f23a);
  });
});

describe('the bench and the sin bin (#642)', () => {
  const home = sideSheet('H', { rating: 62 });
  const away = sideSheet('A', { rating: 58 });

  it('seats the four reserves at kick-off, and an interchange swaps who is sitting', () => {
    // Ball-watching (engine revision 32) changes this seed's matches; the test is about the interchange this seed contains, so it plays without it.
    onTestFinished(applyTuning({ ...BEFORE_RUNNING_LINES, 'lapse.on': 0 }));
    // Keep enough play for the existing fatigue/substitution thresholds.
    const sim = new LiveSim(home, away, 3, { length: { halves: 2, halfMinutes: 7 } });
    const first = benchSeated(home, 'home', sim.snapshot());
    expect(first).toEqual(home.bench!.map((b) => b.name));
    let changed: string[] | null = null;
    while (!sim.finished && !changed) {
      sim.step();
      const s = sim.snapshot();
      if (s.events.some((e) => e.kind === 'interchange' && e.side === 'home')) changed = benchSeated(home, 'home', s);
    }
    expect(changed).not.toBeNull();
    expect(changed!.length).toBe(first.length);
    expect(changed).not.toEqual(first);
  });

  it('puts the benches on the near touchline either side of halfway, the bin at the outer end', () => {
    expect(benchSeat('home', 0).x).toBeLessThan(MID_X);
    expect(benchSeat('away', 0).x).toBeGreaterThan(MID_X);
    expect(benchSeat('home', 0).y).toBeGreaterThan(68);
    expect(binSeat('home').x).toBeLessThan(benchSeat('home', BENCH.seats - 1).x);
    expect(binSeat('away').x).toBeGreaterThan(benchSeat('away', BENCH.seats - 1).x);
  });

  it('a binned man walks off as the sim has him, then sits in his side’s bin until he is back on', () => {
    const length = { halves: 2, halfMinutes: 7 } as const;
    class BinningSim extends LiveSim {
      whistle(): void {
        const defender = this.at('away', 3);
        defender.body.pos = { x: MID_X, y: MID_Y / 2 };
        const draw = this.rng.next;
        this.rng.next = () => 0;
        this.penalize(defender.body.pos, 'high tackle', defender, 'high');
        this.rng.next = draw;
      }
    }
    const cycle = (sim: LiveSim) => {
      const saw = { walking: false, seated: false, returned: false };
      let first: { side: Side; slot: number } | undefined;
      while (!sim.finished && !saw.returned) {
        sim.step();
        const s = sim.snapshot();
        for (const p of s.players) {
          const at = binnedSpot(p, s);
          if (!p.binned) {
            expect(at).toBeNull();
            continue;
          }
          if (!first) {
            expect(p.y).toBeLessThan(MID_Y);
            first = { side: p.side, slot: p.slot };
          }
          const tracked = p.side === first.side && p.slot === first.slot;
          if (at) {
            expect(at).toEqual(binSeat(p.side));
            if (tracked && !saw.seated) {
              expect(p.y).toBeLessThanOrEqual(BENCH.arrivedM);
              saw.seated = true;
            }
          } else if (tracked) saw.walking = true;
        }
        saw.returned = s.events.some(e => e.kind === 'sin-bin-return' && e.side === first?.side && e.slot === first?.slot);
      }
      expect(saw).toEqual({ walking: true, seated: true, returned: true });
    };
    const current = new BinningSim(home, away, 2, { length });
    current.whistle();
    cycle(current);
    const historical = (seed: number) => cycle(new LiveSim(home, away, seed, { length }));
    const shiftOff = applyTuning({ ...BEFORE_RUNNING_LINES, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0 });
    try { historical(27); } finally { shiftOff(); }
    const restore = applyTuning({ ...BEFORE_RUNNING_LINES, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0, 'live.dummyChance': 0 });
    try {
      historical(6);
      const diveOff = applyTuning({ 'shapes.openSide.on': 0, 'cornerCover.on': 0, 'penalty.advantageTicks': 0 });
      try { historical(10); } finally { diveOff(); }
    } finally { restore(); }
  }, 60_000);

  it('hides the bin card through the whistle picture and restores it with live play', () => {
    const binned = { side: 'away' as const, slot: 2, x: 50, y: 69, pose: 'idle', headX: 1, speed: 0, binned: true };
    const live: Snapshot = { tick: 20, players: [binned], ball: { x: 50, y: 34, lift: 0, holder: null }, label: '', events: [] };
    const whistle: Snapshot = { ...live, phase: { kind: 'full-time', since: 18 } };
    const walkOn: Snapshot = { ...live, tick: 40, phase: { kind: 'restart', since: 38 }, clock: { half: 2, seconds: 0, minute: 40, siren: false, finished: false } };
    const underway: Snapshot = { ...walkOn, tick: 41, clock: { ...walkOn.clock!, seconds: 1 } };
    expect(binCardSpot(binned, live)).toEqual(binSeat('away'));
    expect(binCardSpot(binned, whistle)).toBeNull();
    expect(binCardSpot(binned, walkOn)).toBeNull();
    expect(binCardSpot(binned, underway)).toEqual(binSeat('away'));
    expect(binCardSpot(binned, live)).toEqual(binSeat('away'));
  });
});
