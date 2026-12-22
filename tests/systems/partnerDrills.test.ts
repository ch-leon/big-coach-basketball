import { beforeAll, expect, it } from 'vitest';
import { importSave } from '../../src/core/save';
import type { GameState } from '../../src/core/state';
import { PARTNER_DRILLS } from '../../src/data/partnerDrills';
import { deckCards } from '../../src/data/rogueliteDeck';
import { cardHandView, cardOfferView, drawOffer, plantCard, playCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { partnerDrillPairs } from '../../src/systems/partnerDrills';
import { weeklyFatigueOf } from '../../src/systems/weeklyFatigue';
import { allowed, weeklyRoguelite } from '../helpers/weeklyRoguelite';

let local: GameState;
let mentoring: GameState;
beforeAll(async () => {
  local = await weeklyRoguelite(10);
  mentoring = await weeklyRoguelite(10, 575);
});

function squadFor(id: string): GameState {
  const state = structuredClone(id === 'mentorSession' ? mentoring : local);
  if (id === 'chaseInPairs') {
    // Natural backs in this intake lack stamina headroom. Put two fit players
    // with real stamina ceilings on the wings, without changing a single stat.
    const s = state.lineup.starters;
    [s[1], s[2], s[6], s[8]] = [s[6]!, s[8]!, s[1]!, s[2]!];
  }
  return state;
}

const expected = {
  drawAndPass: ['footyIQ', 'speed'], chaseInPairs: ['stamina', 'stamina'],
  hitTheBags: ['strength', 'stamina'], mentorSession: ['fatigue', 'footyIQ', 'stamina'],
  coverTraining: ['footyIQ', 'strength'], edgeCombination: ['speed', 'strength'],
};

it.each(Object.entries(expected))('draws, previews, saves and applies %s once with real ceilings', (id, stats) => {
  const state = squadFor(id);
  const exclude = deckCards(10, 'match').filter(d => d.id !== id).map(d => d.id);
  const { offer } = drawOffer(state, 'match', [], { size: 1, exclude });
  expect(offer?.cards).toEqual([{ kind: 'partnerDrill', cardId: id }]);
  for (const source of ['founding', 'library', 'decree'] as const)
    expect(deckCards(10, source).some(d => d.id === id)).toBe(false);

  const offered = allowed(plantCard(state, id));
  const face = cardOfferView(offered).cards[0]!;
  expect(face.refusal).toBeNull();
  expect(face.takeRefusal).toBeNull();
  const pair = face.drillPairs![0]!;
  expect(pair.players[0].playerId).not.toBe(pair.players[1].playerId);
  expect(pair.players.flatMap(p => p.changes.map(c => c.stat))).toEqual(stats);
  expect(playPickCard(offered, 0)).toEqual(expect.any(String));
  const held = allowed(takeCard(offered, 0));
  const loaded = importSave(JSON.stringify(held));
  if (!loaded.ok) throw new Error(loaded.message);
  const heldFace = cardHandView(loaded.state)[0]!;
  expect(heldFace.drillPairs![0]).toEqual(pair);
  const after = allowed(playCard(loaded.state, 0, pair.key)).state;
  expect(allowed(playPickCard(offered, 0, pair.key)).state.squad).toEqual(after.squad);
  const wanted = structuredClone(state.squad);
  for (const p of pair.players) for (const change of p.changes) {
    if (change.stat === 'fatigue') expect(weeklyFatigueOf(after, p.playerId)).toBe(5);
    else {
      const player = wanted.find(player => player.id === p.playerId)!;
      expect(change.ceiling).toBe(player.ceilings[change.stat]);
      expect(change.after).toBeLessThanOrEqual(change.ceiling);
      player.stats[change.stat]++;
    }
  }
  expect(after.squad).toEqual(wanted);
  expect(after.money).toBe(state.money);
  expect(after.cardWeek!.active).toEqual([]);
  expect(after.cardWeek!.hand).toEqual([]);
  expect(after.cardWeek!.history.filter(row => row.action === 'play')).toHaveLength(1);
  expect(playCard(after, 0, pair.key)).toEqual(expect.any(String));
  const saved = importSave(JSON.stringify(after));
  if (!saved.ok) throw new Error(saved.message);
  expect(saved.state.squad).toEqual(wanted);
  expect(saved.state.cardWeek).toEqual(after.cardWeek);
});

it('checks all promised gains and the full fatigue cost at the 21/30 age boundaries', () => {
  const state = squadFor('mentorSession');
  const [older, younger] = partnerDrillPairs(state, 'mentorSession')[0]!.players;
  const mentor = state.squad.find(p => p.id === older.playerId)!;
  const junior = state.squad.find(p => p.id === younger.playerId)!;
  state.squad = [mentor, junior];
  mentor.age = 30;
  junior.age = 21;
  state.cardWeek!.weeklyFatigue[mentor.id] = 95;
  const held = allowed(takeCard(allowed(plantCard(state, 'mentorSession')), 0));
  const key = cardHandView(held)[0]!.drillPairs![0]!.key;
  expect(weeklyFatigueOf(allowed(playCard(held, 0, key)).state, mentor.id)).toBe(100);
  for (const changed of [
    { ...mentor, age: 29 }, { ...junior, age: 22 }, { ...junior, injuredWeeks: 1 },
    { ...junior, stats: { ...junior.stats, footyIQ: junior.ceilings.footyIQ! } },
    { ...junior, ceilings: { ...junior.ceilings, stamina: 110 }, stats: { ...junior.stats, stamina: 100 } },
    { ...junior, stats: { ...junior.stats, stamina: junior.ceilings.stamina! - 0.5 } },
  ]) {
    const refused = { ...held, squad: held.squad.map(p => p.id === changed.id ? changed : p) };
    expect(partnerDrillPairs(refused, 'mentorSession')).toEqual([]);
    expect(playCard(refused, 0, key)).toEqual(expect.any(String));
  }
  for (const fatigue of [96, 100]) {
    held.cardWeek!.weeklyFatigue[mentor.id] = fatigue;
    expect(plantCard(held, 'mentorSession')).toEqual(expect.any(String));
    expect(playCard(held, 0, key)).toEqual(expect.any(String));
    expect(held.squad).toEqual([mentor, junior]);
    expect(held.cardWeek!.hand).toHaveLength(1);
  }
});

it('rejects singletons, absent players, stale roles and retries against a second copy', () => {
  const state = squadFor('chaseInPairs');
  const [a, b] = partnerDrillPairs(state, 'chaseInPairs')[0]!.players;
  const once = allowed(takeCard(allowed(plantCard(state, 'chaseInPairs')), 0));
  const twice = allowed(takeCard(allowed(plantCard(once, 'chaseInPairs')), 0));
  const key = cardHandView(twice)[0]!.drillPairs![0]!.key;
  const after = allowed(playCard(twice, 0, key)).state;
  expect(after.cardWeek!.hand).toHaveLength(1);
  expect(playCard(after, 0, key)).toEqual(expect.any(String));
  const away = structuredClone(twice);
  away.clubLoop.missions.out = { missionId: 'longLunch', season: away.season, playerId: b.playerId, playerName: b.name,
    leftAt: 0, weeksToGo: 1, ask: null, smartsPaid: 0 };
  for (const refused of [away, { ...twice, lineup: local.lineup },
    { ...twice, squad: twice.squad.filter(p => p.id !== a.playerId) }]) {
    expect(partnerDrillPairs(refused, 'chaseInPairs')).toEqual([]);
    expect(playCard(refused, 0, key)).toEqual(expect.any(String));
    expect(refused.cardWeek!.hand).toHaveLength(2);
    expect(refused.squad.every(p => p.stats.stamina === local.squad.find(q => q.id === p.id)!.stats.stamina)).toBe(true);
  }
  const held = allowed(takeCard(allowed(plantCard(local, 'coverTraining')), 0));
  const selected = cardHandView(held)[0]!.drillPairs![0]!;
  expect(playCard({ ...held, lineup: { ...held.lineup, bench: [] } }, 0, selected.key)).toEqual(expect.any(String));
});

it('withholds all six faces and effects from unversioned saves and ordinary Card Week', () => {
  expect(PARTNER_DRILLS.map(d => d.id)).toEqual(Object.keys(expected));
  for (const { id } of PARTNER_DRILLS) {
    const held = allowed(takeCard(allowed(plantCard(squadFor(id), id)), 0));
    const key = cardHandView(held)[0]!.drillPairs![0]!.key;
    const { roguelite, ...ordinary } = held;
    const { deckVersion: _pin, ...old } = roguelite!;
    for (const excluded of [ordinary, { ...ordinary, roguelite: old }]) {
      expect(partnerDrillPairs(excluded, id)).toEqual([]);
      expect(plantCard(excluded, id)).toEqual(expect.any(String));
      expect(cardHandView(excluded)).toEqual([]);
      expect(playCard(excluded, 0, key)).toEqual(expect.any(String));
      expect(importSave(JSON.stringify(excluded)).ok).toBe(false);
    }
  }
});
