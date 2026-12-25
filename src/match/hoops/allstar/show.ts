// src/match/hoops/allstar/show.ts — the All-Star contests as something to watch. Like the
// dunk reel (view/show/reel.ts) each is a scripted stand-in for the sim: it moves ten men and a
// ball through the match's own snapshots and events, so the match's scene, stage, sounds and
// Runner play it. What happens in it is decided already (dunks.ts, threes.ts); this only says
// where everyone is while it does. It stops and waits when the coach has a pick to make.
//
// The contestants are the away side, so they attack the far ring, whose board faces the camera.
// The home five are along for the night.
import type { MatchSim } from '../../core/engine';
import { TICK_S } from '../../core/engine';
import type { Vec } from '../../core/vec';
import { ballPlace } from '../ball';
import { fromBaseline, hoopAt, zoneOf, type Dir } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsTeamSheet } from '../sheets';
import { HoopsSim } from '../sim';
import type { HoopsBall, HoopsEvent, HoopsSnapshot } from '../snapshot';
import { SHOW } from '../view/show/choreo';
import { REEL } from '../view/show/reel';
import { dunkContest, type DunkContest, type DunkGo } from './dunks';
import { ALLSTAR, type Tier } from './knobs';
import type { StarSetup } from './contest';
import { shootout, type Ball, type Round, type Shootout, type ThreePick } from './threes';

/** The night's two sides on the floor: the contestants and the man who throws the lobs, and five more to watch. */
export interface StarSheets {
  /** Its five are the field, in order, then the passer. */
  field: HoopsTeamSheet;
  crew: HoopsTeamSheet;
}
const DIR: Dir = -1;
const SIDE = 'away' as const;
/** The first contestant's place among the ten, and the passer's. */
export const FIRST = 5;
const PASSER = FIRST + 4;

/** Ticks and metres of the picture. None of it decides anything. */
export const STAGING = {
  /** A walk to the mark or back to the line, m/s, and the least time between one go and the next. */
  walk: 4.2,
  between: 16,
  /** After a dunk: the cards come up, and the next man is called. After a miss, his second go. */
  cards: 26,
  after: 62,
  missed: 46,
  /** Before a round of shooting, after it, and at the end of the night. */
  ready: 22,
  shot: 34,
  podium: 70,
  /** A gather before each three. */
  gather: 7,
} as const;

const at = (depth: number, across: number): Vec => fromBaseline(DIR, depth, across);
const far = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a: Vec, b: Vec, u: number): Vec => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Who is up, and how far the go has got, for whatever is drawn round the court. */
export type ShowPart = 'wait' | 'setup' | 'go' | 'after' | 'podium';

abstract class ContestShow implements MatchSim<HoopsSnapshot> {
  tick = 0;
  finished = false;
  /** Where the show is, and ticks since it got there. */
  part: ShowPart = 'setup';
  protected t = 0;
  protected readonly men: { at: Vec; heading: Vec }[];
  protected events: HoopsEvent[] = [];
  protected ball: HoopsBall;
  protected phase: HoopsSnapshot['phase'] = 'half-court';
  private readonly base: HoopsSnapshot;
  /** The man who has won, once he is announced. */
  protected cheer: number | null = null;
  protected score = 0;
  protected clockLeft = ALLSTAR.threes.clock;

  constructor(sheets: StarSheets, protected readonly setup: StarSetup) {
    this.base = structuredClone(new HoopsSim(sheets.crew, sheets.field, setup.seed).snapshot());
    this.men = this.base.players.map((_, i) => ({ at: this.spot(i), heading: { x: DIR, y: 0 } }));
    this.ball = { kind: 'held', by: FIRST, dribbling: false };
  }

  /** Where a man stands when he has nothing to do. */
  protected abstract spot(i: number): Vec;
  protected abstract advance(): void;

  protected go(part: ShowPart): void {
    this.part = part;
    this.t = 0;
  }
  protected name(id: number): string {
    return `#${this.base.players[id]!.num} ${this.base.players[id]!.name}`;
  }
  protected emit(e: Omit<HoopsEvent, 'tick' | 'side'>): void {
    this.events.push({ tick: this.tick, side: SIDE, ...e });
  }
  /** One tick of a stroll. True once he is there. */
  protected walk(i: number, to: Vec, pace: number = STAGING.walk): boolean {
    const m = this.men[i]!;
    const d = far(m.at, to);
    const step = pace * TICK_S;
    const next = d <= step ? to : mix(m.at, to, step / d);
    this.put(i, next);
    return d <= step;
  }
  /** Move him there, facing the way he went, or the ring if he hardly moved. */
  protected put(i: number, to: Vec): void {
    const m = this.men[i]!;
    const d = far(m.at, to);
    const hoop = hoopAt(DIR);
    const by = d > 0.02 ? { x: to.x - m.at.x, y: to.y - m.at.y } : { x: hoop.x - to.x, y: hoop.y - to.y };
    const n = Math.hypot(by.x, by.y) || 1;
    m.heading = { x: by.x / n, y: by.y / n };
    m.at = { ...to };
  }

  step(): void {
    if (this.finished) return;
    this.tick++;
    this.t++;
    this.events = [];
    this.advance();
  }

  snapshot(): HoopsSnapshot {
    const { base } = this;
    const players = base.players.map((p) => ({ ...p, at: { ...this.men[p.id]!.at }, heading: { ...this.men[p.id]!.heading }, job: 'space' as const }));
    const place = ballPlace(this.ball, this.tick, (id) => ({ pos: players[id]!.at, heading: players[id]!.heading }));
    return {
      ...base,
      tick: this.tick,
      events: this.events.map((e) => ({ ...e })),
      players,
      ball: { ...this.ball },
      ballAt: place.at,
      ballLift: place.lift,
      score: { home: 0, away: this.score },
      offence: SIDE,
      dir: DIR,
      phase: this.phase,
      clock: { ...base.clock, game: this.clockLeft, running: false, shot: null },
      finished: this.finished,
      exhibition: { cheer: this.cheer },
    };
  }
}

// ── The dunk contest ─────────────────────────────────────────────────────────

const SHOT = REEL.gather + REEL.gatherFor - REEL.go;
const DOWN = SHOT + REEL.flight;
const PASS = REEL.pass - REEL.go;
const GATHER = REEL.gather - REEL.go;

export class DunkShow extends ContestShow {
  contest: DunkContest;
  /** The go on now (or next, while he walks up). */
  index = 0;
  private start: Vec = at(9, 0);

  /** `picks` belongs to the caller, who adds to it: the show looks when it needs one. `from` is the go to come in at. */
  constructor(sheets: StarSheets, setup: StarSetup, private readonly picks: readonly Tier[], from = 0) {
    super(sheets, setup);
    this.contest = this.read();
    this.index = Math.min(from, this.contest.goes.length);
    this.clockLeft = 1;
    this.call();
    this.put(this.up, this.start);
    if (this.over) this.go('podium');
  }

  private read(): DunkContest {
    return dunkContest(this.setup.seed, this.setup.field, this.setup.ours, this.picks);
  }
  private get over(): boolean {
    return this.contest.places !== null && this.index >= this.contest.goes.length;
  }
  /** The go on now, once it is known. */
  get current(): DunkGo | null {
    return this.contest.goes[this.index] ?? null;
  }
  /** The man up now, by his place in the field. */
  get man(): number {
    return this.current?.man ?? this.contest.waiting?.man ?? this.contest.places?.[0] ?? 0;
  }
  private get up(): number {
    return FIRST + this.man;
  }
  /** Goes that are over and marked: the standings count these. */
  get marked(): number {
    return this.index + (this.part === 'after' && this.t >= STAGING.cards ? 1 : 0);
  }

  protected spot(i: number): Vec {
    if (i === PASSER) return at(9.6, 5.2);
    return i < FIRST ? at(2.6 + i * 1.45, 7) : at(3 + (i - FIRST) * 1.6, -6.9);
  }

  /** The next man to his mark. */
  private call(): void {
    this.start = at(8.8, this.index % 2 ? 2.7 : -2.7);
    this.ball = { kind: 'held', by: this.up, dribbling: true };
    this.phase = 'half-court';
    this.go('setup');
  }

  /** Everyone without a job goes back to his spot. */
  private rest(...busy: number[]): void {
    for (let i = 0; i < this.men.length; i++) if (!busy.includes(i)) this.walk(i, this.spot(i));
  }

  protected advance(): void {
    const { t } = this;
    if (this.part === 'podium') {
      const first = FIRST + this.contest.places![0]!;
      this.cheer = first;
      this.ball = { kind: 'loose', from: at(1, 4), to: at(1, 4), t0: this.tick - 100, ticks: 1, fromLift: 0, chaser: PASSER };
      this.walk(first, at(6.5, 0));
      this.rest(first);
      if (t >= STAGING.podium) this.finished = true;
      return;
    }
    const up = this.up;
    if (this.part === 'setup' || this.part === 'wait') {
      const there = this.walk(up, this.start);
      const lob = this.current?.pick.move.oop === true;
      const set = !lob || this.walk(PASSER, at(7, 4.4));
      this.rest(up, ...(lob ? [PASSER] : []));
      this.ball = { kind: 'held', by: lob && there ? PASSER : up, dribbling: true };
      if (!this.current) {
        if (this.part !== 'wait' && there) this.go('wait');
        this.contest = this.read();
        if (this.current) this.go('setup');
        return;
      }
      if (there && set && t >= STAGING.between) this.go('go');
      return;
    }
    const { pick, made } = this.current!;
    const { move } = pick;
    const lob = move.oop;
    const rim = at(hoopAt(DIR).x + 1.1, Math.sign(this.start.y - hoopAt(DIR).y) * -0.45);
    if (this.part === 'go') {
      if (t <= GATHER) this.put(up, mix(this.start, rim, (t / GATHER) ** 1.15));
      this.rest(up, PASSER);
      if (lob && t === PASS) {
        this.ball = { kind: 'pass', from: { ...this.men[PASSER]!.at }, to: rim, t0: this.tick, ticks: GATHER - PASS, passer: PASSER, receiver: up, fate: 'complete', by: null, setup: true, lob: true };
        this.emit({ kind: 'pass', player: PASSER, to: up, lob: true, text: `${this.name(PASSER)} throws it up for ${this.name(up)}` });
      }
      if (t === GATHER) this.ball = { kind: 'held', by: up, dribbling: false };
      if (t >= GATHER) this.phase = 'shot';
      const facts = { player: up, zone: 'rim' as const, points: 2 as const, fast: true, dunk: true, style: move.style, contest: 'open' as const, ...(lob ? { oop: true as const, assist: PASSER } : {}), ...(made ? {} : { flop: true as const }) };
      if (t === SHOT) {
        this.ball = { kind: 'shot', from: { ...rim }, to: hoopAt(DIR), t0: this.tick, ticks: REEL.flight, shooter: up, made, zone: 'rim', points: 2, assist: lob ? PASSER : null, fast: true, dunk: true, style: move.style, ...(lob ? { oop: true as const } : {}), ...(made ? {} : { flop: true as const }) };
        this.emit({ kind: 'shot', ...facts, text: `${this.name(up)} goes up` });
      }
      if (t < DOWN) return;
      this.ball = { kind: 'loose', from: hoopAt(DIR), to: made ? at(0.6, 1.4) : at(4.6, rim.y > hoopAt(DIR).y ? -4.4 : 4.4), t0: this.tick, ticks: made ? 14 : 20, fromLift: HOOPS.court.rimHeight, chaser: PASSER };
      this.phase = 'inbound';
      if (made) this.emit({ kind: 'make', ...facts, text: `${this.name(up)} throws it down` });
      else this.emit({ kind: 'miss', ...facts, call: 'CLANG!', text: `${this.name(up)} puts it off the ring` });
      this.go('after');
      return;
    }
    // Pleased with himself or picking himself up; then back to the line, or to his mark for another go.
    const { score } = this.current!;
    if (t * TICK_S > (made ? SHOW.strut : SHOW.rueful)) this.walk(up, made || score !== null ? this.spot(up) : this.start);
    else this.put(up, this.men[up]!.at);
    this.rest(up);
    if (t < (score === null ? STAGING.missed : STAGING.after)) return;
    this.index++;
    if (this.over) this.go('podium');
    else this.call();
  }
}

// ── The shootout ─────────────────────────────────────────────────────────────

/** Where he shoots each rack from, and where the rack stands beside him. */
export function rackSpots(): readonly { shoot: Vec; rack: Vec }[] {
  const c = HOOPS.court;
  const hoop = c.hoopIn;
  const r = c.threeArc + 0.3;
  const side = c.threeCorner + 0.3;
  const wing = (deg: number): { shoot: Vec; rack: Vec } => {
    const a = (deg * Math.PI) / 180;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    // To his right as he faces the ring.
    return { shoot: at(hoop + dx * r, dy * r), rack: at(hoop + dx * (r + 0.35) + dy * 1.15, dy * (r + 0.35) - dx * 1.15) };
  };
  return [
    { shoot: at(hoop, -side), rack: at(hoop - 1.15, -side - 0.35) },
    wing(-42),
    wing(0),
    wing(42),
    { shoot: at(hoop, side), rack: at(hoop + 1.15, side + 0.35) },
  ];
}

export class ThreeShow extends ContestShow {
  contest: Shootout;
  index = 0;
  /** Seconds of the round gone. */
  clock = 0;
  /** The ball he is on: the next to leave his hands, or the last that did. */
  ballNo = 0;
  private readonly spots = rackSpots();

  /** `pick` is asked for when the show needs it. `from` is the round to come in at. */
  constructor(sheets: StarSheets, setup: StarSetup, private readonly pick: () => ThreePick | null, from = 0) {
    super(sheets, setup);
    this.contest = this.read();
    this.index = Math.min(from, this.contest.rounds.length);
    this.call();
    this.put(this.up, this.spots[this.first]!.shoot);
    if (this.over) this.go('podium');
  }

  private read(): Shootout {
    return shootout(this.setup.seed, this.setup.field, this.setup.ours, this.pick());
  }
  private get over(): boolean {
    return this.contest.places !== null && this.index >= this.contest.rounds.length;
  }
  get current(): Round | null {
    return this.contest.rounds[this.index] ?? null;
  }
  get man(): number {
    return this.current?.man ?? this.contest.waiting?.man ?? this.contest.places?.[0] ?? 0;
  }
  private get up(): number {
    return FIRST + this.man;
  }
  /** The coach's man is seen from the first rack; the others are picked up on their last. */
  get first(): number {
    return this.man === this.setup.ours ? 0 : ALLSTAR.threes.racks - 1;
  }
  /** Balls that have come down (or not gone up in time): what his score counts. */
  get down(): readonly Ball[] {
    const r = this.current;
    if (!r) return [];
    if (this.part === 'after') return r.balls;
    if (this.part !== 'go') return r.balls.filter((b) => b.rack < this.first);
    return r.balls.filter((b) => b.at + ALLSTAR.threes.flight <= this.clock + 1e-6);
  }
  /** Balls still on each rack. */
  left(rack: number): number {
    const r = this.current;
    const n = ALLSTAR.threes.balls;
    if (!r || this.part === 'setup' || this.part === 'wait') return r && rack < this.first ? 0 : n;
    return r.balls.filter((b) => b.rack === rack && (b.from > this.clock || b.from > ALLSTAR.threes.clock)).length;
  }

  protected spot(i: number): Vec {
    if (i >= FIRST) return at(11.4, (i - FIRST - 2) * 1.5);
    return at(17.5, (i - 2) * 2);
  }

  private call(): void {
    this.phase = 'half-court';
    this.ballNo = this.first * ALLSTAR.threes.balls;
    this.clock = this.current ? this.current.balls[this.ballNo]!.from : 0;
    this.clockLeft = ALLSTAR.threes.clock - this.clock;
    this.score = this.down.reduce((a, b) => a + b.points, 0);
    this.waitAtRack(this.first);
    this.go('setup');
  }
  /** The next ball is on the rack. */
  private waitAtRack(rack: number): void {
    const { rack: r } = this.spots[rack]!;
    this.ball = { kind: 'loose', from: r, to: r, t0: this.tick, ticks: 1e6, fromLift: 1, chaser: this.up };
  }
  private rest(...busy: number[]): void {
    for (let i = 0; i < this.men.length; i++) if (!busy.includes(i)) this.walk(i, this.spot(i));
  }

  protected advance(): void {
    const { t } = this;
    if (this.part === 'podium') {
      const first = FIRST + this.contest.places![0]!;
      this.cheer = first;
      this.walk(first, at(6.5, 0));
      this.rest(first);
      if (t >= STAGING.podium) this.finished = true;
      return;
    }
    const up = this.up;
    this.rest(up);
    if (this.part === 'setup' || this.part === 'wait') {
      const there = this.walk(up, this.spots[this.first]!.shoot, STAGING.walk * 1.4);
      if (!this.current) {
        if (this.part !== 'wait' && there) this.go('wait');
        this.contest = this.read();
        if (this.current) this.go('setup');
        return;
      }
      if (there && t >= STAGING.ready) this.go('go');
      return;
    }
    if (this.part === 'after') {
      this.phase = 'half-court';
      this.put(up, this.men[up]!.at);
      if (t < STAGING.shot) return;
      this.index++;
      if (this.over) this.go('podium');
      else this.call();
      return;
    }
    this.shoot(up);
  }

  /** One tick of a round, off its clock. */
  private shoot(up: number): void {
    const k = ALLSTAR.threes;
    const { balls } = this.current!;
    const was = this.clock;
    this.clock += TICK_S;
    this.clockLeft = Math.max(0, k.clock - this.clock);
    const b = balls[this.ballNo]!;
    const spot = this.spots[b.rack]!;
    const crossed = (s: number): boolean => was < s && this.clock >= s;
    // Out of time with it still in his hands: that is the round.
    if (!b.counts && this.clock >= k.clock) {
      this.waitAtRack(b.rack);
      this.go('after');
      return;
    }
    if (this.clock < b.from) {
      // Over to the next rack.
      const prev = this.spots[b.rack - 1];
      const walk = b.from - (balls[this.ballNo - 1]!.at + k.flight + k.bounce);
      if (b.slot === 0 && prev && this.clock > b.from - walk) {
        // Round the arc, not through it.
        const u = clamp01(1 - (b.from - this.clock) / walk);
        const hoop = hoopAt(DIR);
        const line = mix(prev.shoot, spot.shoot, u);
        const r = far(prev.shoot, hoop) * (1 - u) + far(spot.shoot, hoop) * u;
        const d = far(line, hoop) || 1;
        this.put(up, { x: hoop.x + ((line.x - hoop.x) / d) * r, y: hoop.y + ((line.y - hoop.y) / d) * r });
        this.phase = 'half-court';
        this.waitAtRack(b.rack);
      }
      return;
    }
    if (this.clock < b.at) {
      this.put(up, spot.shoot);
      this.ball = { kind: 'held', by: up, dribbling: false };
      this.phase = b.at - this.clock <= STAGING.gather * TICK_S ? 'shot' : 'half-court';
      return;
    }
    const zone = zoneOf(spot.shoot, DIR) === 'corner' ? ('corner' as const) : ('three' as const);
    if (crossed(b.at)) {
      const hoop = hoopAt(DIR);
      const d = far(spot.shoot, hoop);
      const from = mix(spot.shoot, hoop, HOOPS.ball.handReach / d);
      this.phase = 'shot';
      this.ball = { kind: 'shot', from, to: hoop, t0: this.tick, ticks: Math.round(k.flight / TICK_S), shooter: up, made: b.made, zone, points: 3, assist: null, fast: false, at: { ...spot.shoot } };
      this.emit({ kind: 'shot', player: up, zone, points: 3, contest: 'open', call: '', text: `${this.name(up)} shoots` });
      return;
    }
    if (this.ball.kind !== 'shot' || this.tick < this.ball.t0 + this.ball.ticks) return;
    this.score += b.points;
    // In, or away off the ring to nobody.
    const out = at(3.4, b.slot % 2 ? 3 : -3);
    this.ball = { kind: 'loose', from: hoopAt(DIR), to: b.made ? at(1.4, 0.4) : out, t0: this.tick, ticks: 14, fromLift: HOOPS.court.rimHeight, chaser: up };
    this.phase = 'inbound';
    if (b.made) this.emit({ kind: 'make', player: up, zone, points: 3, call: b.money ? `MONEY! +${b.points}` : `+${b.points}`, text: `${this.name(up)} makes it` });
    else this.emit({ kind: 'miss', player: up, zone, points: 3, call: '', text: `${this.name(up)} misses` });
    if (this.ballNo === balls.length - 1) this.go('after');
    else this.ballNo++;
  }
}
