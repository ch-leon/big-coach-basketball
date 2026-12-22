// Independent of the expansion so the same probe can run on the 55-card revision.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { bus } from '../src/core/events';
import { importSave } from '../src/core/save';
import { createNewGame, getState, loadState, type GameState } from '../src/core/state';
import { CHALLENGE_EDITIONS } from '../src/data/individualChallengeRules';
import { MICK_NAME } from '../src/data/mickDerby';
import { KICKER } from '../src/match/league/roles';
import { advanceWeekAsTapped, registerAllSystems } from '../src/qa/soak';
import { passPick } from '../src/systems/cardWeek';
import { initLeague } from '../src/systems/fixtures';
import { changeChallenge, challengeEntryPreview, type ChallengeAction } from '../src/systems/individualChallenges';
import { prepareLeagueCareer } from '../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../src/systems/leagueEntry';

function digest() {
  const hash = createHash('sha256');
  let count = 0;
  return {
    add(state: GameState) {
      // Include rosters, slots, economy, RNG and unlocks. A schema bump
      // alone changes the envelope version and is not a gameplay change.
      const { version: _version, ...game } = state;
      hash.update(JSON.stringify(game)).update('\n');
      count++;
    },
    finish() { return { count, sha256: hash.digest('hex') }; },
  };
}

function enter(state: GameState) {
  const preview = previewLeagueEntry(state, 'au-local');
  if (!preview.ok) throw new Error(preview.message);
  const entered = acceptLeagueEntry(state, preview.preview);
  if (!entered.ok) throw new Error(entered.message);
  loadState(entered.state);
  registerAllSystems();
}

function through(week: number) {
  while (getState().week < week) {
    const current = getState().week;
    advanceWeekAsTapped();
    if (getState().week !== current + 1) throw new Error('Excluded game stalled at week ' + current);
  }
}

function challenge(action: ChallengeAction) {
  const result = changeChallenge(getState(), 'showground', action);
  if (!result.ok) throw new Error(result.message);
  loadState(result.state);
}

async function silverCity(mickPreset: 'thin' | 'ready', send: boolean) {
  const state = await prepareLeagueCareer({ clubName: 'Study', seed: 1, roguelite: true, mickPreset });
  const { opening, mick } = state.roguelite!;
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  enter(state);
  const { bookingEndWeek, eventWeek } = CHALLENGE_EDITIONS.showground;
  through(bookingEndWeek);
  const participantId = mick!.participantId;
  const offer = challengeEntryPreview(getState(), 'showground', participantId);
  if (!offer.ok) throw new Error(offer.message);
  challenge(send ? { kind: 'book', participantId } : { kind: 'keep' });
  through(eventWeek);
  if (send) {
    challenge({ kind: 'start' });
    for (const call of ['controlled', 'wrap', 'controlled', 'wrap', 'controlled', 'wrap'] as const)
      challenge({ kind: 'call', call });
  }
  let halfback: string | undefined;
  bus.on('match:started', ({ home, away }) => {
    const id = (home.clubId === state.clubId ? home : away).roster![KICKER]!.id;
    halfback = state.squad.find(p => p.id === id)?.name;
  });
  through(eventWeek + 1);
  if (!halfback || halfback !== (send ? offer.cover?.name : MICK_NAME)) throw new Error('Derby cover disagrees with preview');
  return { mickPreset, send, halfback, cover: offer.cover?.name, pack: opening.pack.map(c => c.cardId) };
}

export async function controls(runs: number, reset: () => void) {
  const states = {
    management: digest(), cardWeek: digest(), classic: digest(), legacy: digest(), thin: digest(), ready: digest(),
    pinned: digest(), imports: digest(), weeks: digest(), derbies: digest(),
  };
  for (let seed = 1; seed <= runs; seed++) {
    const options = { clubName: 'Study', seed, difficulty: 'normal' as const };
    states.management.add(await prepareLeagueCareer(options));
    states.cardWeek.add(await prepareLeagueCareer({ ...options, cardWeek: true }));
    const legacy = { ...options, roguelite: true, deckVersionForQA: 0 };
    states.legacy.add(await prepareLeagueCareer(legacy));
    createNewGame(options.clubName, seed, options);
    initLeague(getState());
    states.classic.add(getState());
    // These constructors replace every requested seed with a published one.
    if (seed === 1 || seed === runs) {
      for (const mickPreset of ['thin', 'ready'] as const)
        states[mickPreset].add(await prepareLeagueCareer({ ...options, roguelite: true, mickPreset }));
      states.pinned.add(await prepareLeagueCareer({ ...options, pinnedPlaytest: true, cardWeek: true }));
    }
    if (seed % 100 === 0) console.error('excluded', seed);
  }
  const dir = 'tests/fixtures/saves';
  for (const name of readdirSync(dir).filter(n => /^v(3[7-9]|4[0-7])-.*card-week.*\.json\.gz$/.test(n)).sort()) {
    const loaded = importSave(gunzipSync(readFileSync(`${dir}/${name}`)).toString('utf8'));
    if (!loaded.ok) throw new Error(`${name}: ${loaded.message}`);
    states.imports.add(loaded.state);
  }
  // Pass each pick after hashing it so replacements never hide a difference.
  for (const seed of new Set([1, Math.ceil(runs / 2), runs])) for (const cardWeek of [false, true]) {
    reset();
    enter(await prepareLeagueCareer({ clubName: 'Study', seed, cardWeek }));
    for (let week = 1; week <= 12; week++) {
      through(week);
      states.weeks.add(getState());
      while (getState().cardWeek?.offers.length) {
        const passed = passPick();
        if (!passed.ok) throw new Error(passed.reason);
      }
    }
  }
  const derby = [];
  for (const preset of ['thin', 'ready'] as const) for (const send of [false, true]) {
    reset();
    derby.push(await silverCity(preset, send));
    states.derbies.add(getState());
  }
  return { ...Object.fromEntries(Object.entries(states).map(([name, hash]) => [name, hash.finish()])), derby };
}
