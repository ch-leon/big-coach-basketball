import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportRecoverySaves, exportSave, importSave, installImportedSave, loadSlot, migrateState, MIGRATIONS } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { createNewGame, getState, loadState, newCardWeek, resetForNewSeason, SAVE_VERSION, setState, type GameState, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { MINI_MISSIONS, miniMissionRunKey, miniMissionTickKey, type MiniMissionLogEntry, type MiniMissionTerms, type MiniMissionsState } from '../../src/data/miniMissions';
import { validMiniMissions } from '../../src/systems/miniMissions/validation';
import { curfewDecision } from '../../src/systems/miniMissions/curfew';
import { cardById } from '../../src/data/events';
import { releasedState, signPlayer } from '../../src/systems/freeagency';
import { asOldSave, registerAllSystems } from '../../src/qa/soak';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { commitLineup, placeAt } from '../../src/systems/lineup';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { withoutMiniMissions } from '../helpers/clubLoop';
import { draw as drawProp, accept as signProp } from '../helpers/miniMissionConversion';
import { finisherSquad } from '../helpers/miniMissionMentoring';
import { bytes, clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const empty = (season = 1): MiniMissionsState => ({
  season, offered: [], lastOfferedAt: null, eligibleDrawsPassed: 0, sheets: [],
  invitation: null, active: null, results: [], choices: [],
});

const person = ({ id, name }: Player) => ({ id, name });
const now = (s: GameState) => s.competitions!.calendar!.elapsedIntervals;
const division = (s: GameState) => s.competitions!.instances.find(i => i.id === s.competitions!.leagueCareer!.accepted!.quote.definitionInstanceId)!;
const games = (s: GameState) => division(s).fixtures.filter(f => f.status === 'completed' &&
  (f.homeId === s.clubId || f.awayId === s.clubId)).sort((a, b) => a.slot! - b.slot!);

// Real settled fixtures and player IDs. Two forwards deliberately share a name.
let sample: GameState;
async function career(): Promise<GameState> {
  if (!sample) {
    await leagueCareer(51); // Rhys Bootle rolls a breakthrough in this career.
    const rhys = getState().squad.find(p => p.catalogueId === 'v1-local-157')!;
    commitLineup(placeAt(getState().lineup, {kind:'bench', index:0}, rhys.id));
    // Play two qualifying games and two later games without drawing a story.
    const cooldowns = Object.fromEntries(Object.keys(MINI_MISSIONS).map(kind => [kind, 10]));
    setState({ eventDeck: { ...getState().eventDeck, cooldowns } });
    for (let i = 0; i < 9; i++) playSlot();
    sample = clone(getState());
    sample.eventDeck.pending = [];
    for (const p of sample.squad.filter(p => p.position === 'prop' || p.position === 'second-row')) p.name = 'Ezra Goalby';
    expect(games(sample).map(f => f.slot)).toEqual([5, 6, 8, 9]);
    expect(migrateState(sample)).toMatchObject({ ok: true });
  }
  return clone(sample);
}

function terms(s: GameState, offeredAt = now(s)): MiniMissionTerms {
  const ezra = s.squad.find(p => p.catalogueId === 'v1-local-157');
  const incumbent = s.squad.find(p => p.id === s.lineup.starters[7]);
  const week = offeredAt - s.competitions!.leagueCareer!.accepted!.startInterval;
  const eventId = `unhappyTalk-s${s.season}w${week}`;
  return { ruleVersion: 1, kind: 'unhappyTalk', clubId: s.clubId, season: s.season,
    eventId, runKey: JSON.stringify([s.season, s.clubId, eventId]), cost: 0,
    people: [person(ezra!), person(incumbent!)], profile: 'forwards', slot: 7 };
}

// An early training offer needs no previous League sheets. Preserve an
// unresolved curfew choice for the separate slot and ordering tests.
function lesson(s: GameState, week: number): MiniMissionTerms {
  const keep = s.miniMissions.choices.find(c => c.kind === 'curfew')?.playerId;
  const players = s.squad.filter(p => p.id !== keep);
  const [teacher,pupil] = finisherSquad({...s,squad:players});
  s.squad = s.squad.map(p => p.id === teacher.id ? teacher : p.id === pupil.id ? pupil : p);
  const eventId = `veteranMentor-s${s.season}w${week}`;
  return { ruleVersion: 1, kind: 'veteranMentor', clubId: s.clubId, season: s.season, eventId,
    runKey: miniMissionRunKey(s.season, s.clubId, eventId), cost: 3000, people: [person(teacher),person(pupil)],
    skill:'finisher', teacherLevel:2 };
}

function invite(s: GameState, t = terms(s)): GameState {
  const offeredAt = now(s);
  s.eventDeck.pending = [{ id: t.eventId, cardId: t.kind, season: s.season, week: s.week - 1,
    expiresAt: offeredAt + 2, subjectId: t.people[0]!.id, subjectName: t.people[0]!.name }];
  s.miniMissions = { ...empty(s.season), sheets: s.miniMissions.sheets, results: s.miniMissions.results,
    offered: [t.kind], lastOfferedAt: offeredAt, invitation: { terms: t, offeredAt } };
  return s;
}

function sheets(s: GameState, fixtures: ReturnType<typeof games>) {
  const start = s.competitions!.leagueCareer!.accepted!.startInterval;
  return fixtures.map(f => ({ slot: start + f.slot!, competitionId: f.competitionId, fixtureId: f.id,
    starters: [...s.lineup.starters], bench: [...s.lineup.bench], captain: s.lineup.starters[0]! }));
}

function started(s: GameState): GameState {
  const [first, second] = games(s).slice(-2);
  const acceptedAt = first!.slot! - 1;
  const t = terms(s, acceptedAt);
  s.miniMissions = { ...empty(), offered: [t.kind], lastOfferedAt: acceptedAt,
    sheets: s.miniMissions.sheets,
    active: { terms: t, acceptedAt, phase: 'active', won: 1, used: 2,
      log: [first!, second!].map((f, i) => ({ slot: f.slot!, key: JSON.stringify([t.runKey, f.competitionId, f.id]),
        proof: i ? 'miss' : 'start', reason: i ? 'Bench' : 'Started at prop' })) } };
  return s;
}

function earned(s: GameState): GameState {
  const eventId = 'missedCurfew-s1w5';
  const runKey = JSON.stringify([s.season, s.clubId, eventId]);
  const [bench,start] = s.miniMissions.sheets;
  const slot = start.starters.findIndex((id,i) => !!id && i !== 7 && id !== bench.captain && bench.starters[i] === id);
  const player = s.squad.find(p => p.id === start.starters[slot])!;
  player.age = 20;
  player.traits = [{id:'hothead',level:2}];
  const subject = person(player);
  const cover = s.squad.find(p => p.id === bench.bench[0])!;
  bench.starters[slot] = cover.id;
  bench.bench[0] = player.id;
  const t: MiniMissionTerms = { ruleVersion: 1, kind: 'missedCurfew', clubId: s.clubId, season: s.season,
    eventId, runKey, cost: 0, people: [subject], from: 'hothead', to: 'brickWall', level: 2 };
  const proofs = ['out', 'bench', 'start'] as const;
  const log: MiniMissionLogEntry[] = games(s).slice(-3).map((f, i) => ({ slot: f.slot!, key: JSON.stringify([runKey, f.competitionId, f.id]),
    proof: proofs[i]!, reason: proofs[i]! }));
  log.splice(1,0,{slot:7,key:miniMissionTickKey(runKey,s.season,7),proof:'pause',reason:'Bye'});
  const acceptedAt = log[0]!.slot - 1;
  s.miniMissions = { ...empty(), offered: [t.kind], lastOfferedAt: acceptedAt, sheets: s.miniMissions.sheets,
    results: [curfewDecision({ terms:t, acceptedAt, phase:'complete', won:3, used:3, log, closedAt:now(s), reason:'', reviewed:false,
      curfew:{incidentId:eventId,ruling:'ban',servedAt:log[0].slot,slot,replacement:{...person(cover),tries:0,tackles:0,lineBreaks:0}} },'pending')],
    choices: [{ kind: 'curfew', runKey, playerId: subject.id, expiresAt: now(s) + 1 }] };
  return s;
}

function clinic(s: GameState): GameState {
  s.cardWeek = { ...newCardWeek(16), starterLeft: 0 };
  const eventId = 'councilClinics-s1w5';
  const runKey = JSON.stringify([s.season, s.clubId, eventId]);
  const t: MiniMissionTerms = { ruleVersion: 1, kind: 'councilClinics', clubId: s.clubId, season: s.season,
    eventId, runKey, cost: 0, people: [person(s.squad[0]!), person(s.squad[1]!)], position: 'prop',
    prospects: [{ id: 'junior-1', name: 'Toby' }, { id: 'junior-2', name: 'Harvey' }] };
  const log = [7, 8].map(slot => ({ slot, key: JSON.stringify([runKey, s.season, slot]), proof: 'clinic' as const, reason: 'Visited' }));
  s.miniMissions = { ...empty(), offered: [t.kind], lastOfferedAt: 5,
    results: [{ terms: t, acceptedAt: 6, phase: 'complete', won: 2, used: 2, log, closedAt: 8, reason: 'Visited', reviewed: false }],
    choices: [{ kind: 'junior', runKey, picksLeft: 2 }] };
  return s;
}

// Rewrite every derived key together, isolating the decision's own identity.
function rekey(s: GameState, eventId: string) {
  const m = s.miniMissions;
  const t = (m.invitation ?? m.active ?? m.results[0]!).terms;
  t.eventId = eventId;
  t.runKey = miniMissionRunKey(t.season, t.clubId, eventId);
  if (m.invitation) s.eventDeck.pending[0]!.id = eventId;
  for (const row of (m.active ?? m.results[0])?.log ?? []) {
    const [, ...parts] = JSON.parse(row.key);
    row.key = JSON.stringify([t.runKey, ...parts]);
  }
  for (const choice of m.choices) choice.runKey = t.runKey;
}

function leagueFixture(name: 'week-19' | 'next-season-choice') {
  const raw = JSON.parse(readFileSync(new URL(`../fixtures/saves/league-career/v32-au-${name}.json`, import.meta.url), 'utf8'));
  const migrated = migrateState(raw);
  if (!migrated.ok) throw Error(migrated.message);
  return migrated.state;
}

function roundTrip(s: GameState) {
  const text = exportSave(s);
  const imported = importSave(text);
  if (!imported.ok) throw Error(imported.message);
  expect(imported.state).toEqual(s);
  const installed = installImportedSave(text, 2);
  if (!installed.ok) throw Error(installed.message);
  const loaded = loadSlot(2);
  if (loaded.status !== 'ok') throw Error(JSON.stringify(loaded));
  expect(loaded.state).toEqual(s);
}

describe('mini mission save boundary (#1353)', () => {
  it('writes v64 with a fresh track on new careers and resets its season on a Classic rollover', async () => {
    expect(createNewGame('New', 14).miniMissions).toEqual(empty());
    resetForNewSeason();
    expect(getState().miniMissions).toEqual(empty(2));
    const played = await career();
    expect(played.miniMissions.sheets.map(sheet => sheet.fixtureId)).toEqual(games(played).slice(-2).map(f => f.id));
    expect({ ...played.miniMissions, sheets: [] }).toEqual(empty());
    expect(SAVE_VERSION).toBe(65);
    expect(MIGRATIONS.find(m => m.from === 62)?.to).toBe(63);
    expect(MIGRATIONS.find(m => m.from === 63)?.to).toBe(64);
    expect(MIGRATIONS.find(m => m.from === 64)?.to).toBe(65);
  });

  it.each([62, 63])('migrates a v%i League decision without inventing an invitation or reconstructing past starts', async version => {
    const current = invite(await career());
    const { miniMissions: _track, ...prior } = current;
    const raw = JSON.stringify({ ...withoutMiniMissions(current), version });
    const installed = installImportedSave(raw, 2);
    if (!installed.ok) throw Error(installed.message);
    expect(installed.state).toEqual({ ...prior, version: 65, miniMissions: empty() });
    expect(exportRecoverySaves(2)).toContain(raw);
    roundTrip(installed.state);
  });

  it.each([62, 63])('migrates a non-League v%i save through the general path', version => {
    const prior = withoutMiniMissions(createNewGame('Old', 10));
    const old = { ...prior, season: 4, version };
    const bytes = JSON.stringify(old);
    expect(migrateState(old)).toMatchObject({ ok: true, state: { version: 65, miniMissions: empty(4) } });
    expect(JSON.stringify(old)).toBe(bytes);
  });

  it.each([62, 63])('keeps v%i QA fixtures free of the new marker', version => {
    const old = asOldSave(createNewGame('QA', 16), version);
    expect(old).not.toHaveProperty('miniMissions');
    expect(migrateState(old)).toMatchObject({ ok: true, state: { miniMissions: empty() } });
  });

  it('starts the next year cleanly after an old League close and retains only its result history', async () => {
    const closed = leagueFixture('next-season-choice');
    expect(closed.miniMissions).toEqual(empty(closed.season));
    // The migrated roster has no eligible discovery. Use its own players for
    // both the old result and the next year's first offer.
    const t = lesson(closed, 8);
    closed.miniMissions = { ...empty(), offered: [t.kind], lastOfferedAt: 8,
      results: [{ terms: t, acceptedAt: 8, closedAt: 9, phase: 'ended', won: 0, used: 0, log: [], reason: 'Abandoned', reviewed: false }] };
    const picked = previewLeagueEntry(closed, closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!picked.ok) throw Error(picked.message);
    const next = acceptLeagueEntry(closed, picked.preview);
    if (!next.ok) throw Error(next.message);
    expect(next.state.miniMissions).toEqual({ ...empty(2), results: closed.miniMissions.results });
    roundTrip(next.state);
    const forged = clone(next.state);
    rekey(forged, 'veteranMentor-s1w10');
    expect(validateInput({ ...forged }, SAVE_VERSION)).toMatch(/mini missions/);

    loadState(next.state);
    registerAllSystems();
    playSlot();
    const nextWeek = clone(getState());
    const firstDraw = invite(nextWeek, lesson(nextWeek, 1));
    expect(firstDraw.miniMissions.invitation).toMatchObject({ offeredAt: now(closed) + 1, terms: { eventId: 'veteranMentor-s2w1' } });
    roundTrip(firstDraw);
  });

  it('keeps the original v37 Card Week hand and gives it an empty track', () => {
    const raw = JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/saves/v37-card-week-after-starters.json.gz', import.meta.url))).toString());
    const migrated = migrateState(raw);
    if (!migrated.ok) throw Error(migrated.message);
    expect(migrated.state.cardWeek!.hand).toEqual(raw.cardWeek.hand);
    expect(migrated.state.miniMissions).toEqual(empty(raw.season));
    roundTrip(migrated.state);
  });

  it('round-trips a pending Ezra decision, keeping the two names separate by ID', async () => {
    const s = invite(await career());
    const [a, b] = s.miniMissions.invitation!.terms.people;
    expect(a!.name).toBe(b!.name);
    expect(a!.id).not.toBe(b!.id);
    roundTrip(s);
  });

  it('round-trips an accepted run and two ordered sheets after its decision has gone', async () => {
    roundTrip(started(await career()));
  });

  it('keeps the original formation slots when a short nine leaves a hole', async () => {
    const s = started(await career());
    s.miniMissions.sheets[0]!.starters[2] = null;
    roundTrip(s);
  });

  it.each(['week-19', 'next-season-choice'] as const)('requires only the latest played regular sheets after migration at %s', name => {
    const s = leagueFixture(name);
    const fixtures = games(s).filter(f => f.stageId === 'regular');
    for (const recent of [[], fixtures.slice(-1), fixtures.slice(-2)]) {
      s.miniMissions.sheets = sheets(s, recent);
      roundTrip(s);
    }
    for (const stale of [fixtures.slice(0, 2), fixtures.slice(-2, -1), [fixtures[0]!, fixtures[fixtures.length - 1]!]]) {
      s.miniMissions.sheets = sheets(s, stale);
      expect(validateInput({ ...s }, SAVE_VERSION)).toMatch(/mini missions/);
    }
  });

  it('rejects a first-time week 19 signing on the sheets for weeks 17 and 18', () => {
    const s = leagueFixture('week-19');
    s.miniMissions.sheets = sheets(s, games(s).slice(-2));
    loadState(s);
    const id = 'career-person:1';
    expect(signPlayer(getState(), id).ok).toBe(true);
    const signed = clone(getState());
    roundTrip(signed);
    for (const sheet of signed.miniMissions.sheets) sheet.starters[5] = id;
    expect(validateInput({ ...signed }, SAVE_VERSION)).toMatch(/mini missions/);
    expect(migrateState(signed).ok).toBe(false);
  });

  it('includes the week a player left but excludes later fixtures', () => {
    const s = leagueFixture('week-19');
    s.miniMissions.sheets = sheets(s, games(s).slice(-2));
    const departed = releasedState(s, s.lineup.starters[5]!);
    if (!('state' in departed)) throw Error('Release refused');
    departed.released.clubHistory!.spells[0]!.end = { season: 1, week: 17 };
    expect(validMiniMissions(departed.state)).toBe(false);
    departed.state.miniMissions.sheets[1]!.starters[5] = null;
    expect(validMiniMissions(departed.state)).toBe(true);
  });

  it('does not displace a played sheet for a subsequent forfeit', () => {
    const s = leagueFixture('week-19');
    const fixtures = games(s);
    fixtures[fixtures.length - 1]!.result!.decider = 'forfeit';
    s.miniMissions.sheets = sheets(s, fixtures.slice(-3, -1));
    expect(validMiniMissions(s)).toBe(true);
    s.miniMissions.sheets = sheets(s, fixtures.slice(-2));
    expect(validMiniMissions(s)).toBe(false);
  });

  it.each([1, 5])('rejects a Week %i discovery even after both saved sheets postdate the offer', async week => {
    const s = started(await career());
    rekey(s, `unhappyTalk-s1w${week}`);
    s.miniMissions.lastOfferedAt = week;
    s.miniMissions.active!.acceptedAt = week + 1;
    expect(validMiniMissions(s)).toBe(false);
    expect(migrateState(s).ok).toBe(false);
  });

  it('allows a discovery on the second regular game only if both games were played', async () => {
    const s = started(await career());
    rekey(s, 'unhappyTalk-s1w6');
    s.miniMissions.lastOfferedAt = 6;
    expect(validMiniMissions(s)).toBe(true);
    games(s)[0]!.result!.decider = 'forfeit';
    expect(validMiniMissions(s)).toBe(false);
  });

  it('allows the second answer date with a later sheet on file', async () => {
    const s = invite(await career());
    const e = s.eventDeck.pending[0]!;
    e.week--;
    e.expiresAt--;
    s.miniMissions.lastOfferedAt = --s.miniMissions.invitation!.offeredAt;
    rekey(s, 'unhappyTalk-s1w8');
    roundTrip(s);
  });

  it('allows the second answer date on a week-one decision before any League games', async () => {
    await leagueCareer(51);
    playSlot();
    playSlot();
    const s = clone(getState());
    const t = lesson(s, 1);
    s.miniMissions = { ...s.miniMissions, offered: [t.kind], lastOfferedAt: 1,
      active: { terms: t, acceptedAt: 2, phase: 'active', won: 0, used: 0, log: [] } };
    expect(s.miniMissions.sheets).toEqual([]);
    roundTrip(s);
  });

  it('keeps a completed run with an unclaimed, timed curfew choice', async () => {
    roundTrip(earned(await career()));
  });

  it('keeps curfew history after the player leaves once the choice has cleared', async () => {
    const s = earned(await career());
    const departed = releasedState(s, s.miniMissions.results[0]!.terms.people[0]!.id);
    if (!('state' in departed)) throw Error('Release refused');
    expect(departed.state.miniMissions.choices).toEqual([]);
    const stale = { ...departed.state, miniMissions: { ...departed.state.miniMissions, choices: s.miniMissions.choices } };
    expect(validateInput(stale, SAVE_VERSION)).toMatch(/mini missions/);
    roundTrip(departed.state);
  });

  it('frees the slot for another invitation without consuming the earned choice', async () => {
    const s = earned(await career());
    // His bench game displaced the young reserve who normally draws a discovery.
    const t = lesson(s,now(s));
    const pending = invite(clone(s),t);
    s.eventDeck = pending.eventDeck;
    s.miniMissions = { ...pending.miniMissions, offered: ['missedCurfew', 'veteranMentor'],
      results: s.miniMissions.results, choices: s.miniMissions.choices };
    roundTrip(s);
  });

  it('orders completed stories by offer, allowing a new decline on the closing date', async () => {
    const s = earned(await career());
    const m = s.miniMissions;
    m.results.push({ terms: lesson(s, 1), acceptedAt: 1, closedAt: 2, phase: 'ended', won: 0, used: 0,
      log: [], reason: 'Abandoned', reviewed: true });
    m.offered = ['veteranMentor', 'missedCurfew', 'homesick'];
    m.lastOfferedAt = now(s);
    roundTrip(s);
    m.offered = ['missedCurfew', 'veteranMentor', 'homesick'];
    expect(validateInput({ ...s }, SAVE_VERSION)).toMatch(/mini missions/);
  });

  it('keeps two named junior options outside the Card Week hand with a pick countdown', async () => {
    roundTrip(clinic(await career()));
  });

  it('retains earned junior choices when a listed face becomes unavailable', async () => {
    const s = clinic(await career());
    const t = s.miniMissions.results[0]!.terms;
    if (t.kind !== 'councilClinics') throw Error('Expected clinic');
    t.prospects[0] = person(s.squad[2]!);
    roundTrip(s);
  });

  it('keeps name snapshots for a departed player without requiring current squad membership', async () => {
    const s = started(await career());
    const m = s.miniMissions;
    const active = m.active!;
    const departed = releasedState(s, active.terms.people[0]!.id);
    if (!('state' in departed)) throw Error('Release refused');
    m.active = null;
    m.results = [{ ...active, phase: 'ended', closedAt: now(s), reason: 'Ezra left', reviewed: true }];
    roundTrip(departed.state);
  });

  it('requires an actual signing and only the agreed fields for the prop story', async () => {
    await drawProp();
    const s = signProp();
    expect(validateInput({...s}, SAVE_VERSION)).toBeNull();
    Object.assign(s.miniMissions.active!.terms, {profile:'forwards'});
    expect(validateInput({...s}, SAVE_VERSION)).toMatch(/mini missions/);
  });

  it('recognises each original source and only the fields belonging to its own story', async () => {
    const s = await career();
    s.squad = finisherSquad(s);
    const [a, b] = s.squad.map(person);
    const vote = { reserveId: a!.id, starterId: b!.id, slot: 8 };
    const header = { ruleVersion: 1 as const, clubId: s.clubId, season: s.season, cost: 0, eventId: '', runKey: '' };
    const cases: MiniMissionTerms[] = [
      { ...header, kind: 'veteranMentor', people: [a!, b!], skill: 'finisher', teacherLevel: 2, cost: 3000 },
      { ...header, kind: 'preseasonCamp', people: [a!, b!], slots: [7, 8], cost: 7000 },
      { ...header, kind: 'tvFeature', people: [a!, b!], votes: [vote, vote, vote] },
      { ...header, kind: 'homesick', people: [a!, b!], cost: 2000 },
      { ...header, kind: 'stormDamage', people: [a!], cost: 3000 },
      { ...header, kind: 'captainFuming', people: [a!] },
    ];
    expect(Object.keys(MINI_MISSIONS).sort()).toEqual([...cases.map(t => t.kind), 'unhappyTalk', 'rivalUnsettled', 'missedCurfew', 'specialistCoach', 'councilClinics'].sort());
    for (const id of Object.keys(MINI_MISSIONS)) expect(cardById(id)?.id).toBe(id);
    for (const t of cases) {
      t.eventId = `${t.kind}-s1w8`;
      t.runKey = miniMissionRunKey(s.season, s.clubId, t.eventId);
      s.miniMissions = { ...empty(), offered: [t.kind], lastOfferedAt: 8,
        active: { terms: t, acceptedAt: 8, phase: 'active', won: 0, used: 0, log: [] } };
      expect(validateInput({ ...s }, SAVE_VERSION), t.kind).toBeNull();
      Object.assign(t, { profile: 'forwards' });
      expect(validateInput({ ...s }, SAVE_VERSION), t.kind).toMatch(/mini missions/);
    }
  });

  it('rejects a foreign invitation and a duplicate run on load and import while retaining both originals', async () => {
    const saved = exportSave(await career());
    bytes.set(slotKey(1), saved);
    const bad = invite(await career());
    bad.eventDeck.pending = [];
    const duplicate = earned(await career());
    duplicate.miniMissions.results.push(duplicate.miniMissions.results[0]!);
    for (const invalid of [bad, duplicate]) {
      const raw = JSON.stringify(invalid);
      expect(installImportedSave(raw, 1).ok).toBe(false);
      bytes.set(slotKey(2), raw);
      expect(loadSlot(2).status).toBe('corrupt');
      expect(bytes.get(slotKey(2))).toBe(raw);
      expect(bytes.get(slotKey(1))).toBe(saved);
    }
  });

  it.each([62, 63])('refuses a future field under a v%i stamp on both paths without touching the input or destination', async version => {
    const s = invite(await career());
    const kept = exportSave(s);
    bytes.set(slotKey(1), kept);
    for (const state of [s, createNewGame('Classic', 12)]) {
      const forged = { ...state, version, clubLoop: { ...withoutMiniMissions({ clubLoop: state.clubLoop }).clubLoop } };
      const original = JSON.stringify(forged);
      expect(validateInput(forged, version)).toMatch(/mini missions/);
      expect(migrateState(forged)).toMatchObject({ ok: false, reason: 'corrupt' });
      expect(installImportedSave(original, 1).ok).toBe(false);
      bytes.set(slotKey(2), original);
      expect(loadSlot(2).status).toBe('corrupt');
      expect(bytes.get(slotKey(2))).toBe(original);
      expect(bytes.get(slotKey(1))).toBe(kept);
    }
  });
});

describe('rejects inconsistent v64 records', () => {
  it('requires the entire branch and reserves non-empty records for League careers', async () => {
    const { miniMissions: _track, ...s } = await career();
    expect(migrateState(s)).toMatchObject({ ok: false, reason: 'corrupt' });
    const classic = createNewGame('Classic', 4);
    expect(migrateState({ ...classic, miniMissions: { ...empty(), eligibleDrawsPassed: 1 } }).ok).toBe(false);
  });

  const cases: [string, (s: GameState) => GameState, (s: GameState, m: MiniMissionsState) => void][] = [
    ['a third eligible draw', invite, (_, m) => { m.eligibleDrawsPassed = 3; }],
    ['a forged run key', invite, (_, m) => { m.invitation!.terms.runKey = 'fake'; }],
    ['a missing field', invite, (_, m) => { Reflect.deleteProperty(m, 'sheets'); }],
    ['a foreign event', invite, s => { s.eventDeck.pending[0]!.id = 'elsewhere'; }],
    ['an invitation with another source in every key', invite, s => rekey(s, 'homesick-s1w18')],
    ['an accepted decision with another source in every key', started, s => rekey(s, 'homesick-s1w7')],
    ['an accepted decision from a later season', started, s => rekey(s, 'unhappyTalk-s2w7')],
    ['a non-canonical week', started, s => rekey(s, 'unhappyTalk-s1w07')],
    ['an event after its acceptance', started, s => rekey(s, 'unhappyTalk-s1w8')],
    ['an acceptance after the answer window', earned, (s, m) => { rekey(s, 'missedCurfew-s1w3'); m.lastOfferedAt = 3; }],
    ['a decision before week one', started, (s, m) => {
      rekey(s, 'unhappyTalk-s1w0');
      m.lastOfferedAt = m.active!.acceptedAt = 0;
    }],
    ['a mismatched pending week', invite, s => { s.eventDeck.pending[0]!.week--; }],
    ['a mismatched offer slot', invite, (_, m) => { m.lastOfferedAt = --m.invitation!.offeredAt; }],
    ['a mismatched answer deadline', invite, s => { s.eventDeck.pending[0]!.expiresAt++; }],
    ['an offer before any completed week', invite, (s, m) => { s.eventDeck.pending = []; m.invitation = null; m.lastOfferedAt = 0; }],
    ['a different source', invite, s => { s.eventDeck.pending[0]!.cardId = 'homesick'; }],
    ['a same-name substitute subject', invite, (s, m) => { s.eventDeck.pending[0]!.subjectId = m.invitation!.terms.people[1]!.id; }],
    ['a lapsed decision', invite, s => { s.eventDeck.pending[0]!.expiresAt = now(s); }],
    ['two matching decisions', invite, s => { s.eventDeck.pending.push(s.eventDeck.pending[0]!); }],
    ['a foreign club', invite, (_, m) => { m.invitation!.terms.clubId = 'other'; }],
    ['a future season', invite, (_, m) => { m.season++; }],
    ['a repeated variant', invite, (_, m) => { m.offered.push('unhappyTalk'); }],
    ['a Card Week offer in League', invite, (_, m) => { m.offered.push('councilClinics'); }],
    ['a future offer', invite, (_, m) => { m.lastOfferedAt!++; }],
    ['an invalid variant', invite, (_, m) => { Object.assign(m.invitation!.terms, { kind: 'constructor' }); }],
    ['an unknown profile', invite, (_, m) => { Object.assign(m.invitation!.terms, { profile: 'other' }); }],
    ['a replayed decision', started, (s, m) => { s.eventDeck.pending = invite(clone(s)).eventDeck.pending; s.eventDeck.pending[0]!.id = m.active!.terms.eventId; }],
    ['a second active invitation', started, (s, m) => { m.invitation = invite(clone(s)).miniMissions.invitation; }],
    ['an impossible count', started, (_, m) => { m.active!.won = 3; }],
    ['a fractional counter', started, (_, m) => { m.active!.used = 1.5; }],
    ['an unknown phase', started, (_, m) => { Object.assign(m.active!, { phase: 'ready' }); }],
    ['an invalid role profile for the subject', started, (_, m) => { Object.assign(m.active!.terms, { profile: 'halves' }); }],
    ['a non-finite fee', started, (_, m) => { m.active!.terms.cost = Infinity; }],
    ['a negative cost', started, (_, m) => { m.active!.terms.cost = -1; }],
    ['a non-finite count', started, (_, m) => { m.active!.won = Infinity; }],
    ['a repeated participant', started, (_, m) => { m.active!.terms.people[1] = m.active!.terms.people[0]!; }],
    ['a missing participant', started, (_, m) => { m.active!.terms.people[0]!.id = 'gone'; }],
    ['an unsupported rule version', started, (_, m) => { Object.assign(m.active!.terms, { ruleVersion: 2 }); }],
    ['a duplicated fact', started, (_, m) => { m.active!.log[1]!.key = m.active!.log[0]!.key; }],
    ['an unrelated proof', started, (_, m) => { m.active!.log[0]!.proof = 'lesson'; }],
    ['an invented start', started, (_, m) => { m.active!.log[1]!.proof = 'start'; }],
    ['an unordered log', started, (_, m) => { m.active!.log.reverse(); }],
    ['an opportunity before acceptance', started, (_, m) => { m.active!.acceptedAt++; }],
    ['an invented fixture', started, (_, m) => { m.sheets[0]!.fixtureId = 'other'; }],
    ['three sheets', started, (_, m) => { m.sheets.push(m.sheets[1]!); }],
    ['a foreign starter', started, (_, m) => { m.sheets[0]!.starters[3] = 'unknown'; }],
    ['a non-starter captain', started, (_, m) => { m.sheets[0]!.captain = 'unknown'; }],
    ['a repeated starter', started, (_, m) => { m.sheets[0]!.starters[1] = m.sheets[0]!.starters[0]!; }],
    ['an impossible active run after two missed starts', started, (_, m) => { m.active!.log[0]!.proof = 'miss'; m.active!.won = 0; }],
    ['an active run overlapping the previous one', earned, (s, m) => {
      m.active = started(clone(s)).miniMissions.active;
      m.offered.push('unhappyTalk');
      m.lastOfferedAt = m.active!.acceptedAt;
    }],
    ['a duplicated run', earned, (_, m) => { m.results.push(m.results[0]!); }],
    ['a duplicated entitlement', earned, (_, m) => { m.choices.push(m.choices[0]!); }],
    ['a foreign claim', earned, (_, m) => { m.choices[0]!.runKey = 'other'; }],
    ['a later decline before the last result', earned, (_, m) => { m.offered.push('homesick'); m.lastOfferedAt = 1; }],
    ['a completed run accepted before its offer', earned, (_, m) => { m.lastOfferedAt = m.results[0]!.acceptedAt + 1; }],
    ['a missing player shared by a curfew claim and its result', earned, (_, m) => {
      m.results[0]!.terms.people[0]!.id = 'absent';
      Object.assign(m.choices[0]!, { playerId: 'absent' });
    }],
    ['a foreign player on the choice', earned, (_, m) => { Object.assign(m.choices[0]!, { playerId: 'other' }); }],
    ['an invalid deadline', earned, (_, m) => { Object.assign(m.choices[0]!, { expiresAt: 0 }); }],
    ['an incompatible choice', earned, (_, m) => { Object.assign(m.choices[0]!, { kind: 'junior' }); }],
    ['a completed clinic without two different volunteers', clinic, (_, m) => { m.results[0]!.terms.people.pop(); }],
    ['a junior deadline beyond two picks', clinic, (_, m) => { Object.assign(m.choices[0]!, { picksLeft: 3 }); }],
    ['two copies of one prospect', clinic, (_, m) => {
      const t = m.results[0]!.terms;
      if (t.kind === 'councilClinics') t.prospects[1] = t.prospects[0];
    }],
    ['a thirteenth result', earned, (_, m) => { m.results = Array(13).fill(m.results[0]); }],
  ];
  it.each(cases)('%s', async (_, make, corrupt) => {
    const s = make(await career());
    corrupt(s, s.miniMissions);
    expect(validateInput({ ...s }, SAVE_VERSION)).toEqual(expect.stringMatching(/mini missions|non-finite/));
  });
});
