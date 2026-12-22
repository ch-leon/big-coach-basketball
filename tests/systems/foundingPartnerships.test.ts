import { describe, expect, it } from 'vitest';
import type { GameState, OfferedCard } from '../../src/core/state';
import { importSave } from '../../src/core/save';
import { traitLevel } from '../../src/data/traits';
import { openingCardAction, openingCardView } from '../../src/systems/cardWeek';
import { foundingPartnerships } from '../../src/systems/foundingPartnerships';
import { resolveLineup } from '../../src/systems/lineup';
import { confirmFoundingCards, foundingCards, HALF, WING } from '../helpers/foundingCards';

function recruit(state: GameState, at: number) {
  const card = state.roguelite!.opening.pack[at]!;
  if (card.kind !== 'player') throw new Error('Missing recruit');
  return card;
}

function replay(state: GameState) {
  const before = JSON.stringify(state);
  const routes = foundingPartnerships(state, 8);
  expect(routes.length).toBeGreaterThan(0);
  for (const route of routes) {
    let copy = confirmFoundingCards(state);
    for (const step of route.steps) {
      const played = openingCardAction(copy, step.cardId, 'play', step.trait ? step.playerId : undefined);
      if (typeof played === 'string') throw Error(played);
      if (step.released) expect(copy.squad.find(p => p.name === step.released)).toBeTruthy();
      copy = played.state;
      const player = copy.squad.find(p => p.id === step.playerId)!;
      expect(route.detail).toContain(player.name);
      if (step.trait) expect(traitLevel(player.traits, step.trait)).toBeGreaterThan(0);
      else expect(played.joined?.id).toBe(player.id);
    }
    for (const step of route.steps) expect(copy.squad.some(p => p.id === step.playerId)).toBe(true);
    if (route.ready) {
      const starters = resolveLineup(copy.lineup, copy.squad).starters;
      const positions = route.line.startsWith('Cut-out') ? [5, route.line.includes('right') ? 2 : 1] : [7, 0];
      for (const slot of positions) expect(route.detail).toContain(starters[slot]!.name);
    }
  }
  expect(JSON.stringify(state)).toBe(before);
  return routes;
}

describe('Roguelite founding pairs', () => {
  it('never looks at a hidden face and only compares the selected or picked library cards', async () => {
    const state = await foundingCards();
    const opening = state.roguelite!.opening;
    const hidden = opening.pack[1]!;
    Object.defineProperty(opening.pack, 1, { get: () => { throw Error('peek'); }, configurable: true });
    expect(foundingPartnerships(state, 1)).toEqual([]);
    Object.defineProperty(opening.pack, 1, { value: hidden, writable: true });
    opening.library.push(opening.pack.splice(1, 1)[0]!);
    expect(foundingPartnerships(state, 7)).toEqual([]);
    expect(foundingPartnerships(state, 7, WING)).toHaveLength(1);
    expect(foundingPartnerships(state, 7, 'capBoost')).toEqual([]);
    opening.picks = ['capBoost', 'cashInjection', 'training:speed'];
    expect(foundingPartnerships(state, 7, WING)).toEqual([]);
    opening.picks = [WING];
    expect(replay(state)).toHaveLength(1);
  });

  it('replays the signings with real fees, full hand, call prerequisites and reload', async () => {
    const state = await foundingCards();
    const loaded = importSave(JSON.stringify(state));
    if (!loaded.ok) throw Error(loaded.message);
    expect(replay(loaded.state)[0]).toMatchObject({ ready: false, line: expect.stringMatching(/Width coach.*Cut-out/) });
    const cards: OfferedCard[] = state.roguelite!.opening.pack.slice(2, 7);
    state.cardWeek!.hand = cards.map(offered => ({ cardId: offered.cardId, level: 1, gotSeason: 1, gotWeek: 1, offered }));
    state.playbook.owned = ['cut-out-winger'];
    expect(replay(state)[0]?.line).toContain('equip Cut-out');
    state.lineup.plays = ['cut-out-winger'];
    state.settings.coachCalls = true;
    expect(replay(state)[0]).toMatchObject({ ready: true, detail: expect.stringContaining('$24,000') });
    state.settings.coachCalls = false;
    expect(replay(state)[0]).toMatchObject({ ready: false, line: expect.stringContaining('turn on coach calls') });
    state.money = 23_999;
    expect(foundingPartnerships(state, 8)).toEqual([]);
    state.money = 24_000;
    expect(replay(state)).toHaveLength(1);
    const confirmed = confirmFoundingCards(state);
    confirmed.roguelite!.opening.remaining = [WING];
    expect(foundingPartnerships(confirmed, 8)).toEqual([]);
  });

  it('names each legal Finisher target and leaves the existing roster hint after Finisher goes first', async () => {
    const state = await foundingCards(['finisher', HALF]);
    state.squad = state.squad.map(p => ({ ...p, traits: [] }));
    const routes = replay(state);
    expect(routes.length).toBeGreaterThan(1);
    const step = routes[0]!.steps[0];
    expect(step.trait).toBe('finisher');
    const first = openingCardAction(confirmFoundingCards(state), step.cardId, 'play', step.playerId);
    if (typeof first === 'string') throw Error(first);
    const recipient = first.state.squad.find(p => p.id === step.playerId)!;
    expect(routes[0]!.detail).toContain(`Give ${recipient.name} Finisher`);
    expect(openingCardView(first.state, recruit(state, 1), 1).pairingLines?.join(' ')).toContain(recipient.name);
    state.squad.find(p => p.id === recipient.id)!.injuredWeeks = 3;
    expect(foundingPartnerships(state, 8).some(r => r.detail.includes(recipient.name))).toBe(false);
  });

  it('uses the actual starters and distinguishes a selection change from a ready play', async () => {
    const state = await foundingCards();
    state.playbook.owned = state.lineup.plays = ['cut-out-winger'];
    state.settings.coachCalls = true;
    const bench = state.squad.find(p => p.id === state.lineup.bench[0])!;
    bench.stats = { strength: 95, footyIQ: 95, handling: 95, stamina: 95, speed: 95, kicking: 95 };
    [state.lineup.starters[5], state.lineup.bench[0]] = [bench.id, state.lineup.starters[5]!];
    expect(replay(state)[0]).toMatchObject({ ready: false, line: expect.stringMatching(/start .* at halfback/) });
  });

  it('requires the office and both actual traits for an offload', async () => {
    const state = await foundingCards(['propSigning', 'fullbackSigning']);
    recruit(state, 0).player.traits = [{ id: 'offloadKing', level: 1 }];
    recruit(state, 1).player.traits = [{ id: 'jets', level: 1 }];
    for (const i of [0, 1]) recruit(state, i).player.stats = {
      strength: 85, footyIQ: 85, handling: 85, stamina: 85, speed: 85, kicking: 85,
    };
    state.settings.coachCalls = true;
    state.unlocks = { facilities: [] };
    expect(replay(state)[0]?.line).toMatch(/Offload.*blueprint.*Coach’s Office level 1/);
    state.facilities.push({ ...state.facilities[0]!, defId: 'coachsOffice', level: 1 });
    expect(replay(state)[0]?.ready).toBe(true);
    recruit(state, 1).player.traits = [];
    expect(foundingPartnerships(state, 8)).toEqual([]);
  });

  it('tries the reverse order when the cheap recruit must get the only available reserve release', async () => {
    const state = await foundingCards();
    state.money = 1_000_000;
    const half = state.lineup.starters[5]!;
    const reserve = state.lineup.bench[0]!;
    const locked = state.squad.find(p => p.id !== half && p.id !== reserve)!;
    for (const player of state.squad) {
      if (player.id === half) {
        player.position = 'halfback';
        player.stats = { strength: 95, footyIQ: 95, handling: 95, stamina: 95, speed: 95, kicking: 95 };
      }
      if (player.id !== half && player.id !== reserve) player.emergencyDealEndSeason = 1;
      const salary = player.id === half ? 12_000 : player.id === reserve ? 23_000
        : player.id === locked.id ? 315_000 - (state.squad.length - 3) * 100 : 100;
      player.deal = { salary, startSeason: 1, endSeason: 1 };
    }
    recruit(state, 0).salary = 20_000;
    recruit(state, 1).salary = 15_000;
    const first = openingCardAction(confirmFoundingCards(state), HALF, 'play');
    if (typeof first === 'string') throw Error(first);
    const next = openingCardAction(first.state, WING, 'play');
    if (typeof next === 'string') throw Error(next);
    expect(next.state.squad.some(p => p.id === first.joined!.id)).toBe(false);
    const route = replay(state)[0]!;
    expect(route.steps.map(s => s.cardId)).toEqual([WING, HALF]);
    expect(route.steps.every(s => s.released)).toBe(true);
  });

  it('refuses mutually exclusive signings despite either being individually affordable', async () => {
    const state = await foundingCards();
    state.money = 1_000_000;
    for (const i of [0, 1]) recruit(state, i).salary = 160_000;
    const opening = state.roguelite!.opening;
    for (const card of opening.pack.slice(0, 2)) expect(openingCardView(state, card, 0).refusal).toBeNull();
    expect(foundingPartnerships(state, 8)).toEqual([]);
  });

  it('stays off for unversioned, pinned, other-mode and malformed saves', async () => {
    const state = await foundingCards();
    state.roguelite!.startingClub = 'academy';
    expect(foundingPartnerships(state, 8)).toHaveLength(1);
    state.roguelite!.mick = { decision: 'pending', participantId: 'x', preset: 'thin' };
    expect(foundingPartnerships(state, 8)).toEqual([]);
    delete state.roguelite!.mick;
    state.roguelite!.deckVersion = -1;
    expect(foundingPartnerships(state, 8)).toEqual([]);
    delete state.roguelite!.deckVersion;
    expect(foundingPartnerships(state, 8)).toEqual([]);
    delete state.roguelite;
    expect(foundingPartnerships(state, 8)).toEqual([]);
    delete state.cardWeek;
    expect(foundingPartnerships(state, 8)).toEqual([]);
  });
});
