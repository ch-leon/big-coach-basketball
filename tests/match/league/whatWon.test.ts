// tests/match/league/whatWon.test.ts — what the recorder tallies for the match report's
// "What won it" (#1585, docs/specs/specials.md, Full time): trait credits per player and
// the specials that fired, off the sim's own events. No dice, no new sim event: a read.
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../../src/match/core/snapshot';
import { WhatWonTally } from '../../../src/match/league/whatWon';
import { traitOfLabel } from '../../../src/data/traits';
import { MatchRecorder, runMatch } from '../../../src/match/league/match';
import { LiveSim } from '../../../src/match/league/live';
import { sideSheet } from '../../../src/match/balance/measure';
import { PROP, FIVE_EIGHTH, HOOKER } from '../../../src/match/league/roles';
import { SPECIALS_CATALOGUE, TRAIT_LINES } from '../../../src/data/specials';
import { POOL_IDS, TRAITS } from '../../../src/data/traits';
import type { CallInput } from '../../../src/match/league/calls';
import type { TeamSheet } from '../../../src/sim/events';

const ev = (kind: string, rest: Partial<SimEvent> = {}): SimEvent => ({ tick: 1, kind, text: '', side: 'home', slot: 3, player: 'Sione Taufa', ...rest });

describe('WhatWonTally', () => {
  it('counts a trait credit for the player the event names, by the label the sim gave', () => {
    const t = new WhatWonTally();
    t.note(ev('break-tackle', { trait: 'Wrecking Ball II' }));
    t.note(ev('break-tackle', { trait: 'Wrecking Ball II' }));
    t.note(ev('step', { trait: 'Dancing Feet I', player: 'Ben Rowe', side: 'away' }));
    expect(t.result()).toEqual({
      traits: [
        { side: 'home', player: 'Sione Taufa', trait: 'Wrecking Ball II', count: 2 },
        { side: 'away', player: 'Ben Rowe', trait: 'Dancing Feet I', count: 1 },
      ],
      specials: [],
    });
  });

  it('keeps same-side namesakes’ traits and special outcomes with their exact player IDs', () => {
    const t = new WhatWonTally();
    t.note(ev('signature-play', { playerId: 'a', detail: 'posts-charge:coach' }));
    t.note(ev('signature-play', { playerId: 'b', detail: 'posts-charge' }));
    t.note({ tick: 2, kind: 'signature-success', text: '', side: 'home', playerId: 'a', detail: 'posts-charge' });
    t.note(ev('break-tackle', { playerId: 'a', trait: 'Wrecking Ball II' }));
    t.note(ev('break-tackle', { playerId: 'b', trait: 'Wrecking Ball II' }));
    t.note(ev('break-tackle', { playerId: 'b', trait: 'Wrecking Ball II' }));
    expect(t.result()!.specials.map(({ playerId, cameOff }) => [playerId, cameOff])).toEqual([
      ['a', true], ['b', false],
    ]);
    expect(t.result()!.traits.map(({ playerId, count }) => [playerId, count])).toEqual([
      ['a', 1], ['b', 2],
    ]);
  });

  it('is absent when nothing fired', () => {
    const t = new WhatWonTally();
    t.note(ev('tackle'));
    t.note(ev('run'));
    expect(t.result()).toBeUndefined();
  });

  it('leaves out what is not the named player’s win: a tackle credits the carrier, a penalty or a gamble is a cost, a recalled call never happened', () => {
    const t = new WhatWonTally();
    t.note(ev('tackle', { trait: 'Wrecking Ball II' }));
    t.note(ev('penalty', { trait: 'Hothead I' }));
    t.note(ev('gamble', { trait: 'Gambler I' }));
    t.note(ev('break-tackle', { trait: 'Wrecking Ball II', recalled: true }));
    t.note(ev('offload', { trait: 'Razzle Dazzle II' })); // a double-edged trait spills as often as it sticks
    expect(t.result()).toBeUndefined();
  });

  it('records a special when it fires and whether it came off, and who called it', () => {
    const t = new WhatWonTally();
    t.note(ev('signature-play', { detail: 'posts-charge:coach' }));
    t.note(ev('signature-success', { detail: 'posts-charge' }));
    t.note(ev('signature-play', { detail: 'posts-charge', side: 'away', player: 'Ben Rowe' }));
    t.note(ev('signature-breakdown', { detail: 'posts-charge', side: 'away', player: 'Ben Rowe' }));
    expect(t.result()!.specials).toEqual([
      { side: 'home', player: 'Sione Taufa', special: 'posts-charge', byCoach: true, cameOff: true },
      { side: 'away', player: 'Ben Rowe', special: 'posts-charge', byCoach: false, cameOff: false },
    ]);
  });

  it('tallies Flat chat from its own pair, `special` and `special-success`, like specialFired reads them', () => {
    const t = new WhatWonTally();
    t.note(ev('special', { detail: 'flat-chat:coach', trait: 'Jets II' }));
    t.note(ev('special-success', { detail: 'flat-chat', trait: 'Jets II' }));
    t.note(ev('special', { detail: 'flat-chat', side: 'away', player: 'Ben Rowe' }));
    expect(t.result()).toEqual({
      traits: [],
      specials: [
        { side: 'home', player: 'Sione Taufa', special: 'flat-chat', byCoach: true, cameOff: true },
        { side: 'away', player: 'Ben Rowe', special: 'flat-chat', byCoach: false, cameOff: false },
      ],
    });
  });

  it('a Flat chat success does not settle a Posts charge of the same man, or the other way round', () => {
    const t = new WhatWonTally();
    t.note(ev('signature-play', { detail: 'posts-charge' }));
    t.note(ev('special', { detail: 'flat-chat' }));
    t.note(ev('special-success', { detail: 'flat-chat' }));
    expect(t.result()!.specials.map((s) => `${s.special}:${s.cameOff}`)).toEqual(['posts-charge:false', 'flat-chat:true']);
  });

  it('a success finds the same man’s latest firing, so two halves are two records', () => {
    const t = new WhatWonTally();
    t.note(ev('signature-play', { detail: 'posts-charge' }));
    t.note(ev('signature-play', { detail: 'posts-charge', tick: 900 }));
    t.note(ev('signature-success', { detail: 'posts-charge', tick: 910 }));
    expect(t.result()!.specials.map((s) => s.cameOff)).toEqual([false, true]);
  });

  it('tallies The big one and Line him up from the same pair, Line him up’s success on the tackler who took it (#1582)', () => {
    const t = new WhatWonTally();
    t.note(ev('special', { detail: 'big-one:coach', player: 'Ben Rowe', slot: 5 }));
    t.note(ev('special-success', { detail: 'big-one', player: 'Ben Rowe', slot: 5 }));
    t.note(ev('special', { detail: 'line-him-up', side: 'away', player: 'Mo Kali', slot: 6 }));
    t.note(ev('special', { detail: 'line-him-up:coach', player: 'Sione Taufa', slot: 6 }));
    t.note(ev('special-success', { detail: 'line-him-up', player: 'Sione Taufa', slot: 6 }));
    expect(t.result()!.specials).toEqual([
      { side: 'home', player: 'Ben Rowe', special: 'big-one', byCoach: true, cameOff: true },
      { side: 'away', player: 'Mo Kali', special: 'line-him-up', byCoach: false, cameOff: false },
      { side: 'home', player: 'Sione Taufa', special: 'line-him-up', byCoach: true, cameOff: true },
    ]);
  });

  it('a whole match with Big Boot and Hitman men puts both on the result, from the sim’s own events', () => {
    const sheet = (id: string): TeamSheet => {
      const s = sideSheet(id, { rating: 60 });
      for (const r of [...s.roster!, ...(s.bench ?? [])]) r.traits = [];
      s.roster![FIVE_EIGHTH]!.traits = [{ id: 'bigBoot', level: 3 }];
      s.roster![HOOKER]!.traits = [{ id: 'hitman', level: 3 }];
      return s;
    };
    const seen = new Set<string>();
    let cameOff = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = runMatch(sheet('H'), sheet('A'), { seed, includeWhatWon: true });
      for (const sp of r.whatWon?.specials ?? []) {
        seen.add(sp.special);
        if (sp.cameOff) cameOff++;
      }
    }
    expect([...seen].sort()).toEqual(['big-one', 'line-him-up']);
    expect(cameOff).toBeGreaterThan(0);
  }, 30_000);

  it('ignores a play that is not in the specials catalogue', () => {
    const t = new WhatWonTally();
    t.note(ev('signature-play', { detail: 'shift' }));
    expect(t.result()).toBeUndefined();
  });
});

describe('traitOfLabel', () => {
  it('reads the label the sim announces, with or without its level', () => {
    expect(traitOfLabel('Wrecking Ball II')).toEqual({ id: 'wreckingBall', level: 2 });
    expect(traitOfLabel("Don't Argue III")).toEqual({ id: 'dontArgue', level: 3 });
    expect(traitOfLabel('Big Boot')).toEqual({ id: 'bigBoot', level: 1 });
    expect(traitOfLabel('Nonsense')).toBeNull();
  });
});

describe('Mick’s lines', () => {
  it('has a cost-it pool of three or more for every special, and two lines for every trait a player can roll', () => {
    for (const s of SPECIALS_CATALOGUE) expect(s.lines.cost.length, s.id).toBeGreaterThanOrEqual(3);
    for (const id of POOL_IDS) expect(TRAIT_LINES[id]?.length, TRAITS[id].name).toBeGreaterThanOrEqual(2);
  });
});

function sheetWith(id: string, traits: Record<number, { id: 'wreckingBall' | 'dancingFeet' | 'dontArgue'; level: 1 | 2 | 3 }>): TeamSheet {
  const sheet = sideSheet(id, { rating: 60 });
  for (const [slot, t] of Object.entries(traits)) sheet.roster![Number(slot)]!.traits = [t];
  return sheet;
}

describe('the recorder', () => {
  const home = () => sheetWith('H', { [PROP]: { id: 'wreckingBall', level: 2 }, [FIVE_EIGHTH]: { id: 'dancingFeet', level: 2 } });
  const away = () => sheetWith('A', { [PROP]: { id: 'wreckingBall', level: 3 } });

  it('puts what fired on the result, and leaves the recorded events as they were', () => {
    let fired = 0, specials = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = runMatch(home(), away(), { seed: seed * 7919, includeWhatWon: true });
      for (const e of r.events) expect(Object.keys(e)).not.toContain('trait');
      if (r.whatWon) {
        fired++;
        for (const c of r.whatWon.traits) expect(c.count).toBeGreaterThan(0);
        specials += r.whatWon.specials.length;
      }
    }
    expect(fired).toBeGreaterThan(8);
    expect(specials).toBeGreaterThan(0);
  }, 30_000);

  it('leaves the result as it was unless the report asks: no whatWon, same bytes (the pinned fingerprints hash all of it)', () => {
    const plain = runMatch(home(), away(), { seed: 424242 });
    const asked = runMatch(home(), away(), { seed: 424242, includeWhatWon: true });
    expect('whatWon' in plain).toBe(false);
    const { whatWon: _w, ...rest } = asked;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(plain));
  });

  it('is the same match played headless as recorded tick by tick, and survives a structured clone', () => {
    const a = runMatch(home(), away(), { seed: 424242, includeWhatWon: true });
    const sim = new LiveSim(home(), away(), 424242);
    const rec = new MatchRecorder({ home: 'H', away: 'A' });
    while (!sim.finished) { sim.step(); if (sim.tickEvents.length) rec.add(sim.tickEvents, sim.snapshot(), sim.matchSeconds); rec.clock(sim.matchSeconds); }
    expect(rec.whatWon()).toEqual(a.whatWon);
    expect(structuredClone(a).whatWon).toEqual(a.whatWon);
  });
});

describe('a match resumed mid-way', () => {
  const home = () => sheetWith('H', { [PROP]: { id: 'wreckingBall', level: 2 } });
  const away = () => sheetWith('A', { [PROP]: { id: 'wreckingBall', level: 3 } });

  /** The match as the live screen plays it: a recorder on the sim, the coach holding his specials and calling one when he can. */
  function played(seed: number, calls: CallInput[], until = Infinity, call = true) {
    const sim = new LiveSim(home(), away(), seed, { calls });
    const rec = new MatchRecorder({ home: 'H', away: 'A' });
    if (call) calls.push({ tick: 1, side: 'home', call: 'specials-held' });
    let calledAt = -1;
    while (!sim.finished && sim.tick < until) {
      if (call && calledAt < 0 && sim.specialRefusalFor('home', 'posts-charge', PROP) === null) {
        calledAt = sim.tick + 1;
        calls.push({ tick: calledAt, side: 'home', call: 'special', special: 'posts-charge', slot: PROP });
      }
      sim.step();
      if (sim.tickEvents.length) rec.add(sim.tickEvents, sim.snapshot(), sim.matchSeconds);
      rec.clock(sim.matchSeconds);
    }
    return { sim, rec, calledAt };
  }

  it('gives the rows an uninterrupted match gives: the recorder re-runs the same events from the saved record', () => {
    let proved = 0;
    for (let seed = 1; seed <= 12 && proved < 3; seed++) {
      const calls: CallInput[] = [];
      const whole = played(seed, calls);
      if (whole.calledAt < 0) continue;
      const a = { whatWon: whole.rec.whatWon() };
      if (!a.whatWon?.specials.some((s) => s.byCoach)) continue;
      proved++;
      // A reload: the saved record is the seed and the calls made by tick N. The recorder starts again from the whistle.
      const savedAt = whole.calledAt + 40;
      const saved = JSON.parse(JSON.stringify(calls.filter((c) => c.tick <= savedAt))) as CallInput[];
      const resumed = played(seed, saved, savedAt, false);
      expect(resumed.sim.tick).toBeGreaterThanOrEqual(savedAt);
      while (!resumed.sim.finished) {
        resumed.sim.step();
        if (resumed.sim.tickEvents.length) resumed.rec.add(resumed.sim.tickEvents, resumed.sim.snapshot(), resumed.sim.matchSeconds);
        resumed.rec.clock(resumed.sim.matchSeconds);
      }
      expect(resumed.rec.whatWon(), `seed ${seed}`).toEqual(a.whatWon);
    }
    expect(proved).toBeGreaterThan(0);
  }, 30_000);
});
