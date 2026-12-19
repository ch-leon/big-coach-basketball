// tests/match/view/tackleHold.test.ts — the tackle count chip stays on screen (Leon
// on iPhone: it flashed on and off). LivePlayback holds the count through passes and
// kicks in flight, loose balls, rucks and dead time (holdTackle), and the overlay's
// chip writes the page only when its words change (TackleChip). Every expected
// label is built from SET_TACKLES: Nines and full sets read it from the league.
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { bus } from '../../../src/core/events';
import { DEFAULT_HOME, DEFAULT_AWAY, labSheet } from '../../../src/match/lab/sheets';
import type { ReplayCall } from '../../../src/match/view/highlights';
import { SET_TACKLES } from '../../../src/config';
import { Runner, TICK_MS } from '../../../src/match/core/engine';
import { LiveSim, LIVE } from '../../../src/match/league/live';
import { REPLAY_TICKS } from '../../../src/match/view/replay';
import { sideSheet } from '../../../src/match/balance/measure';
import { holdTackle, LivePlayback, type LivePlaybackScene, type ShownTackle } from '../../../src/match/view/livePlayback';
import { TackleChip, tackleLabel, type MatchOverlayHandle, type TackleChipEl } from '../../../src/ui/screens/matchOverlay';
import type Phaser from 'phaser';

const FIRST = `TACKLE 1/${SET_TACKLES}`;
const LAST = `LAST TACKLE · ${SET_TACKLES}/${SET_TACKLES}`;
/** Every label the chip may show: TACKLE 1 to SET_TACKLES - 1, then the last. */
const LABELS = new Set([...Array.from({ length: SET_TACKLES - 1 }, (_, i) => `TACKLE ${i + 1}/${SET_TACKLES}`), LAST]);

/** A chip element that counts every write to it. */
function spyEl() {
  const writes = { text: 0, hidden: 0, cls: 0 };
  let text = '', hidden = false, last = false;
  const el = {
    get textContent() { return text; },
    set textContent(v: string) { writes.text++; text = v; },
    get hidden() { return hidden; },
    set hidden(v: boolean) { writes.hidden++; hidden = v; },
    classList: { toggle(_c: string, on?: boolean) { writes.cls++; last = !!on; return last; } },
    get last() { return last; },
  };
  return { el: el as unknown as TackleChipEl & { last: boolean }, writes };
}

describe('tackleLabel and holdTackle', () => {
  it('shows the fresh set when an advantage is called back to a scrum', () => {
    const duringAdvantage: ShownTackle = { side: 'home', count: 2 };
    expect(holdTackle(duringAdvantage, 'scrum', 'home', 0, true)).toEqual({ side: 'home', count: 0 });
  });

  it('labels from SET_TACKLES', () => {
    expect(tackleLabel(0)).toBe(FIRST);
    expect(tackleLabel(SET_TACKLES - 1)).toBe(LAST);
    for (let n = 0; n < SET_TACKLES; n++) expect(LABELS.has(tackleLabel(n))).toBe(true);
  });

  it('follows the set in play, holds through dead time, and hands over without a gap', () => {
    let h: ShownTackle | null = null;
    h = holdTackle(h, 'restart', 'home', 0, false);
    expect(h).toEqual({ side: 'home', count: 0 });
    h = holdTackle(h, 'play', 'home', 2, true);
    expect(h).toEqual({ side: 'home', count: 2 });
    // Unchanged: the same object back, the ball in hand or passed.
    expect(holdTackle(h, 'ruck', 'home', 2, true)).toBe(h);
    expect(holdTackle(h, 'play', 'home', 2, false)).toBe(h);
    // A try and its conversion hold the count; the kick-off to the other side is their first.
    expect(holdTackle(h, 'try', 'home', 0, true)).toBe(h);
    expect(holdTackle(h, 'conversion', 'home', 0, false)).toBe(h);
    expect(holdTackle(h, 'restart', 'away', 0, false)).toEqual({ side: 'away', count: 0 });
    // The tackle that makes it SET_TACKLES is the other side's first, through the ruck.
    h = holdTackle(h, 'ruck', 'home', SET_TACKLES, true);
    expect(h).toEqual({ side: 'away', count: 0 });
    expect(holdTackle(h, 'ruck', 'away', 0, true)).toBe(h);
  });

  it('holds the last tackle through the kick in the air, then the receivers\' first once it is taken', () => {
    let h: ShownTackle = holdTackle(null, 'play', 'home', SET_TACKLES - 1, true);
    // The sim hands the kick to the receivers as it leaves the boot.
    expect(holdTackle(h, 'play', 'away', 0, false)).toBe(h);
    h = holdTackle(h, 'play', 'away', 0, true);
    expect(h).toEqual({ side: 'away', count: 0 });
    // Kicked dead or into touch: the restart or scrum to the other side is their first.
    expect(holdTackle({ side: 'home', count: SET_TACKLES - 1 }, 'set-piece', 'away', 0, false)).toEqual({ side: 'away', count: 0 });
  });
});

describe('TackleChip', () => {
  it('names the scrum feed until the winner takes possession', () => {
    const { el } = spyEl();
    const chip = new TackleChip(el);
    chip.show(0, { label: 'Your feed', mine: true, scrum: true });
    expect(el.textContent).toBe('Your feed · SCRUM');
    chip.show(0, { label: 'Their feed', mine: false, scrum: true });
    expect(el.textContent).toBe('Their feed · SCRUM');
    chip.show(0, { label: 'Your ball', mine: true });
    expect(el.textContent).toBe('Your ball · ' + FIRST);
  });

  it('writes only on a change: the same count twice touches nothing', () => {
    const { el, writes } = spyEl();
    const chip = new TackleChip(el);
    expect(el.hidden).toBe(true);
    chip.show(0);
    expect(el.textContent).toBe(FIRST);
    expect(el.hidden).toBe(false);
    const after = { ...writes };
    chip.show(0);
    chip.show(0);
    expect(writes).toEqual(after);
    chip.show(SET_TACKLES - 1);
    expect(el.textContent).toBe(LAST);
    expect(el.last).toBe(true);
    expect(writes.text).toBe(after.text + 1);
    chip.show(0);
    expect(el.last).toBe(false);
  });

  it('hides for a replay and comes back; full time hides it for good', () => {
    const { el } = spyEl();
    const chip = new TackleChip(el);
    chip.show(2);
    chip.show(null);
    expect(el.hidden).toBe(true);
    chip.show(2);
    expect(el.hidden).toBe(false);
    expect(el.textContent).toBe(tackleLabel(2));
    chip.fullTime();
    expect(el.hidden).toBe(true);
    chip.show(3);
    expect(el.hidden).toBe(true);
  });
});

/** Anything a Phaser layer asks of the scene: a callable that returns itself. */
const noop: unknown = new Proxy(function () {}, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });

function fakeScene(): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({ sprite: { x: 0, y: 0, flipX: false }, place() {}, play() {} });
  const base = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }),
    focus: { carrier() {} },
    sideColors: { home: 0xffffff, away: 0 },
  };
  return new Proxy(base, { get: (t, p) => (p in t ? (t as Record<string | symbol, unknown>)[p] : noop) }) as unknown as LivePlaybackScene & Phaser.Scene;
}

it.each([['off', undefined], ['on', 'home']] as const)('LivePlayback keeps the chip up and steady through a whole match (Labs %s)', (_labs, controlsSide) => {
  const { el } = spyEl();
  const chip = new TackleChip(el);
  const overlay = { setTackle: (c: number | null) => chip.show(c), setClock() {}, comment() {}, offerReplay() {} } as unknown as MatchOverlayHandle;
  const pb = new LivePlayback(fakeScene(), {
    home: sideSheet('H', { rating: 60 }), away: sideSheet('A', { rating: 60 }),
    seed: 11, weather: 'clear', calls: [], speed: 8, keyMoments: () => false, fixture: undefined, overlay, closeUpDone: () => {}, ...(controlsSide ? { controlsSide } : {}),
  });
  const shown = () => (pb as unknown as { shownTackle: ShownTackle }).shownTackle;
  const seen = { ruck: false, pass: false, lastKick: false, handover: false, restart: false };
  let prevPhase = pb.controlPhase;
  pb.update(16);
  let prev = shown();
  while (!pb.finished) {
    pb.update(50);
    if (pb.finished) break;
    const phase = pb.controlPhase;
    const holder = pb.controlPicture.ball.holder;
    const now = shown();
    expect(el.hidden).toBe(false);
    expect(el.textContent).not.toBe('');
    expect(LABELS.has(el.textContent!)).toBe(true);
    expect(el.textContent).toBe(tackleLabel(now.count));
    if (phase === 'ruck') seen.ruck = true;
    if (phase === 'restart' && prevPhase !== 'restart') seen.restart = true;
    if (phase === 'play' && !holder) {
      // A kick in the air: the sim has handed it to the receivers; the chip keeps the kicking side's count.
      if (pb.controlAttacking !== now.side) {
        if (now.count === SET_TACKLES - 1) { seen.lastKick = true; expect(el.textContent).toBe(LAST); }
      } else seen.pass = true;
    }
    // With the ball in hand in a set, it is the sim's own count for the side with it.
    if (holder && ['play', 'tackle', 'ruck'].includes(phase) && pb.controlTackle < SET_TACKLES) {
      expect(now).toEqual({ side: pb.controlAttacking, count: pb.controlTackle });
    }
    // The ball changed hands (a handover, an intercept, a kick taken, a restart): their first, straight away.
    if (now.side !== prev.side) {
      seen.handover = true;
      expect(el.textContent).toBe(FIRST);
    }
    prev = now;
    prevPhase = phase;
  }
  expect(seen).toEqual({ ruck: true, pass: true, lastKick: true, handover: true, restart: true });
  pb.update(16);
  expect(el.hidden).toBe(true);
  pb.destroy();
}, 60000);

it('a seed-pinned match: the chip is up on ≥99% of ticks, right with the ball in hand, and changes only with the set', () => {
  const r = new Runner((s) => new LiveSim(sideSheet('H', { rating: 60 }), sideSheet('A', { rating: 60 }), s, { weather: 'clear' }), 1);
  const { el } = spyEl();
  const chip = new TackleChip(el);
  let held: ShownTackle | null = null;
  let ticks = 0, up = 0, wrong = 0, changes = 0, tackles = 0, handovers = 0;
  // The rule it replaces, for the record: up only with the ball in hand, in a set, short of the last.
  let oldUp = 0, oldToggles = 0, oldWas = false;
  let label = '';
  while (!r.finished) {
    r.step();
    const sim = r.current as LiveSim;
    for (const e of sim.tickEvents) {
      if (e.kind === 'tackle' || e.kind === 'big-hit') tackles++;
      if (e.kind === 'handover' || e.kind === 'set-start') handovers++;
    }
    const inHand = !!r.cur.ball.holder;
    held = holdTackle(held, sim.phaseKind, sim.inPossession, sim.tackleCount, inHand);
    chip.show(held.count);
    ticks++;
    if (!el.hidden && el.textContent) up++;
    // Held, never stale: with the ball in hand in a set it is the sim's count for the side with it.
    if (inHand && ['play', 'tackle', 'ruck'].includes(sim.phaseKind) && sim.tackleCount < SET_TACKLES
      && (held.side !== sim.inPossession || held.count !== sim.tackleCount)) wrong++;
    if (label && el.textContent !== label) changes++;
    label = el.textContent!;
    const old = inHand && sim.tackleCount < SET_TACKLES && ['play', 'tackle', 'ruck'].includes(sim.phaseKind);
    if (old) oldUp++;
    if (old !== oldWas) oldToggles++;
    oldWas = old;
  }
  console.log(`tackle chip, seed 1, ${ticks} ticks: before ${(100 * oldUp / ticks).toFixed(1)}% up, ${oldToggles} toggles; after ${(100 * up / ticks).toFixed(1)}% up, ${changes} label changes (${tackles} tackles, ${handovers} handovers/new sets)`);
  expect(up / ticks).toBeGreaterThanOrEqual(0.99);
  expect(wrong).toBe(0);
  expect(changes).toBeLessThanOrEqual(2 * (tackles + handovers));
}, 60000);

describe('a highlight in the watched match', () => {
  beforeEach(() => { replayBeforeRunningLines(); });
  function watch(seed: number, resumeAt: number, speed: 1 | 8 = 1) {
    const offerReplay = vi.fn<(_onTap: () => void, _call: ReplayCall) => void>();
    const lineHeld = vi.fn(), setReplaying = vi.fn(), caughtUp = vi.fn(), setTackle = vi.fn();
    const overlay = { offerReplay, lineHeld, setReplaying, caughtUp, setClock() {}, setTackle,
      noteReplayBlock() {}, setScore() {}, showLiveScore() {} } as unknown as MatchOverlayHandle;
    const pb = new LivePlayback(fakeScene(), {
      home: labSheet(DEFAULT_HOME), away: labSheet(DEFAULT_AWAY), seed, resumeAt, speed,
      weather: 'clear', calls: [], fixture: undefined, overlay, closeUpDone() {},
    });
    return { pb, offerReplay, lineHeld, setReplaying, caughtUp, setTackle };
  }

  it('offers the ankle tap after the fall and returns to exactly the same live tick, score and event log', () => {
    const roar = vi.fn();
    const off = bus.on('match:try-saved', roar);
    const { pb, offerReplay, setReplaying, caughtUp } = watch(1, 2726);
    try {
      expect(caughtUp).toHaveBeenCalledOnce();
      expect(offerReplay).not.toHaveBeenCalled();
      pb.update(50);
      expect(pb.controlPicture.events.some(e => e.detail === 'ankle-tap')).toBe(true);
      expect(roar).toHaveBeenCalledWith({ side: 'home', teamId: DEFAULT_HOME });
      expect(offerReplay).not.toHaveBeenCalled();
      for (let i = 0; i < 80 && !offerReplay.mock.calls.length; i++) pb.update(50);
      expect(offerReplay).toHaveBeenCalledOnce();
      const [tap, call] = offerReplay.mock.calls[0]!;
      expect(call.label).toBe('Replay ankle tap');
      expect(pb.controlPhase).toBe('ruck');
      const live = () => ({ tick: pb.tick, score: { ...pb.score }, events: [...pb.recordedEvents] });
      const before = live();
      tap();
      expect(pb.replayFraming()).not.toBeNull();
      pb.setCallsOpen(true);
      pb.update(10_000);
      expect(pb.replayFraming()).not.toBeNull();
      pb.setCallsOpen(false);
      for (let i = 0; i < 220 && pb.replayFraming(); i++) pb.update(50);
      expect(setReplaying.mock.calls).toEqual([[true], [false]]);
      expect(live()).toEqual(before);
      expect(roar).toHaveBeenCalledOnce();
      expect(offerReplay).toHaveBeenCalledOnce();
      pb.update(200);
      expect(pb.tick).toBeGreaterThan(before.tick);
      pb.skip();
      expect(offerReplay).toHaveBeenCalledOnce();
      expect(roar).toHaveBeenCalledOnce();
    } finally {
      off();
      pb.destroy();
    }
  }, 30000);

  it('finishes the held-up wrap in the replay without using any of the new side’s set', () => {
    const { pb, offerReplay, setReplaying } = watch(18, 4911);
    try {
      pb.update(TICK_MS);
      const [tap, call] = offerReplay.mock.calls[0]!;
      expect(call).toEqual({ label: 'Replay · Held up', line: 'On the last! Handover.' });
      const hold = pb.controlPicture;
      expect(hold.contact?.outcome).toBe('held-up');
      expect(hold.ball.holder?.side).not.toBe(hold.contact?.carrier.side);
      tap();
      for (let i = 0; i < REPLAY_TICKS + LIVE.downTicks - 1; i++) pb.update(TICK_MS);
      expect(pb.replayFraming()).not.toBeNull();
      pb.update(TICK_MS);
      expect(setReplaying.mock.calls).toEqual([[true], [false]]);
      expect(pb.controlPicture).toBe(hold);
      expect(offerReplay).toHaveBeenCalledOnce();
    } finally { pb.destroy(); }
  }, 30000);

  it('rebuilds the earlier save silently and recognises the same defender at the siren', () => {
    const { pb, offerReplay } = watch(1, 8725, 8);
    try {
      expect(offerReplay).not.toHaveBeenCalled();
      for (let i = 0; i < 50 && !pb.finished; i++) pb.update(50);
      expect(pb.finished).toBe(true);
      expect(offerReplay.mock.calls.map(([, call]) => call)).toEqual([{ label: 'Replay try-saver', line: 'Goalby saves another!' }]);
    } finally { pb.destroy(); }
  }, 30000);

  it('replaces a conversion with the new three-point chase and clears it at the other side’s feed', () => {
    const { pb, setTackle } = watch(6, 6227, 8);
    try {
      for (let i = 0; i < 250 && pb.tick <= 6850; i++) pb.update(50);
      expect(pb.score).toEqual({ home: 10, away: 13 });
      expect(setTackle).toHaveBeenCalledWith(expect.any(Number), 'home', false, '', 'Conversion');
      expect(setTackle).toHaveBeenCalledWith(0, 'home', false, 'Try for the lead', undefined);
      expect(setTackle).toHaveBeenCalledWith(0, 'away', true, '', undefined);
    } finally { pb.destroy(); }
  }, 30000);

  it('calls the defence once when the repeat sets end without a try, even at eight times speed', () => {
    const { pb, lineHeld } = watch(2, 6664, 8);
    try {
      for (let i = 0; i < 200 && pb.tick <= 6900; i++) pb.update(50);
      expect(lineHeld.mock.calls).toEqual([['away', 2]]);
    } finally { pb.destroy(); }
  }, 30000);
});
