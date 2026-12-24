// The main snapshots and the Open Cup tie in this file were recorded on the 100m field.
import '../helpers/onField100';
import { BEFORE_RUNNING_LINES } from '../helpers/runningLines';
import { afterEach, describe, expect, it, vi, onTestFinished } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';
import { STAT_MAX } from '../../src/config';
import { selectPack } from '../../src/content';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, loadSlot, migrateState, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, weekHeld } from '../../src/core/time';
import { BOOSTER_CARD_SAVE_VERSION, BOOSTER_CARDS, CARD_BOOSTER, type DecreeId } from '../../src/data/cards';
import { CAMP_RULES } from '../../src/data/playerAssignments';
import { PLAY_IDS, PLAYS_BY_ID } from '../../src/data/plays';
import { runMatch } from '../../src/match/league/match';
import { cardHandView, cardOfferView, plantCard, playCard, playChosenCard, playPickCard, startCardWeek, takeCard } from '../../src/systems/cardWeek';
import { __blockCalendarResults, settleStructuralCalendar } from '../../src/systems/competitionCalendar';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { chooseOpenCupEntry, previewOpenCupEntry, requestOpenCupWithdrawal } from '../../src/systems/openCupEntry';
import { LINEUP_SLOTS, statsAt } from '../../src/systems/lineup';
import { readLiveMatch } from '../../src/systems/liveMatchRecord';
import { lineupBoosterLabels } from '../../src/systems/matchBoosters';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { changeCampBooking, currentSkillsCamp } from '../../src/systems/playerAssignments';
import { clubReservations } from '../../src/systems/playerAvailability';
import { newStaffMember } from '../../src/systems/staff';
import { cardTargetRows } from '../../src/ui/cardWeekPresentation';
import { stubLocalStorage } from '../commercial/memStorage';
import { asCurrent, withoutClubLoop } from '../helpers/clubLoop';
import { gameplayDigest } from '../helpers/gameplayDigest';

function storage() {
  const bytes = stubLocalStorage();
  vi.stubGlobal('localStorage', bytes);
  __setStorage(bytes); __unlockSaves(); setActiveSlot(1);
  return bytes;
}

function clearMatch() {
  clearHeldWeek(); clearTickHooks(); clearSeasonHooks(); bus.clear();
}

afterEach(() => {
  clearMatch(); vi.unstubAllGlobals(); __setStorage(null);
});

function action<T>(value: T | string): T {
  if (typeof value === 'string') throw new Error(value);
  return value;
}

async function startLeague(seed = 874, cardWeek = true, bookCamp = false) {
  selectPack('au');
  storage();
  const prepared = await prepareLeagueCareer({ clubName: 'Booster FC', seed, cardWeek });
  const preview = previewLeagueEntry(prepared, prepared.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw new Error(preview.message);
  const started = acceptLeagueEntry(prepared, preview.preview);
  if (!started.ok) throw new Error(started.message);
  let state = started.state;
  if (!cardWeek) state = { ...state, settings: { ...state.settings, spendPointsMyself: false } };
  loadState(state);
  registerFixturesSystem(); registerPlayerMatchSystem();
  if (bookCamp) {
    advanceWeeks(CAMP_RULES.closesWeek - state.week);
    state = getState();
    const camp = currentSkillsCamp(state)!;
    const booked = changeCampBooking(state, camp.id, camp.revision, {
      kind: 'book', participantId: state.lineup.starters[3]!, focus: 'balanced',
    });
    if (!booked.ok) throw new Error(booked.message);
    loadState(booked.state);
  }
}

async function beforeLeagueMatch(seed = 874, cardWeek = true, bookCamp = false) {
  await startLeague(seed, cardWeek, bookCamp);
  const first = leagueSeasonView(getState())!.fixtures.find(f => f.stageKind === 'league'
    && [f.fixture.homeId, f.fixture.awayId].includes(getState().clubId))!;
  advanceWeeks(first.slot! - getState().week);
  expect(leagueSeasonView(getState())?.next?.fixture.id).toBe(first.fixture.id);
  return getState();
}

async function beforeCupRegistration() {
  await startLeague();
  const state = getState();
  advanceWeeks(state.competitions!.openCupEntry!.current.deadline - 1 - state.week);
  return getState();
}

function kickoff() {
  let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
  const off = bus.on('match:started', match => { started = match; });
  advanceWeek();
  off();
  expect(weekHeld()).toBe(true);
  if (!started) throw new Error('Expected match kickoff');
  const own = started.home.clubId === 'player' ? started.home : started.away;
  return { ...started, own, rival: own === started.home ? started.away : started.home };
}

function finish(match: ReturnType<typeof kickoff>) {
  const result = runMatch(match.home, match.away, match.live);
  bus.emit('match:finished', { fixture: match.fixture, result });
  expect(weekHeld()).toBe(false);
  return result;
}

function hold(state: GameState, id: string, level: number) {
  for (let copy = 0; copy < level; copy++) {
    state = action(takeCard(action(plantCard(state, id)), 0));
  }
  return state;
}

function withDecree(state: GameState, id: DecreeId): GameState {
  return { ...state, cardWeek: { ...state.cardWeek!, decree: { id, season: state.season },
    active: [...state.cardWeek!.active, { kind: 'decree', cardId: id, level: 1, season: state.season, week: state.week }] } };
}

describe('one-match boosters', () => {
  it.each(BOOSTER_CARDS.flatMap(def => ([1, 2, 3] as const).map(level => ({ def, stat: def.stat, level }))))(
    'bakes $stat at Level $level onto only the next sheet and leaves the squad stat alone', async ({ def, level }) => {
      let state = await beforeLeagueMatch();
      const id = state.lineup.starters[1]!;
      const original = state.squad.find(p => p.id === id)!;
      state = { ...state, squad: state.squad.map(p => p.id === id ? { ...p,
        stats: { ...p.stats, [def.stat]: 52 }, ceilings: { ...p.ceilings, [def.stat]: 52 } } : p) };
      expect(original.position).toBe('winger');
      state = hold(state, def.id, level);
      expect(state.cardWeek!.hand).toEqual([expect.objectContaining({ cardId: def.id, level })]);
      const spent = action(playCard(state, 0, id));
      expect(spent.money).toEqual([]);
      expect(spent.state.cardWeek!.hand).toEqual([]);
      expect(spent.state.squad).toBe(state.squad);
      loadState(spent.state);

      const match = kickoff();
      const entry = match.own.roster!.find(p => p.id === id)!;
      expect(entry.stats![def.stat]).toBe(52 + CARD_BOOSTER.GAIN[level]);
      finish(match);
      expect(getState().cardWeek!.matchBoosters ?? []).toEqual([]);
      expect(getState().squad.find(p => p.id === id)!.stats[def.stat]).toBe(52);
      expect(lineupBoosterLabels(getState()).has(id)).toBe(false);
    }, 30_000,
  );

  it('caps at 100 and refuses a second booster without changing the held card, keep, money or save bytes', async () => {
    const state = await beforeLeagueMatch();
    const id = state.lineup.starters[1]!;
    const speed = state.squad.map(p => p.id === id ? { ...p,
      stats: { ...p.stats, speed: 98 }, ceilings: { ...p.ceilings, speed: STAT_MAX } } : p);
    const offered = action(plantCard({ ...state, squad: speed }, 'booster:speed'));
    const staged = action(playPickCard(offered, 0, id)).state;
    const next = action(plantCard(hold(staged, 'booster:stamina', 1), 'booster:footyIQ'));
    loadState(next);
    expect(saveIfChanged(next)).toBe(true);
    const saved = JSON.stringify(loadSlot(1));
    const grant = next.cardWeek!.offers[0]!.grant;
    const refusal = { ok: false, reason: 'That player already has a booster for this match.' };
    expect(playChosenCard('pick', 0, id, grant)).toEqual(refusal);
    expect(playChosenCard('hand', 0, id)).toEqual(refusal);
    expect(getState()).toBe(next);
    expect(JSON.stringify(loadSlot(1))).toBe(saved);
    const match = kickoff();
    expect(match.own.roster!.find(p => p.id === id)!.stats!.speed).toBe(STAT_MAX);
    finish(match);
  });

  it('refuses a new Strength booster from Pick or Hand when Through the Middle already caps the prop at kickoff', async () => {
    const state = await beforeLeagueMatch();
    const id = state.lineup.starters[LINEUP_SLOTS.indexOf('prop')]!;
    expect(state.squad.find(p => p.id === id)!.position).toBe('prop');
    const squad = state.squad.map(p => p.id === id ? { ...p, stats: { ...p.stats, strength: 98 } } : p);
    const capped = withDecree({ ...state, squad }, 'throughTheMiddle');
    const cardId = 'booster:strength';
    const offered = action(plantCard(hold(capped, cardId, 1), cardId));
    loadState(offered);
    expect(saveIfChanged(offered)).toBe(true);
    const saved = localStorage.getItem(slotKey(1));
    const grant = offered.cardWeek!.offers[0]!.grant;
    const refusal = { ok: false, reason: 'That player is already at maximum Strength for this match.' };
    expect(playChosenCard('pick', 0, id, grant)).toEqual(refusal);
    expect(playChosenCard('hand', 0, id)).toEqual(refusal);
    expect(getState()).toBe(offered);
    expect(localStorage.getItem(slotKey(1))).toBe(saved);
    expect(cardOfferView(offered).cards[0]!.targets!.some(p => p.playerId === id)).toBe(false);
    expect(cardHandView(offered)[0]!.targets!.some(p => p.playerId === id)).toBe(false);
    const match = kickoff();
    expect(match.own.roster!.find(p => p.id === id)!.stats!.strength).toBe(STAT_MAX);
    finish(match);
  });

  it.each([
    { decree: 'throughTheMiddle', stat: 'strength', statLabel: 'Strength', base: 97, before: 99, bench: false },
    { decree: 'nextManUp', stat: 'stamina', statLabel: 'Stamina', base: 96, before: 99, bench: true },
    { decree: 'width', stat: 'speed', statLabel: 'Speed', base: 96, before: 99, bench: false },
  ] as const)('quotes the partial gain from the actual $decree kickoff stat on Pick, Hand and Lineup', async (
    { decree, stat, statLabel, base, before, bench },
  ) => {
    const state = await beforeLeagueMatch();
    const id = (bench ? state.lineup.bench[0] : state.lineup.starters[LINEUP_SLOTS.indexOf('prop')])!;
    const widthPlay = PLAY_IDS.find(play => PLAYS_BY_ID[play].family === 'width')!;
    const squad = state.squad.map(p => p.id === id ? { ...p, stats: { ...p.stats, [stat]: base } } : p);
    const unboosted = withDecree(decree === 'width' ? { ...state, squad,
      playbook: { owned: [widthPlay] }, lineup: { ...state.lineup, plays: [widthPlay] } } : { ...state, squad }, decree);
    const statOn = (match: ReturnType<typeof kickoff>) =>
      (bench ? match.own.bench : match.own.roster)!.find(p => p.id === id)!.stats![stat];
    loadState(unboosted);
    const ordinary = kickoff();
    expect(statOn(ordinary)).toBe(before);
    finish(ordinary);

    const offered = action(plantCard(unboosted, `booster:${stat}`));
    const match = leagueSeasonView(unboosted)!.next!;
    const opponentId = match.fixture.homeId === unboosted.clubId ? match.fixture.awayId : match.fixture.homeId;
    const opponent = unboosted.league.clubs.find(c => c.id === opponentId)!.name;
    const label = `${statLabel} ${statOn(ordinary)} → ${STAT_MAX} for Round 1 v ${opponent}`;
    const target = { playerId: id, starter: !bench, label };
    expect(cardOfferView(offered).cards[0]!.targets).toContainEqual(expect.objectContaining(target));
    const held = action(takeCard(offered, 0));
    expect(cardHandView(held)[0]!.targets).toContainEqual(expect.objectContaining(target));
    const staged = action(playCard(held, 0, id)).state;
    expect(lineupBoosterLabels(staged).get(id)).toBe(label);
    loadState(staged);
    const boosted = kickoff();
    expect(statOn(boosted)).toBe(STAT_MAX);
    expect(readLiveMatch()?.sheets).toEqual({ home: boosted.home, away: boosted.away });
    finish(boosted);
  }, 30_000);

  it('updates a staged boost if the stat reaches the cap before kickoff and expires it at full time', async () => {
    const state = await beforeLeagueMatch();
    const id = state.lineup.starters[LINEUP_SLOTS.indexOf('prop')]!;
    const squad = state.squad.map(p => p.id === id ? { ...p, stats: { ...p.stats, strength: 98 } } : p);
    const offered = action(plantCard({ ...state, squad }, 'booster:strength'));
    const staged = action(playPickCard(offered, 0, id)).state;
    expect(lineupBoosterLabels(staged).get(id)).toContain('Strength 98 → 100 for');
    const capped = withDecree(staged, 'throughTheMiddle');
    expect(lineupBoosterLabels(capped).get(id)).toContain('Strength 100 → 100 for');
    loadState(capped);
    const match = kickoff();
    expect(match.own.roster!.find(p => p.id === id)!.stats!.strength).toBe(STAT_MAX);
    finish(match);
    expect(getState().cardWeek!.matchBoosters).toEqual([]);
  });

  it('shows the capped before and after and fixture on pick, hand and Lineup and orders available starters first', async () => {
    const state = await beforeLeagueMatch(874, true, true);
    const trip = clubReservations(state).find(r => r.week === state.week)!;
    expect(trip.playerId).toBeTruthy();
    const [injured, banned, starter] = state.lineup.starters as string[];
    const squad = state.squad.map(p => p.id === injured ? { ...p, injuredWeeks: 3 }
      : p.id === banned ? { ...p, suspendedWeeks: 2 }
      : p.id === starter ? { ...p, stats: { ...p.stats, speed: 97 }, ceilings: { ...p.ceilings, speed: STAT_MAX } } : p);
    const match = leagueSeasonView(state)!.next!;
    const opponentId = match.fixture.homeId === state.clubId ? match.fixture.awayId : match.fixture.homeId;
    const opponent = state.league.clubs.find(c => c.id === opponentId)!.name;
    const offered = action(plantCard({ ...state, squad }, 'booster:speed'));
    const face = cardOfferView(offered).cards[0]!;
    const speed = statsAt(squad.find(p => p.id === starter)!, LINEUP_SLOTS[2]!).speed;
    const label = `Speed ${speed} → ${Math.min(STAT_MAX, speed + 10)} for Round 1 v ${opponent}`;
    const rows = cardTargetRows(offered, face);
    expect(rows.map(r => r.playerId)).not.toContain(injured);
    expect(rows.map(r => r.playerId)).not.toContain(banned);
    expect(rows.map(r => r.playerId)).not.toContain(trip.playerId);
    expect(rows[0]!.starter).toBe(true);
    expect(rows.find(r => r.playerId === starter)!.label).toBe(label);
    expect(face).toMatchObject({ family: 'Matchday', type: 'Booster', tier: 'common', price: 0 });
    expect(face.detail).toContain(`Round 1 v ${opponent}`);
    const held = action(takeCard(offered, 0));
    expect(cardHandView(held)[0]!.targets).toContainEqual(expect.objectContaining({ playerId: starter, label }));
    expect(cardHandView(held)[0]!.detail).toBe(face.detail);
    const played = action(playCard(held, 0, starter)).state;
    expect(lineupBoosterLabels(played).get(starter)).toBe(label);
  });

  it('projects injury recovery to kickoff and keeps a one-match ban through a rest week', async () => {
    await startLeague();
    advanceWeeks(2);
    const before = getState();
    const league = leagueSeasonView(before)!;
    expect(league.currentSlot?.kind).toBe('rest');
    expect(league.next!.slot).toBeGreaterThan(before.week);
    const [injured, banned] = before.lineup.starters as string[];
    const state = { ...before, squad: before.squad.map(p => p.id === injured ? { ...p, injuredWeeks: 1 }
      : p.id === banned ? { ...p, suspendedWeeks: 1 } : p) };
    const offered = action(plantCard(state, 'booster:speed'));
    const targets = cardOfferView(offered).cards[0]!.targets!.map(({ playerId }) => playerId);
    expect(targets).toContain(injured);
    expect(targets).not.toContain(banned);
  });

  it('reloads a held Level II card and a staged boost and replays the saved sheets', async () => {
    const state = await beforeLeagueMatch();
    const id = state.lineup.starters[1]!;
    const held = hold(state, 'booster:speed', 2);
    const spent = action(playPickCard(action(plantCard(held, 'booster:strength')), 0, id)).state;
    loadState(spent);
    expect(saveIfChanged(spent)).toBe(true);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state.cardWeek!.hand).toEqual(held.cardWeek!.hand);
    expect(spent.cardWeek!.matchBoosters).toEqual([{ cardId: 'booster:strength', level: 1, playerId: id }]);
    expect(loaded.state.cardWeek!.matchBoosters).toEqual(spent.cardWeek!.matchBoosters);
    loadState(loaded.state);

    const first = kickoff();
    expect(readLiveMatch()?.sheets).toEqual({ home: first.home, away: first.away });
    const original = runMatch(first.home, first.away, first.live);
    clearHeldWeek();
    loadState({ ...loaded.state, cardWeek: { ...loaded.state.cardWeek!, matchBoosters: [] } });
    const replay = kickoff();
    expect({ home: replay.home, away: replay.away }).toEqual({ home: first.home, away: first.away });
    expect(finish(replay)).toEqual(original);
  });

  it('uses the next Open Cup tie, boosts a bench entry and expires an unused boost', async () => {
    const before = await beforeCupRegistration();
    const preview = previewOpenCupEntry(before);
    if (!preview.ok) throw new Error(preview.message);
    const entered = chooseOpenCupEntry(before, { ...preview.preview, choice: 'enter' });
    if (!entered.ok) throw new Error(entered.message);
    loadState(entered.state);
    for (let i = 0; i < 12 && leagueSeasonView(getState())?.next?.instance.definition.name !== 'Open Cup'; i++) {
      advanceWeeks(1);
    }
    const state = getState();
    const next = leagueSeasonView(state)!.next!;
    expect(next.instance.definition.name).toBe('Open Cup');
    if (next.slot! > state.week) advanceWeeks(next.slot! - state.week);
    // Earlier match injuries vary with the opening draw. This case needs exactly
    // one unavailable starter, so clear the earlier knocks before adding depth.
    setState({ squad: getState().squad.map(player => ({ ...player, injuredWeeks: 0, suspendedWeeks: 0 })) });
    const base = getState();
    const bench = base.lineup.bench[0]!;
    const unused = base.lineup.starters.find(p => p && p !== bench)!;
    // A 10-player start has just one bench man, and a suspension would pull him into the nine. Put a slightly
    // better twin of the suspended starter on the bench too, so he steps up and the booster lands on a bench entry.
    const { catalogueId: _catalogueId, ...sub } = base.squad.find(p => p.id === unused)!;
    const twin = { ...sub, id: 'depth-twin', name: 'Depth Twin',
      stats: Object.fromEntries(Object.entries(sub.stats).map(([k, v]) => [k, Math.min(STAT_MAX, (v as number) + 8)])) as unknown as typeof sub.stats };
    setState({ squad: [...base.squad, twin], lineup: { ...base.lineup, bench: [...base.lineup.bench, twin.id] } });
    const current = getState();
    const strength = current.squad.find(p => p.id === bench)!.stats.strength;
    const boosted = action(playPickCard(action(plantCard(current, 'booster:strength')), 0, bench)).state;
    const staged = action(playPickCard(action(plantCard(boosted, 'booster:speed')), 0, unused)).state;
    expect(lineupBoosterLabels(staged).get(bench)).toContain('Open Cup');
    setState({ cardWeek: staged.cardWeek!, squad: staged.squad.map(p => p.id === unused ? { ...p, suspendedWeeks: 2 } : p) });
    const cup = kickoff();
    expect(cup.fixture.id).toBe(next.fixture.id);
    expect(cup.own.bench!.find(p => p.id === bench)?.stats?.strength).toBe(Math.min(STAT_MAX, strength + 10));
    expect([...cup.own.roster!, ...cup.own.bench!].some(p => p.id === unused)).toBe(false);
    finish(cup);
    expect(getState().cardWeek!.matchBoosters).toEqual([]);
    expect(lineupBoosterLabels(getState()).size).toBe(0);
    if (leagueSeasonView(getState())!.next!.slot! > getState().week) {
      advanceWeeks(leagueSeasonView(getState())!.next!.slot! - getState().week);
    }
    const following = kickoff();
    expect(following.fixture.id).not.toBe(next.fixture.id);
    expect(following.own.bench!.find(p => p.id === bench)?.stats?.strength).toBe(strength);
    finish(following);
  }, 30_000);

  it('names and uses a League final when it is the next match', async () => {
    // Ball-watching (engine revision 32) changes this seed's matches; the test is about the final this career reaches, so it plays without it.
    onTestFinished(applyTuning({ ...BEFORE_RUNNING_LINES, 'lapse.on': 0 }));
    const state = await beforeLeagueMatch(573);
    setState({ squad: state.squad.map(p => ({ ...p, injuryRisk: 1, stats: {
      speed: 80, strength: 90, stamina: 90, handling: 90, kicking: 90, footyIQ: 90,
    } })) });
    for (let i = 0; i < 22 && leagueSeasonView(getState())?.next?.stageKind !== 'knockout'; i++) advanceWeeks(1);
    const finals = leagueSeasonView(getState())!.next!;
    expect(finals.instance.definition.format.kind).toBe('league');
    expect(finals.stageKind).toBe('knockout');
    if (finals.slot! > getState().week) advanceWeeks(finals.slot! - getState().week);
    const before = getState();
    const winger = before.lineup.starters[1]!;
    const staged = action(playPickCard(action(plantCard(before, 'booster:speed')), 0, winger)).state;
    const speed = statsAt(before.squad.find(p => p.id === winger)!, 'winger').speed;
    expect(lineupBoosterLabels(staged).get(winger)).toContain(`Speed ${speed} → ${speed + 10} for ${finals.stageLabel}`);
    setState({ cardWeek: staged.cardWeek! });
    const final = kickoff();
    expect(final.fixture.id).toBe(finals.fixture.id);
    expect(final.own.roster!.find(p => p.id === winger)?.stats?.speed).toBe(speed + 10);
    finish(final);
    expect(getState().cardWeek!.matchBoosters).toEqual([]);
  }, 45_000);

  it('loads v46 without redrawing and rejects premature booster shapes and Analyst progress', async () => {
    const bytes = storage();
    const base = await prepareLeagueCareer({ clubName: 'Save test', seed: 874 });
    const analyst = newStaffMember(base, 'analyst', 'Morgan');
    const version = (BOOSTER_CARD_SAVE_VERSION - 1) as typeof base.version;
    const previous = startCardWeek({ ...withoutClubLoop(base), version, staff: [analyst] } as GameState, newCardWeek(874));
    bytes.setItem(slotKey(1), JSON.stringify(previous));
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(asCurrent(previous));
    const face = { kind: 'booster', cardId: 'booster:speed' };
    const [first, ...rest] = previous.cardWeek!.offers;
    const cw = previous.cardWeek!;
    expect(migrateState({ ...previous, cardWeek: { ...cw,
      offers: [{ ...first, cards: [face] }, ...rest] } }).ok).toBe(false);
    expect(migrateState({ ...previous, cardWeek: { ...cw,
      hand: [{ ...face, offered: face, level: 1, gotSeason: 1, gotWeek: 1 }] } }).ok).toBe(false);
    expect(migrateState({ ...previous, cardWeek: { ...cw,
      matchBoosters: [{ cardId: face.cardId, playerId: previous.squad[0]!.id, level: 1 }] } }).ok).toBe(false);
    expect(migrateState({ ...previous, staff: [{ ...analyst, cardSupplyMatches: 1 }] }).ok).toBe(false);
  });
});

describe('unused match boosters', () => {
  function stageSpeed(state: GameState, playerId: string): GameState {
    return action(playPickCard(action(plantCard(state, 'booster:speed')), 0, playerId)).state;
  }

  function playNextWithoutBoost() {
    const next = leagueSeasonView(getState())!.next!;
    if (next.slot! > getState().week) advanceWeeks(next.slot! - getState().week);
    const state = getState();
    const id = state.lineup.starters[1]!;
    const speed = statsAt(state.squad.find(p => p.id === id)!, 'winger').speed;
    const match = kickoff();
    expect(match.fixture.id).toBe(next.fixture.id);
    expect(match.own.roster!.find(p => p.id === id)?.stats?.speed).toBe(speed);
    finish(match);
  }

  it('clears a stranded booster at season close and leaves the new season opener unboosted', async () => {
    // Revision 41's bigger tank and second wind leave the boosted winger injured for the next season's opener,
    // off the sheet this test reads; the test is about the booster, so the season plays on the old gas.
    onTestFinished(applyTuning({ 'gas.tankBase': 0.5, 'gas.breakRefill': 0, 'dhCover.on': 0 }));
    const state = await beforeLeagueMatch();
    const boosters = stageSpeed(state, state.lineup.starters[1]!).cardWeek!.matchBoosters!;
    expect(boosters).toHaveLength(1);
    const last = state.competitions!.calendar!.slots.length;
    advanceWeeks(last - state.week);
    expect(getState().week).toBe(last);
    expect(leagueSeasonView(getState())!.next).toBeUndefined();
    // Simulate a saved, unused boost whose match is already gone by season close.
    setState({ cardWeek: { ...getState().cardWeek!, matchBoosters: boosters } });
    advanceWeek();
    const closed = getState();
    expect(closed.competitions!.leagueCareer!.phase).toBe('next-season-choice');
    expect(closed.cardWeek!.matchBoosters).toEqual([]);

    const preview = previewLeagueEntry(closed, leagueSeasonView(closed)!.division.id);
    if (!preview.ok) throw new Error(preview.message);
    const started = acceptLeagueEntry(closed, preview.preview);
    if (!started.ok) throw new Error(started.message);
    loadState(started.state);
    expect(getState().season).toBe(state.season + 1);
    expect(getState().cardWeek!.matchBoosters).toEqual([]);
    playNextWithoutBoost();
  }, 45_000);

  it('spends the booster on an Open Cup withdrawal and leaves the next match unboosted', async () => {
    const before = await beforeCupRegistration();
    const preview = previewOpenCupEntry(before);
    if (!preview.ok) throw new Error(preview.message);
    const entered = chooseOpenCupEntry(before, { ...preview.preview, choice: 'enter' });
    if (!entered.ok) throw new Error(entered.message);
    loadState(entered.state);
    for (let i = 0; i < 12 && leagueSeasonView(getState())?.next?.instance.definition.name !== 'Open Cup'; i++) advanceWeeks(1);
    const tie = leagueSeasonView(getState())!.next!;
    expect(tie.instance.definition.name).toBe('Open Cup');
    if (tie.slot! > getState().week) advanceWeeks(tie.slot! - getState().week);
    const state = getState();
    const staged = stageSpeed(state, state.lineup.starters[1]!);
    const withdrawal = previewOpenCupEntry(staged);
    if (!withdrawal.ok) throw new Error(withdrawal.message);
    const requested = requestOpenCupWithdrawal(staged, withdrawal.preview);
    if (!requested.ok) throw new Error(requested.message);
    loadState(requested.state);

    advanceWeek();
    expect(weekHeld()).toBe(false);
    expect(getState().competitions!.openCupEntry!.current.withdrawal!.fulfilled).toMatchObject({
      fixtureId: tie.fixture.id, result: { decider: 'forfeit' },
    });
    expect(getState().cardWeek!.matchBoosters).toEqual([]);
    playNextWithoutBoost();
  }, 30_000);

  it('spends the booster on a matchday forfeit and leaves the next match unboosted', async () => {
    const state = await beforeLeagueMatch();
    const fixture = leagueSeasonView(state)!.next!.fixture;
    const staged = stageSpeed(state, state.lineup.starters[1]!);
    loadState({ ...staged, squad: staged.squad.map(p => ({ ...p, injuredWeeks: 2 })) });

    advanceWeek();
    expect(weekHeld()).toBe(false);
    expect(leagueSeasonView(getState())!.fixtures.find(f => f.fixture.id === fixture.id)?.decider).toBe('forfeit');
    expect(getState().cardWeek!.matchBoosters).toEqual([]);
    setState({ squad: getState().squad.map(p => ({ ...p, injuredWeeks: 0 })) });
    playNextWithoutBoost();
  });

  it('clears the booster when calendar recovery removes its fixture without a result', async () => {
    const state = await beforeLeagueMatch();
    const target = leagueSeasonView(state)!.next!;
    const staged = stageSpeed(state, state.lineup.starters[1]!);
    __blockCalendarResults(true);
    try {
      const settled = settleStructuralCalendar(staged, staged.week);
      const removed = settled.competitions!.instances.find(i => i.id === target.instance.id)?.fixtures.find(f => f.id === target.fixture.id);
      expect(removed?.status).toBe('cancelled');
      expect(removed?.result).toBeUndefined();
      expect(settled.cardWeek!.matchBoosters).toEqual([]);
    } finally {
      __blockCalendarResults(false);
    }
  });
});

// Pin the unboosted match and rival sheet for each version-one canonical opening.
it.each([577, 911])('matches the canonical opening snapshots without Card Week and for a rival sheet (seed %i)', async seed => {
  await beforeLeagueMatch(seed, false);
  const plain = kickoff();
  const result = finish(plain);
  // The club loop and decision track are outside the pinned version's gameplay.
  const { version: _version, clubLoop: _clubLoop, miniMissions: _track, ...career } = getState();
  const { spendPointsMyself: _explicitLegacyPolicy, ...legacySettings } = career.settings;
  // Reconstruct the old name-keyed award and event shape for the historical snapshot.
  const tally = career.potmTally;
  const counts = { ...tally?.counts };
  for (const { name, count } of Object.values(tally?.byPlayer ?? {})) counts[name] = (counts[name] ?? 0) + count;
  const legacyCareer = { ...career, settings: legacySettings,
    ...(tally ? { potmTally: { season: tally.season, counts } } : {}),
  };
  const events = result.events.map(({ playerId: _actorId, ...event }) => event);
  const legacyMatch = { home: plain.home, away: plain.away, live: plain.live, result: { ...result, events } };
  // Revision 37 combines the on-field separation fix with projected runs and early fullback cover.
  // Revision 41's bigger tank and line-break second wind change both careers and their opening matches.
  // Revision 43 changes both again through goal-line defence.
  // Revision 46 (quick play-the-ball edge, #1630) changes both again (was the revision 43 / BIFF snapshots).
  // Revision 45's rival Gold stars (#1584) change the careers; the opening matches are unchanged.
  // Revision 48 (dummy-half cover, #1762) changes both careers and their opening matches.
  // Revision 50 (morale on match day) changes both: his sheet carries morale and its ratings are ability alone.
  // Revision 51 (kick-off and drop-out chase) changes both careers and their opening matches.
  expect({ career: gameplayDigest(legacyCareer), match: gameplayDigest(legacyMatch) }).toMatchSnapshot('no cards');

  clearMatch();
  const state = await beforeLeagueMatch(seed);
  const ordinary = kickoff();
  expect(gameplayDigest(ordinary.rival)).toMatchSnapshot('rival');
  finish(ordinary);

  clearMatch();
  await beforeLeagueMatch(seed);
  const current = getState();
  const winger = current.lineup.starters[1]!;
  setState({ cardWeek: { ...current.cardWeek!, matchBoosters: [{ cardId: 'booster:speed', playerId: winger, level: 3 }] } });
  const boosted = kickoff();
  expect(gameplayDigest(boosted.rival)).toBe(gameplayDigest(ordinary.rival));
  expect(boosted.live.seed).toBe(ordinary.live.seed);
  expect(boosted.own).not.toEqual(ordinary.own);
  finish(boosted);
  expect(state.squad.find(p => p.id === winger)!.stats.speed).toBe(getState().squad.find(p => p.id === winger)!.stats.speed);
}, 30_000);
