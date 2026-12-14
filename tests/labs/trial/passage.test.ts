import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../../../src/match/core/snapshot';
import type { ContactAnimation } from '../../../src/match/view/contactAnimation';
import { contactLayout } from '../../../src/match/view/contactLayout';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { canPaint, passage, sharedContact } from '../../../src/labs/art/trial/passage';

const carrier = { side: 'home', slot: 0, who: 'A' } as const;
const defender = { side: 'away', slot: 0, who: 'B' } as const;
const players = [
  { side: 'home', slot: 0, who: 'A', x: 50, y: 30, pose: 'down', headX: 1, speed: 0, absent: false },
  { side: 'away', slot: 0, who: 'B', x: 48, y: 30, pose: 'tackle', headX: -1, speed: 0, absent: false },
] satisfies Snapshot['players'];
const contact = { startedTick: 95, carrier, defenders: [defender] } satisfies NonNullable<Snapshot['contact']>;
const snap: Snapshot = {
  tick: 100, phase: { kind: 'tackle', since: 95 }, players, label: '', events: [], contact,
  ball: { x: 50, y: 30, lift: 0, holder: carrier },
};
function released(kind: 'play' | 'ruck'): Snapshot {
  const view = { ...snap, phase: { kind, since: 100 } };
  delete view.contact;
  return view;
}
const picture = (who: string, action: PlayerPicture['action'], possession: boolean): PlayerPicture => ({
  who, action, possession, facing: 'front', left: false, frame: 0,
});

function scene(s: Snapshot = snap) {
  const state: ContactAnimation = {
    contact: s.contact!, joined: [{ player: defender, tick: 95 }], kind: 'wrap', approach: 'front', variant: 'square',
    resolvedTick: null, phase: 'contact', phaseTick: 95, tick: s.tick, holder: s.ball.holder,
  };
  const layout = contactLayout(state, [
    { player: carrier, x: 400, y: 280 }, { player: defender, x: 390, y: 280 },
  ], false)!;
  return { state, layout };
}

describe('trial art passage gates', () => {
  it('requires the contact, joined players and layout to agree', () => {
    expect(passage(snap)).toBe(true);
    const { state, layout } = scene();
    expect(sharedContact(snap, state, layout)).toBe(true);

    expect(sharedContact(snap, { ...state, joined: [{ player: { ...defender, who: 'C' }, tick: 95 }] }, layout)).toBe(false);
    expect(sharedContact(snap, { ...state, contact: { ...contact, carrier: { ...carrier, who: 'C' } } }, layout)).toBe(false);
    expect(sharedContact(snap, state, { ...layout, pose: { ...layout.pose, owner: defender } })).toBe(false);
    expect(sharedContact(snap, state, { ...layout, feet: layout.feet.slice(0, 1) })).toBe(false);
    expect(sharedContact(snap, state, { ...layout, pose: { ...layout.pose, defenders: [] } })).toBe(false);
    expect(sharedContact(snap, state, { ...layout, pose: { ...layout.pose, defenders: [{ ...layout.pose.defenders[0]!, player: { ...defender, who: 'C' } }] } })).toBe(false);
    expect(sharedContact(snap, state, { ...layout, pose: { ...layout.pose, carrier: { ...layout.pose.carrier, player: { ...carrier, who: 'C' } } } })).toBe(false);
    expect(sharedContact(snap, { ...state, approach: 'side', variant: 'drag' }, layout)).toBe(true);
    expect(sharedContact(snap, { ...state, variant: 'ankle' }, layout)).toBe(true);
    expect(sharedContact(snap, { ...state, phase: 'ptb' }, layout)).toBe(false);
    expect(sharedContact({ ...snap, tick: snap.tick + 1 }, state, layout)).toBe(false);
  });

  it('rejects a missing or duplicate defender, a mismatched holder or a ball both held and in flight', () => {
    expect(passage({ ...snap, ball: { ...snap.ball, holder: defender } })).toBe(false);
    expect(passage({ ...snap, contact: { ...contact, defenders: [defender, { side: 'away', slot: 1, who: 'C' }] } })).toBe(false);
    expect(passage({ ...snap, contact: { ...contact, defenders: [defender, defender] } })).toBe(false);
    expect(passage({ ...snap, contact: { ...contact, technique: 'ankle' } })).toBe(true);
    expect(passage({ ...snap, contact: { ...contact, outcome: 'strip' } })).toBe(false);
    expect(passage({ ...snap, contact: { ...contact, outcome: 'strip' }, ball: { ...snap.ball, holder: defender } })).toBe(true);
    expect(passage({ ...snap, contact: { ...contact, outcome: 'offload' } })).toBe(false);
    expect(passage({ ...snap, ball: { ...snap.ball, flight: {
      via: 'roll', from: { x: 50, y: 30 }, to: { x: 50, y: 30 }, startedTick: 100, arrivesTick: 102, fromLift: 0,
    } } })).toBe(false);
    expect(passage({ ...snap, phase: { kind: 'future', since: 91 } })).toBe(false);
  });

  it('lets the winner pass while a resolved strip is still in the snapshot', () => {
    // In a scheduled Local fixture the strip resolved on 5878 and its winner
    // passed to a new receiver at 5890. No shared drawing owns the ball by then.
    const flight = {
      via: 'pass' as const, from: { x: 25, y: 43 }, to: { x: 23, y: 39 }, startedTick: 5890, arrivesTick: 5896, fromLift: 1,
    };
    const s: Snapshot = {
      ...snap, phase: { kind: 'play', since: 5878 }, tick: 5890,
      contact: { ...contact, startedTick: 5878, resolvedTick: 5878, outcome: 'strip' },
      ball: { ...snap.ball, holder: null, flight },
    };
    expect(passage(s)).toBe(true);
    const { state, layout } = scene(s);
    expect(sharedContact(s, state, layout)).toBe(false);
    expect(canPaint(s, players[1]!, picture('B', 'pass', false))).toBe(true);
  });

  it('admits ordinary play, a released ruck holder, and a rolling ruck ball', () => {
    expect(passage(released('play'))).toBe(true);
    const ruck = released('ruck');
    expect(passage(ruck)).toBe(true);
    expect(passage({ ...ruck, ball: { ...ruck.ball, holder: null, flight: {
      via: 'roll', from: { x: 50, y: 30 }, to: { x: 51, y: 30 }, startedTick: 100, arrivesTick: 104, fromLift: 0,
    } } })).toBe(true);
  });

  it('respects the holder throughout the shared picture and independent ruck actions', () => {
    const { layout } = scene();
    const carrierPic = picture('A', 'tackled', true);
    const defenderPic = picture('B', 'tackle', false);
    expect(canPaint(snap, players[0]!, carrierPic, layout)).toBe(true);
    expect(canPaint(snap, players[1]!, defenderPic, layout)).toBe(true);
    expect(canPaint(snap, players[1]!, picture('C', 'tackle', false), layout)).toBe(false);
    expect(canPaint(snap, players[1]!, picture('B', 'tackle', true), layout)).toBe(false);
    expect(canPaint(snap, players[1]!, picture('B', 'down', false), layout)).toBe(true);

    const ruck = released('ruck');
    expect(canPaint(ruck, players[0]!, picture('A', 'ready', false))).toBe(true);
    expect(canPaint(ruck, players[0]!, picture('A', 'ptb', true))).toBe(true);
    expect(canPaint(ruck, players[0]!, picture('A', 'ptb', false))).toBe(false);
    expect(canPaint(ruck, players[0]!, picture('A', 'ready', true))).toBe(false);
    expect(canPaint(ruck, players[0]!, picture('A', 'dummyHalf', false))).toBe(false);
    expect(canPaint({ ...ruck, ball: { ...ruck.ball, flight: {
      via: 'roll', from: { x: 50, y: 30 }, to: { x: 51, y: 30 }, startedTick: 100, arrivesTick: 104, fromLift: 0,
    } } }, players[0]!, picture('A', 'dummyHalf', false))).toBe(true);
    expect(canPaint(ruck, players[0]!, { ...picture('A', 'ready', false), lookUp: 1 })).toBe(false);
    expect(canPaint(ruck, players[0]!, { ...picture('A', 'ready', false), lift: 1 })).toBe(false);
    expect(canPaint(ruck, players[0]!, picture('A', 'tackle', false))).toBe(true);
  });
});
