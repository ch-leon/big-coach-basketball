// tests/match/league/rivalSpecials.test.ts — rivals call their specials by rule, and each
// shows its card (Specials 5/6, #1584; docs/specs/specials.md, Tiers and rule 7, D3).
// A strong rival's Gold star is on its sheet, so the sim's own rule sees his special.
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveSim } from '../../../src/match/league/live';
import type { CallInput } from '../../../src/match/league/calls';
import { sideSheet } from '../../../src/match/balance/measure';
import { teamSheetFromRival } from '../../../src/match/league/sheets';
import { SPECIALS, sheetSpecials } from '../../../src/match/league/specials';
import { applyTuning } from '../../../src/match/league/tuning';
import { cardFactsFor, specialCardView, specialFired } from '../../../src/match/view/specialCard';
import type { SimEvent } from '../../../src/match/core/snapshot';
import type { RivalClub } from '../../../src/core/state';
import type { TeamSheet } from '../../../src/sim/events';

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

/** The coach's side as a watched match has it: his specials held for him (the tray). */
const held: CallInput = { tick: 1, side: 'home', call: 'specials-held' };

/** Every event the match fired that the special card shows. */
function fired(home: TeamSheet, away: TeamSheet, seed: number): SimEvent[] {
  const sim = new LiveSim(home, away, seed, { calls: [{ ...held }] });
  const out: SimEvent[] = [];
  while (!sim.finished && sim.tick < 100_000) {
    sim.step();
    for (const e of sim.tickEvents) if (specialFired(e)) out.push(e);
  }
  return out;
}

const keyed = (sheet: TeamSheet) => [...(sheet.roster ?? []), ...(sheet.bench ?? [])].map((e) => ({ key: e.id ?? e.name, traits: e.traits }));

/** The strong rivals (strength 70 or more) whose sheet has a special, with their sheets. */
function strongRivalsWithSpecials(): { club: RivalClub; sheet: TeamSheet }[] {
  const ids = ['rival-reapers', 'rival-wolves', 'rival-a', 'rival-b', 'rival-c', 'rival-d', 'rival-e', 'rival-f'];
  return ids.map((id) => ({ id, name: id, colors: ['#aa2233', '#ffffff'] as [string, string], strength: 76 }))
    .map((club) => ({ club, sheet: teamSheetFromRival(club) }))
    .filter(({ sheet }) => sheetSpecials(keyed(sheet)).length > 0);
}

describe('a rival calls its special by rule, and its card shows', () => {
  it('specials.ai.on is on by default, so the rule plays rivals’ specials', () => {
    expect(SPECIALS.ai.on).toBe(1);
  });

  it('a strong rival with a special fires it by rule against a coach who holds his, and the card names his tier', () => {
    const rivals = strongRivalsWithSpecials();
    expect(rivals.length, 'some strong rivals have a level II or III trait that opens a special').toBeGreaterThan(0);
    let shown = 0;
    for (const { sheet } of rivals) {
      const home = sideSheet('Coach', { rating: 76 });
      for (const seed of [1, 2, 3]) {
        for (const e of fired(home, sheet, seed).filter((x) => x.side === 'away')) {
          const sp = specialFired(e)!;
          // The rule calls it: never the coach's call on the rival's side.
          expect(sp.byCoach).toBe(false);
          const facts = cardFactsFor(sheet, { ...sp, name: e.player ?? '', ...(e.playerId ? { who: e.playerId } : {}), tick: e.tick }, false);
          const view = specialCardView(facts, 0.5);
          expect(view.edge).toBe('right');
          expect(view.kicker).toMatch(/calls it himself$/);
          expect(['rare', 'gold']).toContain(view.tier);
          expect(view.move).toMatch(/ · (Rare|Gold)$/);
          shown++;
        }
      }
    }
    expect(shown, 'rival specials fired and each built its card').toBeGreaterThan(0);
  }, 30_000);

  it('with specials.ai.on 0 the rival calls none (the plan’s "rival specials off" row)', () => {
    const rivals = strongRivalsWithSpecials();
    restore = applyTuning({ 'specials.ai.on': 0 });
    for (const { sheet } of rivals.slice(0, 2)) {
      const home = sideSheet('Coach', { rating: 76 });
      // The rival's are only ever called late by a held side's own man; a rival is never held.
      expect(fired(home, sheet, 1).filter((x) => x.side === 'away')).toEqual([]);
    }
  });
});
