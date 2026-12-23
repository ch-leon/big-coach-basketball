// tests/match/hoops/sound.test.ts — what the match sounds like, followed through whole
// matches at sixty frames a second without an audio device: each sound on the frame that
// shows its moment, silence in a pause, a step, a seek and a scrub, no pile-up at speed,
// and the match untouched by any of it.
import { dunking, type HoopsAnim } from '../../../src/match/hoops/view/art/hooper/picture';
import { beforeAll, describe, expect, it } from 'vitest';
import { TICK_S, type RunSpeed } from '../../../src/match/core/engine';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import type { HoopsEvent, HoopsEventKind, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { SoundBooth } from '../../../src/match/hoops/sound/booth';
import { audibleAt, crowdAtEnd, crowdLevel, cuesBetween, hear, SOUND, type Cue, type Heard, type SoundName } from '../../../src/match/hoops/sound/cues';
import { MUTE_KEY, readMuted, writeMuted } from '../../../src/match/hoops/sound/mute';
import { SoundPlayer, type Speaker } from '../../../src/match/hoops/sound/player';
import { crowdMix, MIX, PRESETS } from '../../../src/match/hoops/sound/presets';
import { emptyMoments, readMoments } from '../../../src/match/hoops/view/anim';
import { hooperTeam } from '../../../src/match/hoops/view/art/hooper/cast';
import { Stage } from '../../../src/match/hoops/view/stage';

const FRAME_S = 1 / 60;

/** One sound, and the picture it was made on. */
interface Sounded extends Cue {
  /** The time on screen, ticks, and the frame before's. */
  time: number;
  was: number;
  frames: { anim: HoopsAnim; frame: number }[];
  ball: HoopsSnapshot['ball']['kind'];
}

/** The lab without its browser: the controller, the stage and the booth, run as boot.ts and the scene run them. */
class Lab {
  readonly ctrl: HoopLabController;
  readonly stage: Stage;
  readonly booth: SoundBooth;
  readonly sounds: Sounded[] = [];
  readonly crowd: number[] = [];
  /** The time on screen, ticks, at each of those. */
  readonly crowdAt: number[] = [];
  hushes = 0;
  /** Making a sound of any kind since the last hush. */
  on = false;
  private last = -1;
  private time = 0;

  constructor(hash: string) {
    this.ctrl = new HoopLabController(parseHoopLabHash(hash));
    const cur = this.ctrl.runner.cur;
    this.stage = new Stage((['home', 'away'] as const).flatMap((side) => hooperTeam(cur.players.filter((p) => p.side === side).map((p) => ({ side, name: p.name, num: p.num, pos: p.pos })))));
    const heard: Speaker = {
      play: (cue) => {
        this.on = true;
        this.sounds.push({ ...cue, time: this.now(), was: this.time, frames: this.stage.bodies.map((b) => ({ anim: b.picture.anim, frame: b.picture.frame })), ball: this.stage.ctx.snap.ball.kind });
      },
      crowd: (level) => {
        this.on = true;
        this.crowd.push(level);
        this.crowdAt.push(this.now());
      },
      hush: () => {
        this.on = false;
        this.hushes++;
      },
    };
    this.booth = new SoundBooth(heard);
  }

  private now(): number {
    const { cur } = this.ctrl.runner;
    return cur.finished ? cur.tick : this.stage.ctx.time;
  }

  frame(dt = FRAME_S): void {
    const r = this.ctrl.runner;
    r.update(dt * 1000);
    const alpha = !r.playing && r.alpha === 0 ? 1 : r.alpha;
    const jumped = this.last < 0 || r.cur.tick < this.last || r.cur.tick - this.last > 12 || (!r.playing && !r.cur.finished && r.cur.tick !== this.last);
    this.last = r.cur.tick;
    readMoments(r.history, r.cur.tick, this.stage.moments, r.cur.men);
    this.stage.update(r.prev, r.cur, alpha, r.playing ? dt * r.speed : 0, jumped);
    this.booth.frame(r, this.stage, dt);
    this.time = this.now();
  }

  frames(n: number): this {
    for (let i = 0; i < n; i++) this.frame();
    return this;
  }

  /** From here to full time. */
  playOut(speed: RunSpeed = 1): this {
    this.frames(2);
    this.ctrl.setSpeed(speed);
    this.ctrl.play();
    while (!this.ctrl.runner.finished) this.frame();
    return this;
  }

  named(...names: SoundName[]): Sounded[] {
    return this.sounds.filter((s) => names.includes(s.name));
  }

  events(kind: HoopsEventKind, test: (e: HoopsEvent) => boolean = () => true): HoopsEvent[] {
    return this.ctrl.runner.history.filter((e) => e.kind === kind && test(e));
  }
}

/** Each sound was made on the frame that reached its tick, and every tick got its sound. */
function onTheTick(sounds: readonly Sounded[], ticks: readonly number[]): void {
  expect(sounds).toHaveLength(ticks.length);
  sounds.forEach((s, i) => {
    expect(s.time).toBeGreaterThanOrEqual(ticks[i]!);
    expect(s.was).toBeLessThan(ticks[i]!);
  });
}

describe('a whole match', () => {
  const labs: Lab[] = [];
  beforeAll(() => {
    for (const hash of ['#hooplab?seed=1', '#hooplab?seed=2', '#hooplab?seed=3']) labs.push(new Lab(hash).playOut());
  });

  it('swishes for every make and clangs for every miss, as the picture reaches it', () => {
    for (const lab of labs) {
      onTheTick(lab.named('net'), lab.events('make').map((e) => e.tick));
      onTheTick(lab.named('rim'), lab.events('miss').map((e) => e.tick));
      expect(lab.named('net').length).toBeGreaterThan(10);
      expect(lab.named('rim').length).toBeGreaterThan(10);
    }
  });

  it('slams only for a man seen dunking, and knocks on the glass only close in or from a heave', () => {
    let slams = 0;
    for (const lab of labs) {
      const close = [...lab.events('make'), ...lab.events('miss')].filter((e) => e.zone === 'rim' || (e.kind === 'miss' && e.zone === 'heave'));
      expect(lab.named('dunk', 'board')).toHaveLength(close.length);
      for (const s of lab.named('dunk')) expect(s.frames.some((f) => dunking(f.anim))).toBe(true);
      slams += lab.named('dunk').length;
    }
    expect(slams).toBeGreaterThan(3);
  });

  it('bounces on the frame that shows the ball on the floor', () => {
    for (const lab of labs) {
      const bounces = lab.named('bounce');
      expect(bounces.length).toBeGreaterThan(200);
      // Frame 6 of the dribble's twelve is the ball at the floor. The stage turns the cycle on after it picks the
      // frame, so the sound is asked for a sixtieth of a second before that frame shows: less than a speaker's lag.
      for (const s of bounces) expect(s.frames.some((f) => f.anim === 'dribble' && (f.frame === 5 || f.frame === 6))).toBe(true);
    }
  });

  it('sounds the horn once a quarter as the clock reaches nothing, whatever is in the air', () => {
    for (const lab of labs) {
      const c = new HoopLabController(parseHoopLabHash(`#hooplab?seed=${lab.ctrl.seed}`));
      const zero: number[] = [];
      let left = 1;
      c.runner.onStep = () => {
        const { game } = c.runner.cur.clock;
        if (game <= 0 && left > 0) zero.push(c.runner.cur.tick);
        left = game;
      };
      c.seek(1e6);
      expect(zero).toHaveLength(c.runner.cur.periods.home.length);
      onTheTick(lab.named('buzzer'), zero);
    }
  });

  it('blows the whistle once for a foul, a dead ball and the start of a quarter, not for a steal', () => {
    for (const lab of labs) {
      const steals = new Set(lab.events('steal').map((e) => e.tick));
      const stops = [...lab.events('foul'), ...lab.events('turnover', (e) => !steals.has(e.tick)), ...lab.events('quarter-start')];
      const dead = [...new Set(stops.map((e) => e.tick))].sort((a, b) => a - b);
      expect(lab.events('foul').length).toBeGreaterThan(3);
      onTheTick(lab.named('whistle'), dead);
      onTheTick(lab.named('shotBuzzer'), lab.events('turnover', (e) => e.detail === 'shot-clock').map((e) => e.tick));
      // A steal is a hand on the ball.
      const slaps = lab.named('slap');
      for (const tick of steals) expect(slaps.some((s) => s.was < tick && s.time >= tick)).toBe(true);
    }
  });

  it('lifts the crowd as a basket is seen, and lets it settle', () => {
    for (const lab of labs) {
      const level = (from: number, to: number): number[] => lab.crowd.filter((_, i) => lab.crowdAt[i]! >= from && lab.crowdAt[i]! < to);
      const makes = lab.events('make').filter((e) => e.tick + 5 < lab.ctrl.tick);
      expect(makes.length).toBeGreaterThan(10);
      for (const e of makes) {
        if (e.free) continue;
        const before = level(e.tick - 1, e.tick);
        const after = level(e.tick, e.tick + 2);
        // Up from the murmur; a crowd still roaring for the last one (a home steal, thrown straight back) may be louder.
        if (Math.max(...before) < SOUND.crowd.calm + SOUND.crowd.make.away) expect(Math.max(...after)).toBeGreaterThan(Math.max(...before));
        expect(Math.max(...after)).toBeGreaterThan(SOUND.crowd.calm + SOUND.crowd.make.away - 0.01);
      }
      // Between baskets it is back to a murmur, most of the time.
      const early = level(0, 4000);
      expect(early.filter((v) => v < SOUND.crowd.calm + 0.1).length / early.length).toBeGreaterThan(0.5);
    }
  });

  it('lets a basket fall through the net to the floor', () => {
    for (const lab of labs) {
      const drops = lab.named('land');
      expect(drops.length).toBeGreaterThan(5);
      for (const s of drops) expect(s.ball).toBe('loose');
    }
  });

  it('is caught by whoever is passed it, and squeaks now and then', () => {
    for (const lab of labs) {
      expect(lab.named('catch').length).toBeGreaterThan(lab.events('pass', (e) => !e.detail).length);
      expect(lab.named('pass').length).toBeGreaterThanOrEqual(lab.events('pass').length);
      const every = (lab.ctrl.tick * TICK_S) / lab.named('squeak').length;
      expect(every).toBeGreaterThan(1.5);
      expect(every).toBeLessThan(5);
    }
  });

  it('leaves the match as it would have been', () => {
    for (const lab of labs) {
      const alone = new HoopLabController(parseHoopLabHash(`#hooplab?seed=${lab.ctrl.seed}`));
      alone.seek(1e6);
      expect(lab.ctrl.runner.cur).toEqual(alone.runner.cur);
      expect(lab.ctrl.runner.history).toEqual(alone.runner.history);
    }
  });

  it('rings out after full time, then goes quiet', () => {
    const lab = new Lab('#hooplab?seed=1').playOut();
    expect(lab.on).toBe(true);
    const made = lab.sounds.length;
    lab.frames(30);
    expect(lab.on).toBe(true);
    lab.frames(60 * (SOUND.crowd.end.hold + SOUND.crowd.end.fade));
    expect(lab.on).toBe(false);
    expect(lab.sounds).toHaveLength(made);
  });

  it('makes the same calls at x4 as at x1, less the small ones, and the same at x¼', () => {
    const big: SoundName[] = ['net', 'rim', 'board', 'dunk', 'slap', 'whistle', 'shotBuzzer', 'buzzer'];
    const count = (lab: Lab): number[] => big.map((n) => lab.named(n).length);
    const fast = new Lab('#hooplab?seed=1').playOut(4);
    expect(count(fast)).toEqual(count(labs[0]!));
    expect(fast.named('squeak', 'pass', 'catch', 'land')).toHaveLength(0);
    const slow = new Lab('#hooplab?seed=1').playOut(0.25);
    expect(count(slow)).toEqual(count(labs[0]!));
    expect(Math.abs(slow.named('bounce').length - labs[0]!.named('bounce').length)).toBeLessThan(10);
  }, 30_000);
});

describe('silence', () => {
  const playing = (): Lab => {
    const lab = new Lab('#hooplab?seed=1').frames(2);
    expect(lab.on).toBe(false);
    expect(lab.sounds).toHaveLength(0);
    lab.ctrl.play();
    lab.frames(1200);
    expect(lab.on).toBe(true);
    return lab;
  };

  it('stops with a pause and picks up where it was', () => {
    const lab = playing();
    const unbroken = new Lab('#hooplab?seed=1').frames(2);
    unbroken.ctrl.play();
    unbroken.frames(2400);
    lab.ctrl.pause();
    const made = lab.sounds.length;
    lab.frame();
    expect(lab.on).toBe(false);
    lab.frames(300);
    expect(lab.sounds).toHaveLength(made);
    lab.ctrl.play();
    lab.frames(1200);
    expect(lab.on).toBe(true);
    expect(lab.sounds.map((s) => s.name)).toEqual(unbroken.sounds.map((s) => s.name));
  });

  it('is kept through steps, seeks either way and a scrub to full time', () => {
    const lab = playing();
    const made = lab.sounds.length;
    for (let i = 0; i < 200; i++) {
      lab.ctrl.step();
      lab.frame();
    }
    for (const tick of [5000, 100, 101, 105, 2400, 1e6]) {
      lab.ctrl.seek(tick);
      lab.frames(3);
    }
    expect(lab.ctrl.runner.finished).toBe(true);
    expect(lab.on).toBe(false);
    expect(lab.sounds).toHaveLength(made);
  });

  it('holds when a seek is followed at once by play: nothing skipped over is heard', () => {
    const lab = playing();
    const made = lab.sounds.length;
    lab.ctrl.seek(4000);
    lab.ctrl.play();
    lab.frame();
    expect(lab.on).toBe(false);
    expect(lab.sounds).toHaveLength(made);
    lab.frames(5);
    expect(lab.on).toBe(true);
    lab.ctrl.seek(0);
    lab.ctrl.play();
    lab.frame();
    expect(lab.on).toBe(false);
  });

  it('comes before the first picture, and with the picture of another match', () => {
    const lab = playing();
    lab.booth.frame(lab.ctrl.runner, undefined, FRAME_S);
    expect(lab.on).toBe(false);
    lab.frames(3);
    expect(lab.on).toBe(true);
    lab.booth.frame(new HoopLabController(parseHoopLabHash('#hooplab?seed=2')).runner, lab.stage, FRAME_S);
    expect(lab.on).toBe(false);
  });
});

describe('the decision, by itself', () => {
  /** Two frames a tick apart, with `event` due on the second. `pose` is what everyone was doing on the first; they all stand on the second. */
  const cues = (event: Omit<Partial<HoopsEvent>, 'kind'> & { kind: string }, also: HoopsEvent[] = [], pose: 'idle' | 'dunk' = 'idle'): Cue[] => {
    const lab = new Lab('#hooplab?seed=1&tick=300').frames(1);
    const r = lab.ctrl.runner;
    const now = hear({ prev: r.prev, cur: r.cur, stage: lab.stage }, null);
    for (const f of now.feet) f.anim = 'idle';
    const was: Heard = { ...now, time: now.time - 1, feet: now.feet.map((f) => ({ ...f, anim: pose })) };
    return cuesBetween(was, now, [{ tick: 300, side: 'home', text: '', ...event } as unknown as HoopsEvent, ...also]);
  };
  const due = (...of: Parameters<typeof cues>): string[] => cues(...of).map((c) => c.name);

  it('is silent for an event it does not know', () => {
    expect(due({ kind: 'timeout', detail: 'full', player: 99 })).toEqual([]);
    expect(due({ kind: 'free-throws' })).toEqual([]);
    expect(due({ kind: 'substitution' })).toEqual([]);
  });

  it('buzzes and then whistles when the shot clock runs out', () => {
    expect(due({ kind: 'turnover', detail: 'shot-clock' })).toEqual(['shotBuzzer', 'whistle']);
    const [horn, whistle] = cues({ kind: 'turnover', detail: 'shot-clock' });
    expect(whistle!.delay - horn!.delay).toBeGreaterThan(0.2);
    expect(due({ kind: 'turnover', detail: 'a-new-kind' })).toEqual(['whistle']);
    expect(due({ kind: 'turnover', detail: 'stripped' }, [{ tick: 300, kind: 'steal', side: 'away', text: '' }])).toEqual(['slap']);
  });

  it('blows one whistle for a charge, which is a foul and a turnover', () => {
    expect(due({ kind: 'foul', detail: 'charge' }, [{ tick: 300, kind: 'turnover', side: 'home', detail: 'charge', text: '' }])).toEqual(['whistle']);
  });

  it('slams for a dunk that ends the match, when the last frame has everyone standing', () => {
    expect(due({ kind: 'make', zone: 'rim', player: 4 }, [], 'dunk')).toEqual(['dunk', 'net']);
    expect(due({ kind: 'make', zone: 'rim', player: 4 })).toEqual(['board', 'net']);
  });

  it('swishes for a make with no zone or shooter', () => {
    expect(due({ kind: 'make' })).toEqual(['net']);
  });

  it('drops the small sounds as the speed goes up, never the big ones', () => {
    expect(audibleAt('squeak', 1)).toBe(true);
    expect(audibleAt('squeak', 4)).toBe(false);
    for (const speed of [0.25, 0.5, 1, 2, 4, 8]) for (const n of ['net', 'rim', 'whistle', 'buzzer', 'shotBuzzer', 'bounce'] as const) expect(audibleAt(n, speed)).toBe(true);
  });
});

describe('the crowd', () => {
  const base = new HoopLabController(parseHoopLabHash('#hooplab?seed=1&tick=300')).runner.cur;
  const at = (over: Partial<HoopsSnapshot> = {}, moments: Partial<ReturnType<typeof emptyMoments>> = {}, time = 300): number =>
    crowdLevel({ ...base, ball: { kind: 'held', by: 0, dribbling: true }, ...over }, { ...emptyMoments(), ...moments }, time);
  const calm = at();

  it('rises for a basket and a steal, more for the home side, and settles again', () => {
    const home = at({}, { makeTick: 299, makeSide: 'home', makePoints: 2 });
    const away = at({}, { makeTick: 299, makeSide: 'away', makePoints: 2 });
    expect(home).toBeGreaterThan(away);
    expect(away).toBeGreaterThan(calm);
    expect(at({}, { makeTick: 299, makeSide: 'home', makePoints: 3 })).toBeGreaterThan(home);
    const free = at({}, { makeTick: 299, makeSide: 'home', makePoints: 1 });
    expect(free).toBeGreaterThan(calm);
    expect(free).toBeLessThan(home);
    const steal = at({}, { stealTick: 299, stealSide: 'home' });
    expect(steal).toBeGreaterThan(calm);
    expect(steal).toBeLessThan(home);
    expect(at({}, { makeTick: 299, makeSide: 'home' }, 299 + 3 / TICK_S)).toBe(calm);
  });

  it('builds through a close finish and not a blowout, or earlier in the match', () => {
    const late = (game: number, margin: number, quarter = 4): number => at({ score: { home: 30 + margin, away: 30 }, clock: { ...base.clock, quarter, game } });
    expect(late(30, 2)).toBeGreaterThan(calm);
    expect(late(5, 2)).toBeGreaterThan(late(30, 2));
    expect(late(5, 12)).toBe(calm);
    expect(late(5, 2, 2)).toBe(calm);
  });

  it('roars at full time, most for the home side, then goes', () => {
    expect(crowdAtEnd({ home: 3, away: 2 }, 0)).toBe(1);
    expect(crowdAtEnd({ home: 2, away: 3 }, 0)).toBeLessThan(1);
    expect(crowdAtEnd({ home: 3, away: 2 }, 20)).toBe(0);
  });

  it('only gets louder with its level', () => {
    let was = crowdMix(0);
    expect(was).toEqual({ murmur: 0, roar: 0, claps: 0 });
    for (let v = 0.05; v <= 1.0001; v += 0.05) {
      const now = crowdMix(v);
      for (const k of ['murmur', 'roar', 'claps'] as const) expect(now[k]).toBeGreaterThanOrEqual(was[k]);
      was = now;
    }
  });
});

// ── The player, on a context that only takes notes ───────────────────────────

class FakeParam {
  value = 0;
  to: number[] = [];
  setValueAtTime(v: number): void {
    this.value = v;
  }
  linearRampToValueAtTime(v: number): void {
    this.to.push(v);
  }
  exponentialRampToValueAtTime(v: number): void {
    // As the browser does: nothing ramps exponentially to or from nothing.
    if (v <= 0) throw new RangeError('exponential ramp to zero');
  }
  setTargetAtTime(v: number): void {
    this.to.push(v);
  }
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  type = '';
  loop = false;
  buffer: unknown = null;
  onended: (() => void) | null = null;
  started = NaN;
  stopped = Infinity;
  constructor(private readonly ctx: FakeContext) {}
  connect<T>(to: T): T {
    return to;
  }
  start(at: number): void {
    this.started = at;
    this.ctx.sources.push(this);
  }
  stop(at: number): void {
    this.stopped = at;
  }
}

class FakeContext {
  state = 'suspended';
  currentTime = 0;
  readonly sampleRate = 800;
  readonly destination = {};
  readonly sources: FakeNode[] = [];
  private readonly listeners: (() => void)[] = [];
  addEventListener(_: string, fn: () => void): void {
    this.listeners.push(fn);
  }
  become(state: string): void {
    this.state = state;
    for (const fn of this.listeners) fn();
  }
  async resume(): Promise<void> {
    this.become('running');
  }
  createGain = (): FakeNode => new FakeNode(this);
  createOscillator = (): FakeNode => new FakeNode(this);
  createBufferSource = (): FakeNode => new FakeNode(this);
  createBiquadFilter = (): FakeNode => new FakeNode(this);
  createDynamicsCompressor = (): FakeNode => new FakeNode(this);
  createBuffer = (_: number, length: number, rate: number): unknown => ({ duration: length / rate, getChannelData: () => new Float32Array(length) });
  /** Move on, ending what is due. */
  advance(s: number): void {
    this.currentTime += s;
    for (const n of this.sources) if (n.stopped <= this.currentTime) n.onended?.();
  }
  get live(): FakeNode[] {
    return this.sources.filter((n) => n.stopped > this.currentTime);
  }
}

describe('the player', () => {
  const cue = (name: SoundName, delay = 0): Cue => ({ name, gain: 1, delay });
  const parts = (name: SoundName): number => PRESETS[name].tones.length + PRESETS[name].bursts.length;
  const make = (muted = false): { ctx: FakeContext; player: SoundPlayer; opened: () => number } => {
    const ctx = new FakeContext();
    let opened = 0;
    const player = new SoundPlayer(muted, () => {
      opened++;
      return ctx as unknown as AudioContext;
    });
    return { ctx, player, opened: () => opened };
  };

  it('opens nothing and saves nothing up before the first tap', async () => {
    const { ctx, player, opened } = make();
    player.play(cue('net'));
    player.crowd(0.5);
    player.hush();
    expect(opened()).toBe(0);
    await player.resume();
    expect(opened()).toBe(1);
    expect(player.running).toBe(true);
    expect(ctx.sources).toHaveLength(0);
    player.play(cue('net'));
    expect(ctx.sources).toHaveLength(parts('net'));
    await player.resume();
    expect(opened()).toBe(1);
  });

  it('plays every sound in the table', async () => {
    for (const name of Object.keys(PRESETS) as SoundName[]) {
      const { ctx, player } = make();
      await player.resume();
      player.play(cue(name, 0.2));
      expect(ctx.sources).toHaveLength(parts(name));
      for (const s of ctx.sources) {
        expect(s.started).toBeGreaterThanOrEqual(0.2);
        expect(s.stopped).toBeGreaterThan(s.started);
      }
    }
  });

  it('does not stack a sound on itself, or too many together', async () => {
    const { ctx, player } = make();
    await player.resume();
    for (let i = 0; i < 20; i++) player.play(cue('bounce'));
    expect(ctx.sources).toHaveLength(parts('bounce'));
    ctx.advance(PRESETS.bounce.gap);
    player.play(cue('bounce'));
    expect(ctx.sources).toHaveLength(2 * parts('bounce'));
    // A frame with everything in it: the small sounds give way, and there is a ceiling.
    for (let k = 0; k < 20; k++) {
      for (const n of Object.keys(PRESETS) as SoundName[]) player.play(cue(n));
      ctx.advance(0.02);
    }
    expect(ctx.live.length).toBeLessThan(MIX.most + 8);
  });

  it('hushes everything, the crowd too, and starts afresh after', async () => {
    const { ctx, player } = make();
    await player.resume();
    player.play(cue('buzzer'));
    player.crowd(0.5);
    expect(ctx.live).toHaveLength(parts('buzzer') + 3);
    player.hush();
    ctx.advance(MIX.hush + 0.02);
    expect(ctx.live).toHaveLength(0);
    player.play(cue('buzzer'));
    player.crowd(0.5);
    player.crowd(0.6);
    expect(ctx.live).toHaveLength(parts('buzzer') + 3);
  });

  it('muted, makes nothing and stops what was sounding; unmuted, carries on', async () => {
    const { ctx, player } = make(true);
    await player.resume();
    player.play(cue('net'));
    player.crowd(0.5);
    expect(ctx.sources).toHaveLength(0);
    player.setMuted(false);
    player.play(cue('net'));
    player.crowd(0.5);
    expect(ctx.live.length).toBeGreaterThan(0);
    player.setMuted(true);
    ctx.advance(MIX.hush + 0.02);
    expect(ctx.live).toHaveLength(0);
  });

  it('says when the browser puts it to sleep', async () => {
    const { ctx, player } = make();
    let slept = 0;
    const off = player.onStalled(() => slept++);
    await player.resume();
    expect(slept).toBe(0);
    ctx.become('interrupted');
    expect(slept).toBe(1);
    await player.resume();
    expect(player.running).toBe(true);
    off();
    ctx.become('suspended');
    expect(slept).toBe(1);
  });

  it('is silent where there is no audio', async () => {
    const player = new SoundPlayer(false, () => null);
    await player.resume();
    player.play(cue('net'));
    player.crowd(1);
    player.hush();
    expect(player.running).toBe(false);
  });
});

describe('the mute setting', () => {
  it('is remembered, starts on, and copes without storage', () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(readMuted(store)).toBe(false);
    writeMuted(true, store);
    expect(kept.get(MUTE_KEY)).toBe('1');
    expect(readMuted(store)).toBe(true);
    writeMuted(false, store);
    expect(readMuted(store)).toBe(false);
    const blocked = { getItem: (): string => { throw new Error('blocked'); }, setItem: (): void => { throw new Error('blocked'); } };
    expect(readMuted(blocked)).toBe(false);
    expect(() => writeMuted(true, blocked)).not.toThrow();
    expect(readMuted(undefined)).toBe(false);
  });
});
