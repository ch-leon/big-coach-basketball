// The contested bombs are found on seeds/ticks recorded on the 100m field.
import '../../helpers/beforeGoldStars';
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { describe, expect, it } from 'vitest';
import { sideSheet } from '../../../src/match/balance/measure';
import type { Side, Snapshot } from '../../../src/match/core/snapshot';
import { DEFAULT_AWAY, DEFAULT_HOME, labSheet } from '../../../src/match/lab/sheets';
import { highBall, KICK_CONTEST } from '../../../src/match/league/kickContest';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import type { KickChoice } from '../../../src/match/league/tactics';
import { buildKit } from '../../../src/art/match/kit';
import { PlayerFrameCache } from '../../../src/scenes/matchPlayers';
import { KickWatch } from '../../../src/match/view/kickLayer';
import { BALL_CENTRE_Y } from '../../../src/match/view/aerialBall';
import { LiveView, type ActorView } from '../../../src/match/view/liveView';
import { pictureContext, playerPicture, type PlayerPicture } from '../../../src/match/view/playerPicture';
import { highCatch } from '../../../src/match/view/bombContest';
import { screenPlayerFacing } from '../../../src/match/view/screenFacing';
import { fieldOffsetX, fieldToWorldPoint } from '../../../src/scenes/matchField';

type Outcome = 'caught' | 'contest' | 'knock-on';

/** Fix the positions and the draw so kick-planning changes cannot move these cases to another tick. */
class KickFixture extends LiveSim {
  constructor(private readonly lateChaser = false, private readonly withdraw = false) {
    super(sideSheet('H', { rating: 60 }), sideSheet('A', { rating: 60 }), 1);
  }

  protected override assignTargets(): void {}
  protected override stepPlay(): void {}
  protected override move(): void {
    const b = this.ball;
    if (b.kind !== 'flight' || b.via !== 'kick') return;
    const left = b.t0 + b.ticks - this.tick;
    if (left === 3) this.at('home', 0).body.pos.x += .25;
    if (left === 2 && this.withdraw) this.at('home', 0).body.pos.x = b.to.x - 8;
    if (left === 1 && this.lateChaser) this.at('home', 1).body.pos.x = b.to.x - .2;
  }

  kick(outcome: Outcome, kind: KickChoice = 'bomb', { lone = false, kickoff = false, outside = false, goal = false } = {}) {
    this.tick = 100;
    this.phase = { kind: 'play' };
    const chaser = this.at('home', 0), catcher = this.at('away', 0), kicker = this.at('home', 5);
    const to = { x: 50, y: outside ? -2 : 34 };
    for (const player of this.players) {
      player.body.pos = { x: 24, y: 6 + player.slot * 6 };
      player.body.vel = { x: 0, y: 0 };
      player.pose = 'idle';
    }
    kicker.body.pos = { x: 30, y: to.y };
    catcher.body.pos = { x: to.x + .5, y: to.y };
    if (!lone) chaser.body.pos = { x: to.x - 1.2, y: to.y };
    if (this.lateChaser) this.at('home', 1).body.pos = { x: to.x - 2, y: to.y };
    const peak = kind === 'bomb' ? KICK_CONTEST.bomb.peak : kickoff ? 20 : 12;
    const odds = highBall(chaser.stats.speed, catcher.stats.handling, peak, false);
    const rolls = outcome === 'contest' ? [0] : outcome === 'knock-on' ? [odds.won + odds.spill / 2, .2, .8] : [.99];
    this.rng.next = () => rolls.shift() ?? .99;
    this.pendingKick = { at: this.tick + 1, kicker: this.indexOf(kicker), to, receiver: this.indexOf(catcher), peak, kickoff, kind };
    this.step();
    const launch = this.snapshot();
    if (goal) this.goalUp = { side: kicker.side, kicker: this.indexOf(kicker), good: false };
    const arrives = launch.ball.flight!.arrivesTick;
    const frames = new Map([[launch.tick, launch]]);
    while (this.tick < arrives + 7) {
      this.step();
      frames.set(this.tick, this.snapshot());
    }
    return (offset: number) => frames.get(arrives + offset)!;
  }
}

function pictures(snap: Snapshot, previous: Snapshot): PlayerPicture[] {
  const context = pictureContext(snap, previous);
  return snap.players.map(p => playerPicture(p, previous.players.find(q => q.side === p.side && q.slot === p.slot) ?? p,
    snap.tick, snap.ball.holder, 1, context));
}

function jumpers(snap: Snapshot, previous: Snapshot): PlayerPicture[] {
  return pictures(snap, previous).filter(p => p.action === 'highReach' || p.action === 'airCatch');
}

describe('contested open-play bombs', () => {
  it.each<Outcome>(['caught', 'contest', 'knock-on'])('connects the grounded plant, reach and the actual %s', outcome => {
    const at = new KickFixture().kick(outcome);
    const cue = at(-1).bombContest!;
    expect(cue.arrivesTick).toBe(at(0).tick);
    expect(cue.releasedTick).toBeUndefined();
    expect(cue.players.map(p => [p.side, p.slot])).toEqual([['home', 0], ['away', 0]]);
    expect(cue.players.every(p => Math.hypot(p.x - cue.at.x, p.y - cue.at.y) <= KICK_CONTEST.bomb.contestM)).toBe(true);
    expect(jumpers(at(-5), at(-6))).toHaveLength(0);
    for (const [index, lift] of [0, 1, 3, 6].entries()) {
      const tick = -4 + index;
      expect(jumpers(at(tick), at(tick - 1))).toEqual(Array.from({ length: 2 }, () =>
        expect.objectContaining({ action: 'highReach', frame: index, lift, possession: false })));
    }
    const reach = jumpers(at(-1), at(-2));
    expect(new Set(reach.map(p => p.frame))).toEqual(new Set([3]));
    expect(reach.every(p => p.lift! > 0 && !p.possession)).toBe(true);
    expect(at(-1).ball.holder).toBeNull();

    expect(at(0).events).toEqual(expect.arrayContaining([expect.objectContaining({ detail: outcome })]));
    const holder = outcome === 'caught' ? { side: 'away', slot: 0 } : outcome === 'contest' ? { side: 'home', slot: 0 } : null;
    expect(at(0).ball.holder).toEqual(holder);
    const landing = pictures(at(0), at(-1));
    const gathers = landing.filter(p => p.possession);
    if (holder) {
      const player = at(0).players.find(p => p.side === holder.side && p.slot === holder.slot)!;
      expect(gathers).toEqual([expect.objectContaining({ who: player.who, action: 'airCatch', frame: 0, lift: 6 })]);
      expect(highCatch(at(0))?.primary).toMatchObject(holder);
    } else {
      expect(gathers).toHaveLength(0);
      const spill = at(0).ball.flight?.spill;
      expect(spill).toMatchObject({ player: { side: 'away', slot: 0 }, contested: true });
      expect(at(7).ball.flight?.spill).toEqual(spill);
      expect(highCatch(at(0))?.primary).toEqual(spill?.player);
    }
    expect(jumpers(at(3), at(2))).toEqual(Array.from({ length: 2 }, () => expect.objectContaining({ frame: 3, lift: 0 })));
    expect(jumpers(at(7), at(6))).toHaveLength(0);
  });

  it('keeps the feet planted and draws one ball through a catch or spill', () => {
    const fieldToWorld = (x: number, y: number) => fieldToWorldPoint(x, y, fieldOffsetX());
    const poses = new Map<string, PlayerPicture>();
    const ground = new Map<string, { x: number; y: number }>();
    const actors = (side: Side): ActorView[] => Array.from({ length: 9 }, (_, slot) => ({
      place: (x, y) => void ground.set(`${side}/${slot}`, { x, y }),
      play: () => {},
      paint: picture => void poses.set(`${side}/${slot}`, picture),
    }));
    let visible = false;
    const view = new LiveView({ players: { home: actors('home'), away: actors('away') }, fieldToWorld, ball: {
      place: () => {}, setRendered: v => { visible = v; },
    } });
    for (const outcome of ['caught', 'knock-on'] as const) {
      const at = new KickFixture().kick(outcome);
      const draw = (offset: number) => view.draw(at(offset - 1), at(offset), 1);
      const keys = ['home/0', 'away/0'];
      draw(-4);
      const feet = keys.map(key => ground.get(key)!);
      draw(-1);
      // The chaser took another quarter-metre step and the receiver stood still.
      // Neither ground position inherits the six-pixel lift on the actor image.
      expect(ground.get('away/0')).toEqual(feet[1]);
      expect(Math.abs(ground.get('home/0')!.y - feet[0]!.y)).toBeLessThanOrEqual(2);
      expect(keys.every(key => poses.get(key)!.lift! > 0)).toBe(true);
      expect(visible).toBe(true);
      expect([...poses.values()].filter(p => p.possession)).toHaveLength(0);
      draw(0);
      expect(visible).toBe(outcome === 'knock-on');
      expect([...poses.values()].filter(p => p.possession)).toHaveLength(outcome === 'knock-on' ? 0 : 1);
      if (outcome === 'knock-on') {
        draw(3);
        expect(visible).toBe(true);
      }
    }
  });

  it.each([false, true])('ends one ball and the kick trail at the actual painted hands (mirrored %s)', mirrored => {
    const kit = buildKit(0xe6b632, 0x21394a, 'v');
    const cache = new PlayerFrameCache({ home: kit, away: kit });
    const feet = new Map<string, { x: number; y: number }>();
    const shown = new Map<string, PlayerPicture>();
    const actors = (side: Side): ActorView[] => Array.from({ length: 9 }, (_, slot) => ({
      place(x, y) { feet.set(side + slot, { x, y }); }, play() {},
      paint(p) { shown.set(side + slot, p); }, ballAnchor: p => cache.ballAnchor(p),
    }));
    let centre = { x: 0, y: 0 }, visible = false;
    const view = new LiveView({
      players: { home: actors('home'), away: actors('away') },
      fieldToWorld(x, y) {
        const w = fieldToWorldPoint(x, y, fieldOffsetX());
        return { x: mirrored ? -w.x : w.x, y: w.y };
      },
      ball: {
        place(x, y, h, _d, m) { centre = { x: x + (m?.offsetX ?? 0), y: y - h + BALL_CENTRE_Y + (m?.offsetY ?? 0) }; },
        setRendered(v) { visible = v; },
      },
    });
    for (const kind of ['clear', 'receiver', 'chaser', 'late', 'spill']) {
      const taking = kind === 'late' || kind === 'chaser' ? 'contest' : kind === 'spill' ? 'knock-on' : 'caught';
      const at = new KickFixture(kind === 'late').kick(taking, 'bomb', { lone: kind === 'clear' });
      const watch = new KickWatch();
      watch.event({ kind: 'kick', tick: at(-4).tick - 1, text: 'bomb', side: 'home', slot: 0 }, at(-4));
      const award = at(0), before = at(-1);
      for (let i = -4; i <= 0; i++) {
        const s = at(i);
        const tip = view.kickPoint(s, at(i - 1));
        for (const event of s.events) watch.event(event, s);
        watch.tick(s, tip);
      }
      view.draw(before, award, .999);
      const lastFree = centre;
      expect(visible, kind).toBe(true);
      expect([...shown.values()].some(p => p.possession), kind).toBe(false);
      view.draw(before, award, 1);
      const ref = highCatch(award)!.primary;
      const player = shown.get(ref.side + ref.slot)!;
      const ground = feet.get(ref.side + ref.slot)!;
      const anchor = cache.ballAnchor(player);
      const hand = { x: ground.x + anchor.x, y: ground.y + anchor.y - (player.lift ?? 0) };
      expect(Math.hypot(lastFree.x - hand.x, lastFree.y - hand.y), kind).toBeLessThanOrEqual(1);
      const path = watch.kick!.path;
      expect(path[path.length - 1]?.tip, kind).toEqual(hand);
      expect(visible, kind).toBe(kind === 'spill');
      expect([...shown.values()].filter(p => p.possession), kind).toHaveLength(kind === 'spill' ? 0 : 1);
      if (kind === 'spill') {
        expect(centre).toEqual(hand);
        view.draw(at(2), at(3), 1);
        expect(centre.y).toBeGreaterThan(hand.y);
        const later = centre;
        view.draw(at(3), at(3), 1);
        expect(centre).toEqual(later);
      }
    }
  });

  it('lands the pair and shows a late winner on his feet without a third jump', () => {
    const at = new KickFixture(true).kick('contest');
    expect(at(-1).bombContest!.players[0]).toMatchObject({ side: 'home', slot: 0 });
    expect(at(0).ball.holder).toEqual({ side: 'home', slot: 1 });
    const take = pictures(at(0), at(-1)).find(p => p.possession);
    expect(take).toMatchObject({ who: at(0).players.find(p => p.side === 'home' && p.slot === 1)!.who, action: 'catch', lift: 0 });
    expect(jumpers(at(0), at(-1))).toEqual(Array.from({ length: 2 }, () => expect.objectContaining({ possession: false })));
  });

  it('fields lone bombs with planted feet, shares the reach with punts and kick-offs, and leaves grubbers alone', () => {
    for (const [kind, options] of [['bomb', { lone: true }], ['long', {}], ['long', { kickoff: true }], ['grubber', {}]] as const) {
      const at = new KickFixture().kick('caught', kind, options);
      expect(at(-1).bombContest).toBeUndefined();
      expect(at(0).bombContest).toBeUndefined();
      const prep = highCatch(at(-1));
      if (kind === 'grubber') {
        expect(prep).toBeUndefined();
        expect(jumpers(at(-1), at(-2))).toHaveLength(0);
      } else {
        expect(prep).toMatchObject({ frame: 3, lift: 'lone' in options ? 0 : 6, primary: { side: 'away', slot: 0 } });
        expect(prep!.contenders).toHaveLength('lone' in options ? 1 : 2);
        expect(highCatch(structuredClone(at(-1)))).toEqual(prep);
      }
      expect(pictures(at(0), at(-1)).filter(p => p.possession)).toEqual([expect.objectContaining({
        action: kind === 'grubber' ? 'catch' : 'airCatch', lift: kind === 'grubber' || 'lone' in options ? 0 : 6 })]);
    }
  });

  it('raises the hands as a lone fullback runs under a long punt', () => {
    replayBeforeRunningLines();
    const sim = new LiveSim(labSheet(DEFAULT_HOME), labSheet(DEFAULT_AWAY), 4);
    const picturesBeforeCatch: Snapshot[] = [];
    let longPunt = false;
    while (!sim.finished) {
      sim.step();
      const snap = sim.snapshot();
      for (const e of snap.events) {
        if (e.kind === 'kick' || e.kind === 'kickoff' || e.kind === 'drop-out') longPunt = e.kind === 'kick' && e.detail === 'long';
      }
      picturesBeforeCatch.push(snap);
      if (picturesBeforeCatch.length > 6) picturesBeforeCatch.shift();
      const prev = picturesBeforeCatch[4];
      if (longPunt && prev?.highCatch?.players.length === 1 && prev.ball.flight?.receiver?.slot === 0
        && snap.events.some(e => e.kind === 'set-start' && e.detail === 'caught' && e.slot === 0)
        && snap.ball.holder?.side === prev.ball.flight.receiver.side) break;
    }
    const first = picturesBeforeCatch[0]!;
    expect(picturesBeforeCatch[5]?.events).toContainEqual(expect.objectContaining({ kind: 'set-start', detail: 'caught', slot: 0 }));
    const receiver = first.ball.flight!.receiver!;
    const arrives = first.ball.flight!.arrivesTick;
    for (let i = 1; i < picturesBeforeCatch.length; i++) {
      const s = picturesBeforeCatch[i]!, prev = picturesBeforeCatch[i - 1]!;
      const left = 5 - i;
      expect(s.tick).toBe(arrives - left);
      const held = left === 0;
      expect(jumpers(s, prev)).toEqual([expect.objectContaining({
        who: receiver.who, action: held ? 'airCatch' : 'highReach', frame: held ? 0 : 4 - left, lift: 0, possession: held,
      })]);
    }
  });

  it('keeps Wade facing into the opening kick through his reach and catch, on either screen orientation', () => {
    const sim = new LiveSim(labSheet(DEFAULT_HOME), labSheet(DEFAULT_AWAY), 1);
    while (sim.tick < 114) sim.step();
    let previous = sim.snapshot();
    const flight = previous.ball.flight!;
    const incoming = { headX: flight.from.x - flight.to.x, headY: flight.from.y - flight.to.y };
    const receiver = flight.receiver!;
    for (let tick = 115; tick <= 123; tick++) {
      sim.step();
      const snap = sim.snapshot();
      const p = snap.players.find(p => p.who === receiver.who)!;
      const before = previous.players.find(p => p.who === receiver.who)!;
      for (const dir of [1, -1]) {
        const face = screenPlayerFacing(incoming, incoming, dir);
        const picture = playerPicture(p, before, tick, snap.ball.holder, dir, pictureContext(snap, previous));
        expect(picture.left, `tick ${tick}, direction ${dir}`).toBe(face.left);
        if (tick >= 116) expect(picture).toMatchObject({ ...face, action: tick < 120 ? 'highReach' : 'airCatch',
          possession: tick >= 120, lift: 0 });
      }
      previous = snap;
    }
  });

  it('starts a lone kickoff spill from the same side as the raised hands', () => {
    const sim = new LiveSim(labSheet('rival-diggers'), labSheet('rival-scorpions'), 27);
    while (sim.tick < 119) sim.step();
    const reach = sim.snapshot();
    const flight = reach.ball.flight!;
    const incoming = { headX: flight.from.x - flight.to.x, headY: flight.from.y - flight.to.y };
    const plant = highCatch(reach)!.contenders;
    expect(plant).toHaveLength(1);
    expect(plant[0]).toMatchObject(incoming);
    sim.step();
    expect(sim.snapshot().ball.flight?.spill).toMatchObject({ ...incoming, contested: false, player: { who: plant[0]!.who } });
  });

  it('brings a released pair down and yields immediately to contact; goals and touch have no reach', () => {
    const released = new KickFixture(false, true).kick('caught');
    expect(highCatch(released(-2))).toMatchObject({ action: 'airCatch', releasedTick: released(-2).tick });
    expect(highCatch(released(0))?.lift).toBe(0);
    const at = new KickFixture().kick('caught');
    const s = structuredClone(at(0));
    const catcher = s.players.find(p => p.side === 'away' && p.slot === 0)!;
    catcher.pose = 'tackled';
    expect(playerPicture(catcher, catcher, s.tick, s.ball.holder, 1, pictureContext(s))).toMatchObject({ action: 'tackled', lift: 0 });
    for (const options of [{ outside: true }, { goal: true }]) {
      const flight = new KickFixture().kick('caught', 'long', options);
      expect(highCatch(flight(-1))).toBeUndefined();
    }
  });

  it('stages a contested catch in ordinary match play using the sim snapshots', () => {
    replayBeforeRunningLines();
    // Diggers v Scorpions seed 27 stages a catch at 495. The lab's seed 1 stages one at 554.
    // The open-play dummy moves the earlier fixtures. With it off, Diggers seed 19 and the
    // lab's seed 26 still stage. Seed 20 was listed after those two, so the old test returned
    // before playing it.
    const fixtures = [
      { home: 'rival-diggers', away: 'rival-scorpions', seed: 27 },
      { home: DEFAULT_HOME, away: DEFAULT_AWAY, seed: 1 },
    ];
    const stage = (home: string, away: string, seed: number): boolean => {
      const sim = new LiveSim(labSheet(home), labSheet(away), seed);
      let prev = sim.snapshot();
      let before = prev;
      while (!sim.finished && sim.tick < 3000) {
        sim.step();
        const snap = sim.snapshot();
        if (prev.bombContest?.arrivesTick === snap.tick && snap.events.some(e => e.kind === 'set-start' && e.detail === 'caught')) {
          const reach = jumpers(prev, before);
          if (reach.length === 2 && reach.every(p => p.lift! > 0) && jumpers(snap, prev).some(p => p.possession)) return true;
        }
        before = prev;
        prev = snap;
      }
      return false;
    };
    for (const { home, away, seed } of fixtures) expect(stage(home, away, seed), `${home} ${seed}`).toBe(true);
    const restore = applyTuning({ 'scrum.on': 0, 'live.dummyChance': 0 });
    try {
      expect(stage('rival-diggers', 'rival-scorpions', 19)).toBe(true);
      expect(stage(DEFAULT_HOME, DEFAULT_AWAY, 26)).toBe(true);
    } finally { restore(); }
  });
});
