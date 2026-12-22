import { describe, expect, it } from 'vitest';
import { countEvents, sideSheet } from '../../../src/match/balance/measure';
import { SET_TACKLES } from '../../../src/config';
import { contactPoseAt, CONTACT_FOOT } from '../../../src/art/prototype/contact';
import { FIELD_LENGTH, MID_Y } from '../../../src/match/core/field';
import { cornerCoverChance } from '../../../src/match/league/cornerCover';
import { LiveSim, LIVE } from '../../../src/match/league/live';
import { FULLBACK, KICKER } from '../../../src/match/league/roles';
import { Commentator, lineKey } from '../../../src/match/view/commentary';
import { advanceContactAnimation, heldUpCarrier } from '../../../src/match/view/contactAnimation';
import { popupFor } from '../../../src/match/view/popups';

class Finish extends LiveSim {
  constructor() {
    super(sideSheet('H', { rating: 60 }), sideSheet('A', { rating: 60 }), 652);
    this.tick = 100;
    this.attacking = 'home';
    this.dir = this.ends = 1;
    this.phase = { kind: 'play' };
    this.retreat = null;
    for (const p of this.players) {
      p.body.pos = { x: FIELD_LENGTH / 2, y: MID_Y };
      p.lockUntil = p.cooldownUntil = 0;
    }
  }

  dive(metres: number, roll: number) {
    const c = this.at('home', 2), t = this.at('away', FULLBACK);
    this.ball = { kind: 'held', by: this.indexOf(c) };
    c.body.pos = { x: FIELD_LENGTH - metres, y: 6 };
    t.body.pos = { x: c.body.pos.x, y: 8 };
    c.body.vel = c.body.heading = { x: 1, y: 0 };
    t.body.vel = { x: 0, y: -1 };
    this.rng.next = () => roll;
    const cover = this.cornerCover(c, this.side('away'));
    if (cover) this.diveForCorner(c, cover);
    return this.snapshot();
  }

  crossLine(last = false, siren = false) {
    const c = this.at('home', 2);
    this.ball = { kind: 'held', by: this.indexOf(c) };
    c.body.pos = { x: FIELD_LENGTH + 0.2, y: MID_Y };
    this.at('away', 1).body.pos = { x: FIELD_LENGTH, y: MID_Y - 1 };
    this.at('away', 2).body.pos = { x: FIELD_LENGTH, y: MID_Y + 1 };
    this.at('away', 3).body.pos = { x: FIELD_LENGTH, y: MID_Y + 4 };
    this.tackles = last ? SET_TACKLES - 1 : 0;
    this.half = 2;
    this.siren = siren;
    this.rng.next = () => 0;
    expect(this.heldUpAtLine(c)).toBe(true);
    return this.snapshot();
  }

  race() {
    const d = this.at('away', FULLBACK);
    d.body.pos = { x: FIELD_LENGTH + 1, y: 24 };
    this.lastKicker = this.indexOf(this.at('home', KICKER));
    this.ball = { kind: 'loose', pos: { ...d.body.pos }, vel: { x: 0, y: 0 } };
    this.attacking = this.raceFor = 'away';
    this.dir = -1;
    this.scramble = true;
    this.landings();
    return this.phase;
  }

  finishTackle() {
    this.tick += LIVE.contactTicks;
    this.stepTackle({ kind: 'tackle', carrier: this.indexOf(this.holder()!), tackler: this.lastKicker,
      t0: this.tick - LIVE.contactTicks, big: false, wrestle: null, wreck: 0 });
    return this.phase;
  }
}

describe('desperate defence on the default field', () => {
  it('rewards good reads and a shorter reach, and keeps front-line tackles outside the dive zone', () => {
    expect(cornerCoverChance(2, 6, 6, 20)).toBeGreaterThan(cornerCoverChance(2, 6, 6, -20));
    expect(cornerCoverChance(1, 6, 6)).toBeGreaterThan(cornerCoverChance(2, 6, 6));
    expect(new Finish().dive(11, 0).events).toHaveLength(0);
    expect(new Finish().dive(1, 0).events[0]).toMatchObject({ kind: 'tackle', detail: 'try-saver' });
    expect(new Finish().dive(1, 0.55).events[0]?.kind).toBe('cover-miss');
  });

  it('shows the ankle tap and carries the runner forward into a single tackle short of the line', () => {
    const sim = new Finish();
    const snap = sim.dive(6, 0.55);
    const event = snap.events[0]!;
    expect(event).toMatchObject({ kind: 'tackle', detail: 'ankle-tap', slot: FULLBACK });
    expect(lineKey(event, false)).toBe('tackle:ankle-tap');
    expect(new Commentator(1, { home: 'H', away: 'A' }).line(event)).toMatch(/ankle|heels|short/i);
    expect(popupFor(event)?.word).toBe('ANKLE TAP!');
    expect(advanceContactAnimation(null, snap)?.variant).toBe('ankle');
    expect(countEvents(snap.events)).toMatchObject({ tackles: 1, trySavers: 1, ankleTaps: 1 });
    for (let i = 0; i < LIVE.contactTicks; i++) sim.step();
    expect(sim.phaseKind).toBe('ruck');
    expect(sim.tackleCount).toBe(1);
    expect(sim.snapshot().ball.x).toBeGreaterThan(snap.ball.x);
    expect(sim.snapshot().ball.x).toBeLessThan(FIELD_LENGTH);
    expect(sim.points.home).toBe(0);
  });

  it.each([false, true])('keeps the two defenders under the ball until the wrap clears (last = %s)', last => {
    const sim = new Finish();
    const first = sim.crossLine(last);
    const side = last ? 'away' : 'home';
    expect(first.events[0]?.kind).toBe('held-up');
    expect(first.contact?.defenders.map(p => p.slot).sort()).toEqual([1, 2]);
    expect(first.ball.holder?.side).toBe(side);
    expect(first.events.some(e => e.kind === 'handover')).toBe(last);
    expect(sim.tackleCount).toBe(last ? 0 : 1);
    for (let i = 0; i < LIVE.downTicks; i++) {
      const snap = sim.snapshot();
      expect(heldUpCarrier(snap)).toMatchObject({ side: 'home', slot: 2 });
      const contact = advanceContactAnimation(null, snap)!;
      expect(contact.kind).toBe('wrap');
      const pose = contactPoseAt(contact);
      expect(pose.owner).toMatchObject({ side: 'home', slot: 2 });
      expect(pose.ball[1]).toBeLessThan(CONTACT_FOOT - 6);
      if (i === 5) expect(pose.defenders.every(d => d.grip === 1)).toBe(true);
      expect(snap.ball.holder?.side).toBe(side);
      sim.step();
    }
    expect(heldUpCarrier(sim.snapshot())).toBeUndefined();
    expect(sim.snapshot().contact).toBeUndefined();
    expect(sim.phaseKind).toBe('set-piece');
  });

  it('shows the hold at the siren, releases it for the walk-off and never borrows a substitute', () => {
    const sim = new Finish();
    const snap = sim.crossLine(true, true);
    expect(sim.finished).toBe(true);
    expect(snap.events.map(e => e.kind)).toEqual(['held-up', 'full-time']);
    expect(heldUpCarrier(snap, LIVE.downTicks - 1)).toBeDefined();
    expect(heldUpCarrier(snap, LIVE.downTicks)).toBeUndefined();
    snap.players.find(p => p.slot === 1 && p.side === 'away')!.who = 'replacement';
    expect(heldUpCarrier(snap)).toBeUndefined();
    expect(advanceContactAnimation(null, snap)).toBeNull();
  });

  it('lets the defender run a grubber out of the in-goal', () => {
    const sim = new Finish();
    expect(sim.race().kind).toBe('play');
    expect(sim.snapshot().ball.holder).toMatchObject({ side: 'away', slot: FULLBACK });
    for (let i = 0; i < 60 && sim.snapshot().ball.x >= FIELD_LENGTH; i++) sim.step();
    expect(sim.snapshot().ball.x).toBeLessThan(FIELD_LENGTH);
    expect(sim.finishTackle().kind).toBe('ruck');
  });

  it('awards a drop-out only once the chase tackles the race winner in-goal', () => {
    const sim = new Finish();
    expect(sim.race().kind).toBe('play');
    expect(sim.tickEvents.some(e => e.kind === 'dead-ball')).toBe(false);
    expect(sim.finishTackle()).toMatchObject({ kind: 'restart', from: 'goal-line', kicking: 'away' });
    const forced = sim.tickEvents[sim.tickEvents.length - 1]!;
    expect(forced).toMatchObject({ kind: 'dead-ball', detail: 'held' });
    expect(lineKey(forced, false)).toBe('dead-ball:held');
    expect(popupFor(forced)).toMatchObject({ word: 'DROP-OUT!', sub: 'FORCED IN-GOAL' });
    expect(lineKey({ tick: 1, kind: 'dead-ball', detail: 'drop-out', text: '' }, false)).toBe('dead-ball:drop-out');
    expect(countEvents([{ kind: 'kick', detail: 'grubber', side: 'home', tick: 1, text: '' }, ...sim.tickEvents]))
      .toMatchObject({ grubberDropouts: 1, grubberTurnovers: 0 });
    for (let i = 0; i < LIVE.restartMaxTicks + LIVE.kickContactTicks + 5; i++) {
      sim.step();
      if (sim.tickEvents.some(e => e.kind === 'drop-out' && e.side === 'away')) return;
    }
    throw new Error('The defending side never took its drop-out');
  });
});
