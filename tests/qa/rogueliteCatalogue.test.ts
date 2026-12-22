import { existsSync, readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { RETIRE_HARD_AGE } from '../../src/config';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, importSave, loadSlot, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { acquireSlotWriterSession, releaseSlotWriterSession } from '../../src/core/storage/writerSession';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { CARD_WEEK } from '../../src/data/cards';
import { deckCards, deckVersion, LATEST_DECK_VERSION } from '../../src/data/rogueliteDeck';
import { PREPARATIONS } from '../../src/data/roguelitePreparations';
import { PLAYS, roleSlot } from '../../src/match/league/plays';
import { FULLBACK, KICKER, PROP } from '../../src/match/league/roles';
import { choiceTotals, inventory, observeChoices, selectedPair, targetFor } from '../../src/qa/rogueliteCatalogue';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { cardOfferView, openingCardAction, openingCardView, passCard, plantCard, playCard, playChosenCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { agePlayerPopulation } from '../../src/systems/aging';
import { autoPick, commitLineup, setKicker, setTactics } from '../../src/systems/lineup';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { boosterMatch } from '../../src/systems/matchBoosters';
import { buyPlay, takePlay } from '../../src/systems/playbook';
import { hireAttackCoach } from '../../src/systems/staff';
import { offeredPreparation } from '../helpers/rogueliteSheet';
import { stubLocalStorage } from '../commercial/memStorage';

afterEach(() => {
  bus.clear();
  clearHeldWeek(); clearTickHooks(); clearSeasonHooks();
  releaseSlotWriterSession();
  __setStorage(null);
  vi.unstubAllGlobals();
});

it('counts a shared ID once, at the version pinned on the installed career', async () => {
  const waves = [
    { version: 0, total: 55, pack: 37, match: 49, decree: 6 },
    { version: 3, total: 70, pack: 48, match: 60, decree: 10 },
    { version: 7, total: 90, pack: 67, match: 80, decree: 10 },
    { version: 12, total: 120, pack: 67, match: 106, decree: 14 },
  ];
  expect(LATEST_DECK_VERSION).toBeGreaterThanOrEqual(12);
  for (const wave of waves) {
    const state = await prepareLeagueCareer({ clubName: 'Study', seed: 1, roguelite: true, deckVersionForQA: wave.version });
    expect(deckVersion(state)).toBe(wave.version);
    const rows = inventory(state);
    expect(rows).toHaveLength(wave.total);
    const bySource = (source: typeof rows[number]['sources'][number]) => rows.filter(row => row.sources.includes(source));
    expect(bySource('founding')).toHaveLength(wave.pack);
    expect(bySource('library')).toEqual(bySource('founding'));
    expect(bySource('match')).toHaveLength(wave.match);
    expect(bySource('decree')).toHaveLength(wave.decree);
    expect(bySource('decree').every(row => row.sources.length === 1)).toBe(true);
  }
});

it('counts each distinct offered ID separately from staff copies, repeat sightings and legal upgrades', async () => {
  const state = await prepareLeagueCareer({ clubName: 'Study', seed: 1, roguelite: true });
  const recruit = state.roguelite!.opening.pack.find(c => c.kind === 'player')!;
  const face = openingCardView(state, recruit, 0);
  const totals = choiceTotals();
  const seen = new Set<string>();
  observeChoices(totals, seen, state.money, [face], 'match');
  observeChoices(totals, seen, 0, [{ ...face, upgrade: true, level: 2, refusal: 'Need more', takeRefusal: null }], 'match');
  observeChoices(totals, seen, 0, [{ ...face, upgrade: true, level: 3, refusal: 'Need more',
    takeRefusal: 'Your hand is full. Play or discard a card first.' }], 'match');
  observeChoices(totals, seen, state.money, [{ ...face, source: 'your Analyst', cardId: 'booster:speed', kind: 'booster' }], 'match');
  observeChoices(totals, seen, state.money, [], 'match');
  expect(totals).toMatchObject({ slots: 4, offers: 5, staff: 1, short: 4, empty: 1,
    unaffordable: 2, repeats: 2, levelII: 1, levelIII: 0, fullHand: 1 });
  expect(totals.ids).toEqual({ [face.cardId]: 3 });
  expect(seen).toEqual(new Set([face.cardId]));
  expect(() => observeChoices(totals, seen, 0, [face, face], 'match')).toThrow(/duplicate/);
});

it('keeps an assembled edge separate from an equipped play', async () => {
  const state = await prepareLeagueCareer({ clubName: 'Study', seed: 1, roguelite: true });
  const ensure = (slot: number, id: 'playmaker' | 'finisher') => {
    const player = state.squad.find(p => p.id === state.lineup.starters[slot])!;
    player.traits = [{ id, level: 1 }];
  };
  ensure(KICKER, 'playmaker');
  ensure(roleSlot('wing', 'left'), 'finisher');
  expect(selectedPair(state)).toEqual({ selected: true, available: false });
  state.playbook.owned = ['cut-out-winger'];
  expect(selectedPair(state).available).toBe(false);
  state.lineup.plays = ['cut-out-winger'];
  expect(selectedPair(state)).toEqual({ selected: true, available: true });
});

it('requires the built office and enabled calls for Offload', async () => {
  const state = await prepareLeagueCareer({ clubName: 'Study', seed: 1, roguelite: true });
  state.squad.find(p => p.id === state.lineup.starters[PROP])!.traits = [{ id: 'offloadKing', level: 1 }];
  state.squad.find(p => p.id === state.lineup.starters[FULLBACK])!.traits = [{ id: 'jets', level: 1 }];
  state.settings.coachCalls = true;
  state.unlocks!.facilities.push('coachsOffice');
  expect(selectedPair(state)).toEqual({ selected: true, available: false });
  state.facilities.push({ id: 'office', x: 0, y: 0, defId: 'coachsOffice', level: 1 });
  expect(selectedPair(state)).toEqual({ selected: true, available: true });
  state.settings.coachCalls = false;
  expect(selectedPair(state).available).toBe(false);
});

async function lockSlot() {
  __setStorage(stubLocalStorage());
  __unlockSaves();
  setActiveSlot(1);
  expect(['acquired', 'unsupported']).toContain(await acquireSlotWriterSession(1, null));
}

function resume() {
  const state = getState();
  expect(saveIfChanged(state)).toBe(true);
  const loaded = loadSlot(1), imported = importSave(JSON.stringify(state));
  if (loaded.status !== 'ok' || !imported.ok) throw new Error('The occupied career did not load');
  for (const restored of [loaded, imported]) {
    expect(restored.repairs).toEqual([]);
    expect(restored.state.cardWeek).toEqual(state.cardWeek);
    expect(restored.state.roguelite).toEqual(state.roguelite);
  }
  loadState(loaded.state);
}

function pass(s: GameState, grant?: number) {
  const result = passCard(s, grant);
  if (typeof result === 'string') throw new Error(result);
  loadState(result);
}

async function academy(seed: number) {
  await lockSlot();
  const s = await prepareLeagueCareer({ clubName: 'Study', seed, roguelite: true,
    startingClub: 'academy', deckVersionForQA: 12 });
  const opening = s.roguelite!.opening;
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  const preview = previewLeagueEntry(s, 'au-local');
  if (!preview.ok) throw new Error(preview.message);
  const entered = acceptLeagueEntry(s, preview.preview);
  if (!entered.ok) throw new Error(entered.message);
  loadState(entered.state);
  registerAllSystems();
  return entered.state;
}

// Keep the third-round supply slot waiting while the fourth pick and the
// fifth-match Decree are resolved. The extra sponsor is a targeted fixture.
it('preserves a full Academy hand across staff delivery, an active sponsor and the fifth-match Decree', async () => {
  const start = await academy(7);
  for (const card of start.roguelite!.opening.pack) {
    if (getState().cardWeek!.hand.length === CARD_WEEK.HAND_CAP) break;
    const held = openingCardAction(getState(), card.cardId, 'take');
    if (typeof held !== 'string') loadState(held.state);
  }
  expect(getState().cardWeek!.hand).toHaveLength(5);
  const next = getState().roguelite!.opening.remaining[0]!;
  expect(openingCardAction(getState(), next, 'take')).toMatch(/hand is full/);
  resume();
  for (let interval = 0; interval < 16; interval++) {
    const before = getState().cardWeek!.grants;
    advanceWeekAsTapped();
    const state = getState(), cw = state.cardWeek!;
    if (cw.grants === before) continue;
    const offer = cw.offers[cw.offers.length - 1]!;
    if (offer.kind === 'decree') {
      const faces = cardOfferView(state, offer.grant).cards;
      const face = faces.find(f => !f.refusal)!;
      expect(playChosenCard('pick', face.index, targetFor(state, face), offer.grant, face.selectionKey).ok).toBe(true);
      break;
    }
    if (cw.grants === 3) {
      expect(offer.cards.some(c => c.staffSource === 'assistantCoach')).toBe(true);
      expect(cw.sponsorDeal?.cardId).toBe('winningRun');
      resume();
      continue;
    }
    if (cw.grants === 2) {
      const placed = plantCard(state, 'winningRun');
      if (typeof placed === 'string') throw new Error(placed);
      const sponsored = playPickCard(placed, 0);
      if (typeof sponsored === 'string') throw new Error(sponsored);
      if (sponsored.state.cardWeek!.owed) pass(sponsored.state);
      else loadState(sponsored.state);
    } else pass(state, offer.grant);
  }
  resume();
  const final = getState().cardWeek!;
  expect(final.hand).toHaveLength(5);
  expect(final.decree?.season).toBe(1);
  expect(final.offers.flatMap(o => o.cards).some(c => c.staffSource === 'assistantCoach')).toBe(true);
  expect((final.sponsorDeal ?? final.sponsorResult)?.cardId).toBe('winningRun');
}, 60_000);

it('archives a retired Old General without reviving him through a saved upgrade', async () => {
  const id = 'specialist:old-general';
  for (const seed of [7, 30, 60, 574]) {
    const state = await prepareLeagueCareer({ clubName: 'Study', seed, roguelite: true, deckVersionForQA: 12 });
    state.roguelite!.opening = { ...state.roguelite!.opening, confirmed: true, remaining: [] };
    const offer = plantCard(state, id);
    if (typeof offer === 'string') continue;
    const signed = playPickCard(offer, 0);
    if (typeof signed === 'string' || !signed.joined) throw new Error('A legal recruit could not sign');
    const upgrade = plantCard(signed.state, id);
    if (typeof upgrade === 'string') throw new Error(upgrade);
    const held = takeCard(upgrade, 0);
    if (typeof held === 'string') throw new Error(held);
    expect(held.cardWeek!.hand[0]).toMatchObject({ cardId: id, level: 2 });
    const playerId = signed.joined.id;
    held.squad.find(p => p.id === playerId)!.age = RETIRE_HARD_AGE - 1;
    const aged = agePlayerPopulation(held).state;
    aged.lineup = autoPick(aged.squad);
    const imported = importSave(JSON.stringify(aged));
    if (!imported.ok) throw new Error(imported.message);
    const saved = imported.state;
    expect(imported.repairs).toEqual([]);
    expect(saved.playerPopulation.retired.filter(p => p.id === playerId)).toHaveLength(1);
    const before = JSON.stringify(saved);
    expect(playCard(saved, 0)).toMatch(/no longer at the club/);
    expect(plantCard(saved, id)).toEqual(expect.any(String));
    expect(JSON.stringify(saved)).toBe(before);
    return;
  }
  throw new Error('None of the Local squads can offer Old General');
});

function value<T>(out: T | string): T {
  if (typeof out === 'string') throw new Error(out);
  return out;
}

it('counts an upgrade in hand even when the fullback cannot displace the starter', async () => {
  // Seed 19 offered this upgrade twice by game five. Recreate one offer
  // directly so the check does not depend on the intervening match scores.
  const state = await prepareLeagueCareer({ clubName: 'Study', seed: 19, roguelite: true, deckVersionForQA: 12 });
  const opening = state.roguelite!.opening;
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  const signed = value(openingCardAction(state, 'specialist:sweeper', 'play')).state;
  const id = 'specialist:support-runner';
  const waiting = value(openingCardAction(signed, id, 'take')).state;
  const offer = value(plantCard(waiting, id));
  const faces = cardOfferView(offer).cards;
  expect(faces[0]).toMatchObject({ cardId: id, upgrade: true, level: 2, takeRefusal: null });
  expect(faces[0].refusal).toContain('Hold for a squad change');
  const totals = choiceTotals();
  observeChoices(totals, new Set([id]), offer.money, faces, 'match');
  expect(totals).toMatchObject({ repeats: 1, levelII: 1, refused: 1 });
  expect(totals.playable[id]).toBeUndefined();
  expect(playPickCard(offer, 0)).toBe(faces[0].refusal);
  const kept = value(takeCard(offer, 0));
  expect(kept.cardWeek!.hand).toMatchObject([{ cardId: id, level: 2 }]);
  expect(kept.money).toBe(waiting.money);
  expect(kept.squad).toEqual(waiting.squad);
});

// Use real cash cards to fund even the most expensive three recruit fees.
it.each([3, 7, 12])('can draw and pay for all three levels of every added signing and coach on v%i', async version => {
  const old = new Set(deckCards(0, 'match').map(d => d.id));
  const added = deckCards(version, 'match').filter(d => !old.has(d.id) && (d.kind === 'player' || d.kind === 'staff'));
  expect(added).toHaveLength(version === 3 ? 5 : 21);
  await lockSlot();
  const starts: GameState[] = [];
  for (const seed of [7, 30, 60, 574]) {
    const state = await prepareLeagueCareer({ clubName: 'Study', seed, roguelite: true, deckVersionForQA: version });
    state.roguelite!.opening = { ...state.roguelite!.opening, confirmed: true, remaining: [] };
    state.reputation = PLAYS.razzleRep;
    loadState(value(plantCard(state, 'cashInjection')));
    expect(playChosenCard('pick', 0).ok).toBe(true);
    expect(getState().money).toBe(state.money + 15_000);
    starts.push(getState());
  }
  for (const def of added) {
    let state = starts.find(s => typeof plantCard(s, def.id) !== 'string');
    if (!state) throw new Error('No eligible club for ' + def.id);
    const originalSize = state.squad.length;
    for (const level of [1, 2, 3]) {
      const offer: GameState = value(plantCard(state, def.id));
      const face = cardOfferView(offer).cards[0]!;
      expect(face, def.id).toMatchObject({ level, upgrade: level > 1, refusal: null });
      state = value(playPickCard(offer, 0)).state;
      expect(offer.money - state.money, def.id).toBe(face.price);
      const active = state.cardWeek!.active.filter(c => c.cardId === def.id);
      expect(active, def.id).toHaveLength(1);
      expect(active[0]!.level).toBe(level);
      expect(state.squad).toHaveLength(originalSize + Number(def.kind === 'player'));
      expect(state.staff).toHaveLength(Number(def.kind === 'staff'));
    }
    const saved = importSave(JSON.stringify(state));
    if (!saved.ok) throw new Error(saved.message);
    expect(saved.repairs).toEqual([]);
    expect(typeof plantCard(saved.state, def.id), def.id).toBe('string');
  }
}, 30_000);

it('lets either coach take the job first in every measured two-coach pack', async () => {
  for (const version of [7, 12]) for (const seed of [282, 302, 414]) {
    const s = await prepareLeagueCareer({ clubName: 'Study', seed, roguelite: true, deckVersionForQA: version });
    const opening = s.roguelite!.opening;
    opening.confirmed = true;
    opening.remaining = opening.pack.map(c => c.cardId);
    const other = seed === 414 ? 'directAttackCoach' : 'kickingAttackCoach';
    for (const choice of [other, 'widthAttackCoach']) {
      const branch = openingCardAction(s, choice, 'play');
      if (typeof branch === 'string') throw new Error(branch);
      expect(branch.state.staff.filter(m => m.role === 'attackCoach')).toHaveLength(1);
      const second = choice === other ? 'widthAttackCoach' : other;
      expect(openingCardAction(branch.state, second, 'play')).toEqual(expect.any(String));
      if (choice === other) expect(openingCardAction(branch.state, second, 'take')).toMatch(/attack coach/);
    }
  }
});

// The draw is targeted, the club and next League fixture are ordinary.
// Include a paid route to Short-side raid without granting a free play.
it('records each match preparation on the settled game after a paid Direct appointment', async () => {
  // Academy has enough fit substitutes for Heavy Rotation on the opening sheet.
  const entered = await academy(874);
  expect(hireAttackCoach('direct')).toBeTruthy();
  expect(buyPlay('short-side-raid')).toBe(true);
  takePlay('short-side-raid');
  const lineup = setTactics(getState().lineup, { defence: 'slide' });
  const half = lineup.starters[KICKER]!;
  expect(commitLineup(lineup.kicker === half ? lineup : setKicker(lineup, half))).toBe(true);
  const ready = structuredClone(getState());
  expect(ready.money).toBeLessThan(entered.money);
  const due = boosterMatch(ready)!.week;
  for (const { id } of PREPARATIONS) {
    const choice = offeredPreparation(structuredClone(ready), id);
    const plan = playPickCard(choice, 0);
    if (typeof plan === 'string') throw new Error(plan);
    loadState(plan.state);
    expect(getState().cardWeek!.preparation?.cardId).toBe(id);
    const receipts = () => getState().cardWeek!.history.filter(h => h.action === 'play' && h.cardId === id);
    expect(receipts()).toHaveLength(0);
    for (let week = ready.week; week <= due; week++) {
      advanceWeekAsTapped({ playerAiCoach: true });
      expect(getState().week).toBe(week + 1);
    }
    resume();
    expect(receipts()).toHaveLength(1);
    expect(getState().cardWeek!.preparation).toBeUndefined();
  }
}, 60_000);

it('keeps the legal-play table in sync with all published sources through version 12', async () => {
  const state = await prepareLeagueCareer({ clubName: 'Study', seed: 1, roguelite: true, deckVersionForQA: 12 });
  const markdown = readFileSync(new URL('../../docs/status/2026-12-roguelite-card-proofs.md', import.meta.url), 'utf8');
  const rows = markdown.split('\n').filter(line => line.startsWith('| `')).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
  const definitions = inventory(state);
  expect(rows.map(row => row[0]).sort()).toEqual(definitions.map(d => '`' + d.id + '`').sort());
  for (const def of definitions) {
    const [, effect, ...sources] = rows.find(row => row[0] === '`' + def.id + '`')!;
    expect(effect).not.toBe('');
    expect(sources).toHaveLength(4);
    for (const [i, source] of (['founding', 'library', 'match', 'decree'] as const).entries()) {
      const cell = sources[i];
      if (!def.sources.includes(source)) expect(cell, def.id).toBe('—');
      else if (cell.startsWith('[')) {
        const path = cell.match(/^\[.+\]\((\.\.\/\.\.\/tests\/.*\.test\.ts)\)$/)?.[1];
        expect(path, def.id).toBeTruthy();
        expect(existsSync(new URL(path!, import.meta.url)), def.id).toBe(true);
      } else expect(cell, `${source} of ${def.id}`).toMatch(i < 2 ? /^\d+$/ : /^\d+ \/ \d+$/);
    }
  }
});
