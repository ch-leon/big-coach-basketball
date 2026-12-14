import { describe, expect, it } from 'vitest';
import type { SimEvent, Snapshot } from '../../../src/match/core/snapshot';
import { NINES } from '../../../src/match/league/rules';
import { finishCall, HighlightCalls } from '../../../src/match/view/highlights';

const picture = (margin = 0, half = 2, seconds = (NINES.halfMinutes - 1) * 60): Snapshot => ({
  tick: 42, label: '', events: [],
  players: [{ who: 'p1', side: 'home', slot: 0, x: 0, y: 0, speed: 0, headX: 1, pose: 'run' }],
  ball: { x: 0, y: 0, lift: 0, holder: null },
  clock: { half, seconds, minute: 0, finished: false, siren: false },
  score: { home: 10, away: 10 + margin },
  phase: { kind: 'play', since: 1 },
});
const event = (kind: string, detail?: string): SimEvent => ({
  tick: 42, kind, text: '', player: 'Cruz Goalby', slot: 0, side: 'home', ...(detail ? { detail } : {}),
});

describe('the last minute, in Nines points', () => {
  it.each([
    [-1, ''], [0, 'Field goal for the lead'], [1, 'Field goal to level'],
    [2, 'Try for the lead'], [3, 'Try for the lead'], [4, 'Try to level'],
    [5, 'Try + kick for the lead'], [6, 'Try + kick to level'], [7, 'Bonus try + kick to level'], [8, ''],
  ] as const)('calls a %i point deficit from either end', (margin, words) => {
    expect(finishCall(picture(margin), 'home')).toBe(words);
    expect(finishCall(picture(-margin), 'away')).toBe(words);
  });

  it('waits until the last minute, stays off the try celebration and follows the siren until the whistle', () => {
    expect(finishCall(picture(1, 1, 149), 'home')).toBe('');
    expect(finishCall(picture(1, 2, (NINES.halfMinutes - 1) * 60 - 0.05), 'home')).toBe('');
    const p = picture(1);
    p.clock!.siren = true;
    expect(finishCall(p, 'home')).toBe('Siren · play on');
    p.phase!.kind = 'try';
    expect(finishCall(p, 'home')).toBe('');
    p.phase!.kind = 'conversion';
    p.conversion = { toward: 1, spot: { x: 20, y: 15 } };
    expect(finishCall(p, 'home')).toBe('Kick to win');
    p.clock!.finished = true;
    expect(finishCall(p, 'home')).toBe('');
  });

  it('uses the actual shortfall for a conversion or a penalty without promising a win before time is up', () => {
    const p = picture(2);
    p.phase!.kind = 'conversion';
    expect(finishCall(p, 'home')).toBe('Kick to level');
    p.conversion = { toward: 1, spot: { x: 20, y: 15 } };
    expect(finishCall(p, 'home')).toBe('Kick to level');
    p.score!.away--;
    expect(finishCall(p, 'home')).toBe('Kick for the lead');
    p.score!.away += 2;
    expect(finishCall(p, 'home')).toBe('');
  });

  it('ends the golden-point prompt the moment someone scores', () => {
    const p = picture(0, 3, 4);
    expect(finishCall(p, 'away')).toBe('Next score wins');
    p.phase!.kind = 'conversion';
    expect(finishCall(p, 'away')).toBe('Kick to win');
    p.score!.away++;
    p.phase!.kind = 'goal';
    expect(finishCall(p, 'home')).toBe('');
  });
});

describe('the replay call', () => {
  it('only offers a kick when it has paid off and a tackle when it saved a try', () => {
    const calls = new HighlightCalls(42);
    const p = picture();
    for (const e of [event('kick', 'long'), event('tackle'), event('drop-goal'), event('field-goal', 'missed'), event('injury')]) {
      expect(calls.note(e, p)).toBeNull();
    }
    expect(calls.note(event('field-goal', 'good'), p)?.label).toBe('Replay field goal');
    expect(calls.note(event('40-20'), p)?.label).toBe('Replay 40/20');
    expect(calls.note(event('tackle', 'ankle-tap'), p)?.label).toBe('Replay ankle tap');
    expect(calls.note(event('tackle', 'try-saver'), p)?.label).toBe('Replay try-saver');
  });

  it('remembers a save and a scorer by player, not by the jersey he handed to a replacement', () => {
    const calls = new HighlightCalls(1);
    const p = picture();
    calls.note(event('tackle', 'ankle-tap'), p);
    expect(calls.note(event('held-up'), p)?.line).toBe('Goalby saves another!');
    expect(calls.note(event('try'), p)?.line).toBe('Goalby saved one. Now he’s scored one!');
    expect(calls.note(event('try'), p, 'A double!')?.line).toBe('A double!');
    expect(calls.note(event('held-up'), p)?.line).toBe('Goalby saves another!');
    p.players[0]!.who = 'p2';
    expect(calls.note(event('try'), p, 'Back in front!')?.line).toBe('Back in front!');
  });

  it('gives a last tackle hold, a double and a golden point winner their own words', () => {
    const calls = new HighlightCalls(2);
    const p = picture(0, 1, 10);
    p.events.push(event('handover'));
    expect(calls.note(event('held-up'), p)?.line).toBe('On the last! Handover.');
    p.players[0]!.who = 'p2';
    expect(calls.note(event('try'), p, 'Goalby bags a double.')?.line).toBe('Goalby bags a double.');
    expect(calls.note(event('field-goal', 'good'), picture(0, 3, 10))?.line).toBe('Golden point winner!');
  });

  it('calls the actual result of a late field goal, including a winner on the siren', () => {
    const calls = new HighlightCalls(7);
    const e = event('field-goal', 'good');
    const p = picture(0);
    expect(calls.note(e, p)?.line).toBe('10 all!');
    e.side = 'away';
    p.score!.away++;
    expect(calls.note(e, p)?.line).toBe('One point in front!');
    p.clock!.siren = true;
    expect(calls.note(e, p)?.line).toBe('Wins it at the siren!');
    expect(calls.note(event('held-up'), p)?.line).toBe('Right on the siren!');
  });

  it('uses a repeatable aside at most once per half and leaves a tight finish alone', () => {
    function watch() {
      const calls = new HighlightCalls(4);
      return [1, 1, 2, 2].map(half => calls.note(event('40-20'), picture(0, half, 20))!.line);
    }
    const lines = watch();
    expect(watch()).toEqual(lines);
    expect(lines[0]).toBeTruthy();
    expect(lines[2]).toBeTruthy();
    expect(lines[2]).not.toBe(lines[0]);
    expect([lines[1], lines[3]]).toEqual(['', '']);
    expect(new HighlightCalls(4).note(event('40-20'), picture())?.line).toBe('');
  });
});
