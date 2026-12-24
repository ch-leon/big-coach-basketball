import { createHash } from 'node:crypto';
import { gameplayDigest } from '../helpers/gameplayDigest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, exportOriginalSave, loadCareer, loadSlot, migrateState, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { isCardWeek } from '../../src/core/saveValidation';
import { getState, loadState, SAVE_VERSION, type GameState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import { FACILITY_PLOTS, groundSites, sameGroundCell } from '../../src/data/grounds';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { cardOfferView, chooseCard, discardCard, plantCard, playCard, playChosenCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { rivalSheet } from '../../src/systems/rivalRound';
import { isFacilityOpen, isScreenOpen, openAllUnlocks, unlocksDue } from '../../src/systems/unlocks';
import { buildBlocker } from '../../src/ui/screens/build';
import { PlacementController } from '../../src/world/placement';
import { stubLocalStorage } from '../commercial/memStorage';
import { applyTuning } from '../../src/match/league/tuning';

const starting: FacilityDefId[] = ['trainingPaddock', 'weightsRoom', 'canteen', 'sponsorBoard'];
const ids = Object.keys(FACILITY_CATALOG) as FacilityDefId[];
const physio = FACILITY_CATALOG.physioCentre;
const blueprint = 'blueprint:physioCentre';
const open = (s: GameState) => ids.filter(id => isFacilityOpen(s, id));
const prepare = (cardWeek = true, openAll = false) => prepareLeagueCareer({ clubName: 'Blueprints', seed: 866, cardWeek, openAll });
function changed(result: GameState | string): GameState {
  if (typeof result === 'string') throw new Error(result);
  return result;
}
function enter(state: GameState): GameState {
  const quote = previewLeagueEntry(state, state.competitions!.world!.profile.startingDivisionId);
  if (!quote.ok) throw new Error(quote.message);
  const accepted = acceptLeagueEntry(state, { leagueId: quote.preview.leagueId, previewKey: quote.preview.previewKey });
  if (!accepted.ok) throw new Error(accepted.message);
  return accepted.state;
}
function storage() {
  const bytes = stubLocalStorage();
  vi.stubGlobal('localStorage', bytes);
  __setStorage(bytes); __unlockSaves(); setActiveSlot(1);
  return bytes;
}
function reload(): GameState {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
  expect(loaded.repairs).toEqual([]);
  loadState(loaded.state);
  return loaded.state;
}

afterEach(() => { clearHeldWeek(); clearSeasonHooks(); clearTickHooks(); bus.clear(); __setStorage(null); vi.unstubAllGlobals(); });

it.each([false, true])('starts Card Week with four buildable facilities and keeps the Office rules (veteran %s)', async veteran => {
  const career = await prepare(true, veteran);
  expect(open(career)).toEqual(ids.filter(id => starting.includes(id)));
  for (const id of ids) expect(buildBlocker(FACILITY_CATALOG[id], career))
    .toBe(starting.includes(id) ? null : 'Needs its blueprint card');
  expect(isScreenOpen(career, 'finance')).toBe(veteran);
  expect(isScreenOpen(career, 'staff')).toBe(veteran);
  expect(isScreenOpen(career, 'contracts')).toBe(veteran);
  loadState(career);
  openAllUnlocks();
  expect(isScreenOpen(getState(), 'contracts')).toBe(true);
  expect(open(getState())).toEqual(open(career));
});

it('keeps the no-Card Week production unlock ladder and the seeded career rival sheets', async () => {
  storage();
  const career = enter(await prepare(false));
  loadState({ ...career, settings: { ...career.settings, spendPointsMyself: false } });
  registerAllSystems();
  const rounds: unknown[] = [];
  bus.on('match:started', ({ home, away }) => {
    rounds.push(home.clubId === getState().clubId ? away : home);
  });
  while (getState().competitions!.leagueCareer!.phase === 'active' && !getState().sacked && getState().week <= 26) {
    advanceWeekAsTapped();
    rounds.push({ week: getState().week, facilities: open(getState()), screens: getState().unlocks?.screens });
  }
  expect(open(getState())).toHaveLength(ids.length);
  // The weekly unlocks retain their original fingerprint even when the new match results change the opposition.
  const unlockWeeks = rounds.filter(row => typeof row === 'object' && row !== null && 'week' in row);
  expect(createHash('sha256').update(JSON.stringify(unlockWeeks)).digest('hex')).toBe('5038e80e33b208fef3c31f2f3b46bbdef48e4cb390f2cebe2666dc04ab3ceda4');
  // Engine revision 33 changes late short-kick chases and later rival sheets; unlock weeks stay pinned above.
  // Revision 41's bigger tank and second wind move the rival sheets again (revision 37 had f712f33d…).
  // Revision 43 changes rival results with the goal-line fix (previously 33d4ece4…).
  // BIFF (#329) turns the occasional incident on in rival sheets (previously 28e86865…).
  // Revision 46 (quick play-the-ball edge, #1630) moves rival results again; was f712f33d….
  // Revision 48 (dummy-half cover, #1762) moves rival results again; was 33d4ece4….
  // Revision 50 (morale on match day) moves the player's results, and the rivals follow; morale.swing 0 still gives a78af2eb….
  // Revision 51 (kick-off and drop-out chase) moves rival results again; was 37a9489b….
  expect(gameplayDigest(rounds)).toMatchInlineSnapshot(`"cb64213d567abe35d965dd8a2b40bee86992c5bb6a85799c50b485549f93563e"`);
}, 30_000);

it('refuses real placement until the free card is played, then charges the unchanged build price', async () => {
  storage();
  const waiting = changed(plantCard(enter(await prepare()), blueprint));
  loadState(waiting);
  const path = { setBlocked: vi.fn() } as unknown as ConstructorParameters<typeof PlacementController>[1];
  const controller = new PlacementController({} as ConstructorParameters<typeof PlacementController>[0], path,
    { cellToWorld: () => ({ x: 0, y: 0 }), depth: () => 0 });
  const plot = FACILITY_PLOTS[0]!;
  Object.assign(controller, { defId: physio.id, gx: plot.x, gy: plot.y });
  const news = vi.fn(); bus.on('ui:notify', news);
  expect(controller.confirm()).toEqual({ ok: false, reason: 'locked' });
  expect(news).toHaveBeenCalledWith(expect.objectContaining({ text: 'Needs its blueprint card' }));
  expect(getState()).toBe(waiting);
  const opponents = waiting.league.clubs.filter(c => c.id !== waiting.clubId);
  const sheets = opponents.map(c => rivalSheet(c));
  const result = playChosenCard('pick', 0, undefined, waiting.cardWeek!.offers[0]!.grant);
  expect(result.ok).toBe(true);
  const played = getState();
  expect(open(played)).toEqual(ids.filter(id => starting.includes(id) || id === physio.id));
  expect(played).toMatchObject({ money: waiting.money, finance: waiting.finance, facilities: [], rngSeed: waiting.rngSeed });
  expect(played.cardWeek!.active).toEqual(waiting.cardWeek!.active);
  expect(played.league.clubs.filter(c => c.id !== played.clubId).map(c => rivalSheet(c))).toEqual(sheets);
  expect(news).toHaveBeenCalledWith(expect.objectContaining({ from: 'coach', text: 'Physio Centre is open. Build when the club can afford it.' }));
  expect(controller.confirm()).toEqual({ ok: true });
  expect(getState().money).toBe(played.money - physio.cost);
  expect(getState().facilities).toEqual([expect.objectContaining({ defId: physio.id, ...plot, constructionSpend: physio.cost })]);
});

it('keeps a played blueprint and other locks through a real League rollover and reload', async () => {
  // With BIFF (#329) on, seed 866's board runs out of patience before the rollover; this
  // test is about blueprint locks, so it plays the season on the rules before BIFF.
  const restoreBiff = applyTuning({ 'scuffle.high': 0, 'scuffle.bigHit': 0, 'scuffle.ruck': 0 });
  onTestFinished(restoreBiff);
  storage();
  loadState(changed(plantCard(enter(await prepare()), blueprint)));
  expect(playChosenCard('pick', 0, undefined, getState().cardWeek!.offers[0]!.grant).ok).toBe(true);
  registerAllSystems();
  while (getState().competitions!.leagueCareer!.phase === 'active' && !getState().sacked && getState().week <= 26) {
    advanceWeekAsTapped();
    expect(unlocksDue(getState())).toEqual([]);
  }
  expect(getState().competitions!.leagueCareer!.phase).toBe('next-season-choice');
  const next = enter(getState());
  expect(next.season).toBe(2);
  expect(saveIfChanged(next)).toBe(true);
  reload(); advanceWeekAsTapped();
  expect(open(getState())).toEqual(ids.filter(id => starting.includes(id) || id === physio.id));
  expect(buildBlocker(FACILITY_CATALOG.medicalBay, getState())).toBe('Needs its blueprint card');
  expect(isScreenOpen(getState(), 'contracts')).toBe(true);
}, 30_000);

it('rechecks stale saved Take, Play now and held Play without consuming a keep', async () => {
  storage();
  const base = changed(plantCard(enter(await prepare()), blueprint));
  const cw = base.cardWeek!;
  const [first, second] = cw.offers;
  const face = first!.cards[0]!;
  const firstMatch = { ...first!, kind: 'match' as const };
  const secondMatch = { ...second!, kind: 'match' as const, keptCardIds: ['cashInjection'],
    cards: [face, ...second!.cards.filter(c => c.cardId !== blueprint && c.cardId !== 'cashInjection').slice(0, 3)] };
  const held = changed(takeCard({ ...base, cardWeek: { ...cw, starterLeft: 0, owed: 2, offers: [firstMatch, secondMatch] } }, 0, firstMatch.grant));
  const grant = secondMatch.grant;
  expect(held.cardWeek!.hand[0]!.level).toBe(1);
  expect(isCardWeek(held.cardWeek, 43)).toBe(false);
  expect(isCardWeek({ ...held.cardWeek!, hand: [{ ...held.cardWeek!.hand[0]!, level: 2 }] })).toBe(false);
  expect(plantCard(held, blueprint)).toBe('That card cannot be offered now.');
  expect(saveIfChanged(held)).toBe(true);
  const saved = reload();
  const savedBytes = exportOriginalSave(1);
  const inHand = 'This blueprint is already in your hand.';
  expect(cardOfferView(saved, grant).cards[0]).toMatchObject({ upgrade: false, refusal: inHand, takeRefusal: inHand });
  expect(takeCard(saved, 0, grant)).toBe(inHand);
  expect(playPickCard(saved, 0, undefined, grant)).toBe(inHand);
  expect(chooseCard(0, grant)).toEqual({ ok: false, reason: inHand });
  expect(playChosenCard('pick', 0, undefined, grant)).toEqual({ ok: false, reason: inHand });
  expect(getState()).toBe(saved);
  expect(exportOriginalSave(1)).toBe(savedBytes);
  expect(cardOfferView(getState(), grant).keepsLeft).toBe(1);

  const discarded = changed(discardCard(saved, 0));
  expect(saveIfChanged(discarded)).toBe(true);
  const released = reload();
  expect(typeof takeCard(released, 0, grant)).not.toBe('string');
  expect(typeof playPickCard(released, 0, undefined, grant)).not.toBe('string');
  const used = playCard(saved, 0);
  if (typeof used === 'string') throw new Error(used);
  expect(plantCard(used.state, blueprint)).toBe('That card cannot be offered now.');
  expect(saveIfChanged({ ...used.state, cardWeek: { ...used.state.cardWeek!, hand: saved.cardWeek!.hand } })).toBe(true);
  const unlocked = reload();
  const already = 'Physio Centre is already open.';
  expect(takeCard(unlocked, 0, grant)).toBe(already);
  expect(playPickCard(unlocked, 0, undefined, grant)).toBe(already);
  expect(playCard(unlocked, 0)).toBe(already);
  const unlockedBytes = exportOriginalSave(1);
  expect(chooseCard(0, grant)).toEqual({ ok: false, reason: already });
  expect(playChosenCard('pick', 0, undefined, grant)).toEqual({ ok: false, reason: already });
  expect(playChosenCard('hand', 0)).toEqual({ ok: false, reason: already });
  expect(getState()).toBe(unlocked);
  expect(exportOriginalSave(1)).toBe(unlockedBytes);
  expect(cardOfferView(getState(), grant).keepsLeft).toBe(1);
});

it('loads the v43 facility fixture and preserves an absent ledger as all open', () => {
  const bytes = gunzipSync(readFileSync(new URL('../fixtures/saves/v43-card-week-facilities.json.gz', import.meta.url))).toString();
  const original = JSON.parse(bytes) as GameState;
  const store = storage(); store.setItem(slotKey(1), bytes);
  const loaded = loadCareer(1);
  if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
  const { state } = loaded;
  expect(loaded.repairs).toEqual([expect.objectContaining({ field: 'facilities' })]);
  expect(state).toMatchObject({ version: SAVE_VERSION, unlocks: original.unlocks, cardWeek: original.cardWeek });
  const withoutLocation = ({ x: _x, y: _y, ...f }: GameState['facilities'][number]) => f;
  expect(state.facilities.map(withoutLocation)).toEqual(original.facilities.map(withoutLocation));
  for (const f of state.facilities) {
    expect(groundSites(f.defId).some(plot => sameGroundCell(plot, f.x, f.y))).toBe(true);
  }
  loadState(state);
  expect(saveIfChanged(state)).toBe(true);
  expect(reload().facilities).toEqual(state.facilities);
  expect(state.facilities.map(f => f.defId)).toContain('physioCentre');
  expect(isFacilityOpen(state, 'physioCentre')).toBe(true);
  expect(isFacilityOpen(state, 'medicalBay')).toBe(false);
  const missingBuilt = migrateState({ ...original, unlocks: { ...original.unlocks!,
    facilities: original.unlocks!.facilities.filter(id => id !== 'physioCentre') } });
  if (!missingBuilt.ok) throw new Error(missingBuilt.message);
  expect(isFacilityOpen(missingBuilt.state, 'physioCentre')).toBe(true);
  const { unlocks: _ledger, ...allOpen } = original;
  const migrated = migrateState(allOpen);
  if (!migrated.ok) throw new Error(migrated.message);
  expect(migrated.state.unlocks).toBeUndefined();
  expect(open(migrated.state)).toEqual(ids);
});
