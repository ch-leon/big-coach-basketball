// #1304. The real taps, registered systems, slot and scratch profile.
// Separate processes keep the profiles and their discoveries apart.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { bus } from '../src/core/events';
import { openingLibrary } from '../src/core/rogueliteProfile';
import { __setStorage, __unlockSaves, importSave, loadSlot, saveIfChanged, setActiveSlot, writeSlot } from '../src/core/save';
import { getState, loadState, type GameState } from '../src/core/state';
import { setMirroredStorage } from '../src/core/storage/local';
import { acquireSlotWriterSession, releaseSlotWriterSession } from '../src/core/storage/writerSession';
import { ACADEMY_CLUB_KEY, ROGUELITE_CARD_PREFIX, slotKey } from '../src/core/storageKeys';
import { clearHeldWeek, failedIntervalProblem } from '../src/core/time';
import { CARD_WEEK } from '../src/data/cards';
import { OPENING_LIBRARY_PICKS } from '../src/data/roguelite';
import { deckCards, deckVersion, LATEST_DECK_VERSION, validDeckVersion } from '../src/data/rogueliteDeck';
import type { DeckSource } from '../src/data/rogueliteSets';
import { capTotals } from '../src/systems/cap';
import { cardHandView, cardOfferView, chooseCard, openingCardAction, openingCardView, passPick, plantCard,
  playChosenCard, playPickCard, useOpeningCard, type CardFaceView } from '../src/systems/cardWeek';
import { prepareLeagueCareer } from '../src/systems/leagueCareerSetup';
import { previewLeagueEntry } from '../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../src/systems/leagueEntryCommit';
import { takePlay, buyPlay, buyRefusal } from '../src/systems/playbook';
import { renewEarly } from '../src/systems/contracts';
import { currentDivision } from '../src/systems/divisionCareer';
import { chooseOpenCupEntry, previewOpenCupEntry } from '../src/systems/openCupEntry';
import { controlledSportingInterval } from '../src/qa/leagueCareer';
import { FACILITY_CATALOG, type FacilityDefId } from '../src/data/facility';
import { isChampionsSeries } from '../src/data/championsSeries';
import { careerPath } from '../src/systems/careerPath';
import { advanceWeekAsTapped, buildFirstFree, registerAllSystems } from '../src/qa/soak';
import { choiceTotals, count, inventory, observeChoices, recruitOpportunity, selectedPair, signedAfterSale, targetFor, type Counts } from '../src/qa/rogueliteCatalogue';
import { foundingPartnerships } from '../src/systems/foundingPartnerships';
import { controls } from './roguelite-controls';
import { contrasts } from './roguelite-contrasts';
import { preparedOffers } from './roguelite-setup-draws';
import { informed } from './roguelite-playbook';

const { values } = parseArgs({ args: process.argv.slice(2).filter(v => v !== '--'), options: {
  help: { type: 'boolean' }, resume: { type: 'boolean' }, seed: { type: 'string' }, runs: { type: 'string' },
  offer: { type: 'string' }, finals: { type: 'boolean' },
  facilities: { type: 'boolean' }, live: { type: 'string' }, profile: { type: 'string', default: 'local' },
  out: { type: 'string', default: 'e2e-output/roguelite' }, version: { type: 'string', default: String(LATEST_DECK_VERSION) },
} });
if (values.help) {
  console.log(`npm run qa:roguelite -- --version 0 --profile local
  --runs N      Open Normal careers for seeds 1..N (default 500)
  --seed N      Replay one cohort start or a full career (default 573 for --profile career)
  --live M      Play through round five for the first M (all Local, 25 for other profiles)
  --version V   Pin a published catalogue (0, 3, 7 or 12 at wave boundaries)
  --profile     local, academy, partial, mature, controls, seasons, career, prepared, contrasts, informed or upgrades
  upgrades      Follow the same Local coach through the regular season and compare upgrade access at game five and the last round
  --facilities  With --profile career, fund the board's build goals while keeping $20,000
  --offer ID    Also export the first playable match offer for ID in --profile career
  --finals      Save the start of each League grand final week reached by this career
  A full career writes its final importable save beside its report (-club.json).
  --out DIR     JSON reports and ten-seed checkpoints (default e2e-output/roguelite)
  --resume      Continue a cohort from the same git revision and output directory`);
  process.exit(0);
}
const profile = values.profile!;
const single = values.seed === undefined ? undefined : Number(values.seed);
if (single !== undefined && (!Number.isSafeInteger(single) || single < 1 || values.runs !== undefined || values.resume
  || !['local', 'academy', 'partial', 'mature', 'career', 'upgrades'].includes(profile)))
  throw new Error('Use --seed N alone with a regular career profile. Omit --runs and --resume.');
if (profile === 'career' && (values.runs || values.live || values.resume))
  throw new Error('Use --profile career with an optional --seed N and --facilities.');
if (values.facilities && profile !== 'career') throw new Error('--facilities requires --profile career.');
if (values.finals && profile !== 'career') throw new Error('--finals requires --profile career.');
const runs = Number(values.runs ?? (single === undefined ? 500 : 1));
if (profile === 'upgrades' && values.live !== undefined) throw new Error('Use --runs N for the full regular season sample.');
const live = Number(values.live ?? (profile === 'local' || profile === 'upgrades' ? runs : Math.min(runs, 25)));
const version = Number(values.version);
if (!validDeckVersion(version)) throw new Error('Unknown deck version');
const libraryDefs = deckCards(version, 'library');
if (values.offer !== undefined && (profile !== 'career' || !deckCards(version, 'match').some(d => d.id === values.offer)))
  throw new Error('Use --offer with --profile career and a match card ID in this deck.');
if (!Number.isSafeInteger(runs) || runs < 1 || !Number.isSafeInteger(live) || live < 0 || live > runs
  || !['local', 'academy', 'partial', 'mature', 'controls', 'seasons', 'career', 'prepared', 'contrasts', 'informed', 'upgrades'].includes(profile))
  throw new Error('Use --runs N --live M (0..N) --profile local|academy|partial|mature|controls|seasons|career|prepared|contrasts|informed|upgrades.');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
mkdirSync(values.out!, { recursive: true });
function save(name: string, metrics: object) {
  const file = join(values.out!, name + '.json');
  writeFileSync(file + '.tmp', JSON.stringify({ revision, ...metrics }, null, 2) + '\n');
  renameSync(file + '.tmp', file);
}

let profileWrites = 0;
function trackWrite(key: string) {
  if (key.startsWith(ROGUELITE_CARD_PREFIX) || key === ACADEMY_CLUB_KEY) profileWrites++;
}
function memory() {
  const bytes = new Map<string, string>();
  if (profile === 'controls') {
    const old = new Set(deckCards(0, 'library').map(d => d.id));
    for (const d of deckCards(LATEST_DECK_VERSION, 'library')) {
      if (!old.has(d.id)) bytes.set(ROGUELITE_CARD_PREFIX + d.id, '1');
    }
  }
  const storage = { getItem: (key: string) => bytes.get(key) ?? null,
    setItem: (key: string, value: string) => { trackWrite(key); bytes.set(key, value); },
    removeItem: (key: string) => { trackWrite(key); bytes.delete(key); } };
  bus.clear(); clearHeldWeek(); setMirroredStorage(storage); __setStorage(storage); __unlockSaves(); setActiveSlot(1);
  return bytes;
}

const tally = () => ({} as Counts);
interface UpgradeCounts { offeredII: number; offeredIII: number; playedII: number; playedIII: number }
const report = {
  ...(profile === 'upgrades' && { upgrades: [] as { seed: number; games: number; five: UpgradeCounts; regular: UpgradeCounts }[] }),
  profile, version, single, definitions: 0, candidates: 0, inventory: [] as ReturnType<typeof inventory>,
  runs: 0, live: 0, libraryShown: 0, librarySelected: 0, opportunities: tally(),
  shown: 0, extraShown: 0, ready: 0, afterSale: tally(),
  founding: choiceTotals(), match: choiceTotals(), decree: choiceTotals(),
  games: 0, draws: 0, fullHandActions: 0, openingDiscarded: 0, handLeft: 0, passes: 0, suppliedPlayed: 0,
  discarded: [] as { seed: number; card: string; reason: string }[], openingDecisions: 0,
  openingShortCash: 0, played: tally(), playedII: 0, playedIII: 0, cash: 0, signingRoom: 0, tightCap: 0,
  firstSelected: tally(), firstAvailable: tally(), matchedAttempts: 0, matchedCarries: 0, matchedRuns: 0,
  roundTrips: 0, seasons: [] as object[], evidence: {} as Record<string, Record<string, {
    seed: number; week: number; index: number; effect: string; target?: string;
  }>>,
};

// Offer counts cover ordinary draws. Plays also include held and staff cards,
// using the level on the face when played, not a recruit's existing traits.
function upgradesSince(before?: UpgradeCounts): UpgradeCounts {
  return {
    offeredII: report.match.levelII - (before?.offeredII ?? 0),
    offeredIII: report.match.levelIII - (before?.offeredIII ?? 0),
    playedII: report.playedII - (before?.playedII ?? 0),
    playedIII: report.playedIII - (before?.playedIII ?? 0),
  };
}

function witness(source: DeckSource, seed: number, state: GameState, face: CardFaceView, records = report.evidence) {
  if (face.source) return;
  if (!report.inventory.find(row => row.id === face.cardId)?.sources.includes(source))
    throw new Error(`${face.cardId} came from forbidden source ${source}`);
  if (face.refusal || records[face.cardId]?.[source]) return;
  const target = targetFor(state, face);
  const result = source === 'founding' || source === 'library'
    ? openingCardAction(state, face.cardId, 'play', target)
    : playPickCard(state, face.index, target, state.cardWeek!.offers[0]!.grant);
  if (typeof result === 'string' || result.failed) throw new Error(`${face.cardId} play failed: ${result}`);
  // A preparation can be cancelled. Only a settled fixture can prove its use.
  if (face.kind === 'preparation') {
    const plan = result.state.cardWeek!.preparation;
    if (plan?.cardId !== face.cardId || !plan.playerIds.length) throw new Error('Missing plan for ' + face.cardId);
    return;
  }
  if (!result.state.cardWeek!.history.slice(state.cardWeek!.history.length).some(h => h.cardId === face.cardId && h.action === 'play'))
    throw new Error('No play recorded for ' + face.cardId);
  (records[face.cardId] ??= {})[source] = { seed, week: state.week, index: face.index, effect: face.effect,
    ...(target !== undefined ? { target } : {}) };
}

function played(face: CardFaceView, result: { ok: true } | { ok: false; reason: string }) {
  if (!result.ok) throw new Error(`${face.cardId}: ${result.reason}`);
  if (face.kind === 'preparation') return;
  if (face.source) report.suppliedPlayed++;
  else count(report.played, face.cardId);
  if (face.level === 2) report.playedII++;
  if (face.level === 3) report.playedIII++;
}

function settledPreparation(before: GameState, after: GameState) {
  const plan = before.cardWeek!.preparation;
  if (plan && after.cardWeek!.history.slice(before.cardWeek!.history.length)
    .some(h => h.cardId === plan.cardId && h.action === 'play')) {
    count(report.played, plan.cardId);
    return plan.cardId;
  }
  return undefined;
}

function resolvePick() {
  const offer = getState().cardWeek!.offers[0]!;
  for (let i = 0; i < CARD_WEEK.PICKS[offer.kind].keep && getState().cardWeek!.offers[0]?.grant === offer.grant; i++) {
    const s = getState();
    const faces = cardOfferView(s, offer.grant).cards;
    const playable = faces.filter(f => !f.refusal);
    const face = playable.find(f => f.upgrade) ?? playable[0];
    if (face) played(face, playChosenCard('pick', face.index, targetFor(s, face), offer.grant, face.selectionKey));
    else {
      const held = faces.find(f => !f.takeRefusal);
      const result = held ? chooseCard(held.index, offer.grant, held.selectionKey) : passPick(offer.grant);
      if (!result.ok) throw new Error(result.reason);
      if (!held) report.passes++;
    }
  }
  if (getState().cardWeek!.offers.some(o => o.grant === offer.grant)) throw new Error('Did not resolve the offered pick');
}

function resume(bytes: Map<string, string>) {
  const state = getState();
  if (!saveIfChanged(state)) throw new Error('Save failed');
  const raw = bytes.get(slotKey(1))!;
  const imported = importSave(raw), loaded = loadSlot(1);
  if (!imported.ok) throw new Error(imported.message);
  if (loaded.status !== 'ok' || imported.repairs.length || loaded.repairs.length
    || [loaded.state, imported.state].some(s => deckVersion(s) !== version || JSON.stringify(s) !== JSON.stringify(state)))
    throw new Error('Saved career changed on import or resume');
  loadState(loaded.state);
  report.roundTrips++;
}

// Use the same legal plots, unlocks and purchases as the managed soak coach.
function buildForBoard(purchases: { week: number; id: FacilityDefId; cost: number }[]) {
  const goal = getState().objectives.find(o => o.kind === 'build')?.target ?? 0;
  for (const id of Object.keys(FACILITY_CATALOG) as FacilityDefId[]) {
    const state = getState();
    if (state.facilities.length >= goal) return;
    if (state.facilities.some(f => f.defId === id) || state.money - FACILITY_CATALOG[id].cost < 20_000) continue;
    if (buildFirstFree(id)) purchases.push({ week: state.week, id, cost: state.money - getState().money });
  }
}

function careerName(seed: number) {
  return `v${version}-career-${seed}${values.facilities ? '-facilities' : ''}`;
}

function exportClub(file: string, state: GameState) {
  const raw = JSON.stringify(state);
  const checked = importSave(raw);
  if (!checked.ok || checked.repairs.length || JSON.stringify(checked.state) !== raw)
    throw Error('Career export did not survive import: ' + file);
  writeFileSync(join(values.out!, file), raw);
}

// The three-season promotion probe controls only the player's score. The
// five-season career uses the simulator, accepts dismissal and follows the
// best division the club actually earned. Never pool the two reports.
function progression(seed: number, bytes: Map<string, string>, seen: Set<string>) {
  const natural = profile === 'career';
  const years = natural ? 5 : 3;
  let exportOffer = values.offer;
  for (let season = 1; season <= years; season++) {
    const purchases: { week: number; id: FacilityDefId; cost: number }[] = [];
    let cupNightWeek: number | undefined;
    const first = getState();
    if (first.season !== season || first.cardWeek!.decree) throw new Error('Stale annual state');
    const league = first.competitions!.leagueCareer!.accepted!.leagueId;
    const path = careerPath(first);
    if (first.careerCompletion || path?.seriesInPlay || path?.seriesLine || path?.firstWinSeason
      || first.competitions!.instances.some(i => isChampionsSeries(i) && i.entrantIds.includes(first.clubId)))
      throw new Error('Management Series appeared in a Roguelite career');
    const match = choiceTotals(), decree = choiceTotals();
    const receipts: typeof report.evidence = {};
    const intervals = first.competitions!.calendar!.slots.length;
    for (let interval = 0; interval < intervals; interval++) {
      if (values.finals) {
        const s = getState();
        const league = currentDivision(s)!.instance;
        const finals = league.definition.stages.find(stage => stage.kind === 'knockout');
        if (finals && league.fixtures.some(f => f.status === 'scheduled' && f.slot === s.week && f.stageId === finals.id
          && f.round === finals.rounds && (f.homeId === s.clubId || f.awayId === s.clubId))) {
          exportClub(`${careerName(seed)}-season-${season}-final.json`, s);
        }
      }
      while (getState().cardWeek!.offers.length) {
        const s = getState(), offer = s.cardWeek!.offers[0]!;
        if (offer.kind === 'starter') throw new Error('Unexpected starter in Roguelite');
        const faces = cardOfferView(s, offer.grant).cards;
        if (exportOffer && offer.kind === 'match' && faces.some(f => !f.source && !f.refusal && f.cardId === exportOffer)) {
          const id = exportOffer.replace(/[^a-zA-Z0-9_-]/g, '-');
          const file = `${careerName(seed)}-${id}-offered.json`;
          exportClub(file, s);
          console.log(`Saved ${exportOffer} at season ${season}, week ${s.week} in ${file}`);
          exportOffer = undefined;
        }
        observeChoices(offer.kind === 'match' ? match : decree, seen, s.money, faces, offer.kind);
        for (const face of faces) witness(offer.kind, seed, s, face, receipts);
        resolvePick();
      }
      if (values.facilities) buildForBoard(purchases);
      if (natural && (interval === 0 || interval === intervals - 3 || interval === intervals - 1)) resume(bytes);
      const before = getState();
      // Exercise the gated sponsor on a separate branch. Keep it out of the
      // actual picks and all random-draw denominators.
      if (!natural && !cupNightWeek && !before.cardWeek!.sponsorDeal) {
        const fixture = plantCard(before, 'cupNight');
        if (typeof fixture !== 'string') {
          const result = playPickCard(fixture, 0);
          if (typeof result === 'string' || result.state.cardWeek?.sponsorDeal?.cardId !== 'cupNight')
            throw new Error(`Cup Night refused in season ${season}, week ${before.week}: ${result}`);
          cupNightWeek = before.week;
        }
      }
      if (before.week === before.competitions!.openCupEntry!.current.deadline - 1) {
        const preview = previewOpenCupEntry(before);
        if (!preview.ok) throw new Error(preview.message);
        const entered = chooseOpenCupEntry(before, { ...preview.preview, choice: 'enter' });
        if (!entered.ok) throw new Error(entered.message);
        loadState(entered.state);
      }
      if (interval + 1 === intervals) for (const player of getState().squad) renewEarly(getState(), player.id);
      if (natural) advanceWeekAsTapped({ playerAiCoach: true });
      else controlledSportingInterval(true);
      settledPreparation(before, getState());
      if (failedIntervalProblem() || getState().competitions!.calendar!.elapsedIntervals !== before.competitions!.calendar!.elapsedIntervals + 1)
        throw new Error(failedIntervalProblem() ?? 'Promotion probe stalled');
    }
    resume(bytes);
    const closed = getState();
    if (closed.competitions!.leagueCareer!.phase !== 'next-season-choice') throw new Error('Expected the season gate');
    const owed = closed.roguelite!.opening.pack.map(card => card.cardId).sort();
    const library = openingLibrary(undefined, deckVersion(closed)).sort();
    if (!closed.roguelite!.libraryEarned || JSON.stringify(library) !== JSON.stringify(owed))
      throw new Error('Season discoveries differ from the original pack');
    const row = closed.history[closed.history.length - 1];
    if (!row || row.season !== season || row.league?.championsSeries || closed.careerCompletion)
      throw new Error('Incorrect Roguelite season history');
    report.seasons.push({ season, league, match, decree, library, cupNightWeek, receipts, retired: closed.playerPopulation.retired.length,
      ...(natural && { wins: row.wins, losses: row.losses, draws: row.draws, place: row.ladderPosition, title: row.premiership,
        prize: row.league?.titlePrize?.amount ?? 0, purchases, board: row.review?.board, sacked: !!closed.sacked }),
      cash: closed.money, cap: capTotals(closed.squad, closed.capAccount, season) });
    if (season === years || (natural && closed.sacked)) break;
    const divisions = [...closed.competitions!.world!.divisions].sort((a, b) => b.rank - a.rank);
    const available = closed.competitions!.leagueCareer!.access;
    const leagueId = divisions.find(d => natural ? available.some(a => a.leagueId === d.id) : d.rank === season)?.id;
    if (!leagueId) throw new Error('No eligible league at the season gate');
    const preview = previewLeagueEntry(closed, leagueId);
    if (!preview.ok) throw new Error(preview.message);
    const accepted = confirmLeagueEntry(preview.preview);
    if (!accepted.ok) throw new Error(accepted.message);
    resume(bytes);
  }
  if (exportOffer) throw Error(`No playable ${exportOffer} offer before the end of the run`);
}

async function career(seed: number, simulate = true) {
  const baseline = upgradesSince();
  const bytes = memory();
  const academy = profile === 'academy';
  if (academy) bytes.set(ACADEMY_CLUB_KEY, '1');
  const owned = profile === 'mature' ? libraryDefs : profile === 'partial' ? libraryDefs.slice(0, 8) : [];
  for (const def of owned) bytes.set(ROGUELITE_CARD_PREFIX + def.id, '1');
  const s = await prepareLeagueCareer({ clubName: profile === 'career' ? 'Wattle Creek Magpies' : 'Study',
    seed, roguelite: true, difficulty: 'normal', startingClub: academy ? 'academy' : 'local',
    ...(profile !== 'career' || version !== LATEST_DECK_VERSION ? { deckVersionForQA: version } : {}) });
  if (!s.roguelite || deckVersion(s) !== version) throw new Error('Wrong catalogue on fresh save');
  if (!report.inventory.length) {
    report.inventory = inventory(s);
    report.definitions = report.inventory.length;
    report.candidates = report.inventory.filter(row => row.sources.includes('founding')).length;
  }
  const opening = s.roguelite.opening;
  const { pack, library } = opening;
  if ((!owned.length && library.length) || !pack.some(c => c.kind === 'player')
    || !pack.some(c => c.kind === 'staff' || c.kind === 'blueprint')
    || new Set([...pack, ...library].map(c => c.cardId)).size !== pack.length + library.length)
    throw new Error('Opening guarantees failed');
  // Rotate the first selected ID so all owned cards have a chance to be picked.
  const start = library.length ? (seed - 1) % library.length : 0;
  opening.picks = library.slice(start).concat(library.slice(0, start)).slice(0, OPENING_LIBRARY_PICKS).map(c => c.cardId);
  opening.confirmed = true;
  opening.remaining = [...pack.map(c => c.cardId), ...opening.picks];
  report.libraryShown += library.length;
  report.librarySelected += opening.picks.length;
  const seen = new Set<string>();
  const faces = pack.map((card, i) => openingCardView(s, card, i));
  observeChoices(report.founding, seen, s.money, faces, 'founding');
  const opportunity = recruitOpportunity(s, pack, faces);
  count(report.opportunities, opportunity);
  const beforeHint = JSON.stringify(s);
  const routes = foundingPartnerships(s, pack.length);
  if (routes.length) {
    report.shown++;
    if (opportunity !== 'immediate') report.extraShown++;
    if (routes.some(route => route.ready)) report.ready++;
  }
  if (JSON.stringify(s) !== beforeHint) throw new Error('A partnership hint mutated the save');
  for (const [i, face] of faces.entries()) {
    witness('founding', seed, s, face);
    if (academy && signedAfterSale(s, pack[i]!, face)) count(report.afterSale, face.cardId);
  }
  for (const [i, card] of library.entries()) if (opening.picks.includes(card.cardId)) {
    seen.add(card.cardId);
    witness('library', seed, s, openingCardView(s, card, i));
  }
  if (!simulate) return;

  loadState(s);
  if (!writeSlot(1, s, null, true)) throw new Error('Initial save failed');
  registerAllSystems();
  const preview = previewLeagueEntry(s, 'au-local');
  if (!preview.ok) throw new Error(preview.message);
  const entry = confirmLeagueEntry(preview.preview);
  if (!entry.ok) throw new Error(entry.message);
  for (const [i, card] of [...pack, ...library.filter(c => opening.picks.includes(c.cardId))].entries()) {
    const current = getState(), face = openingCardView(current, card, i);
    report.openingDecisions++;
    if (face.price > Math.max(0, current.money)) report.openingShortCash++;
    if (!face.refusal) played(face, useOpeningCard(card.cardId, 'play', targetFor(current, face)));
    else {
      const held = useOpeningCard(card.cardId, 'take');
      if (!held.ok) {
        report.discarded.push({ seed, card: card.cardId, reason: held.reason });
        if (held.reason.includes('hand is full')) report.fullHandActions++;
        const discarded = useOpeningCard(card.cardId, 'discard');
        if (!discarded.ok) throw new Error(discarded.reason);
        report.openingDiscarded++;
      }
    }
  }
  if (profile === 'seasons' || profile === 'career') return progression(seed, bytes, seen);
  let selected: number | undefined, available: number | undefined, games = 0;
  function recordPair() {
    const pair = selectedPair(getState());
    if (pair.selected && selected === undefined) selected = games;
    if (pair.available && available === undefined) available = games;
  }
  let staged: { face: CardFaceView; week: number } | undefined;
  let matched = false, inLeague = false;
  bus.on('match:finished', ({ result }) => {
    if (!inLeague) return;
    for (const event of result.events) if (event.teamId === s.clubId && event.cardWeekPlay?.matched) {
      report.matchedAttempts++;
      if (event.cardWeekPlay.outcome === 'carry') report.matchedCarries++;
      matched = true;
    }
  });
  // Use this club's scheduled regular fixtures. Trials, the Cup and finals
  // cannot extend the window even when the same opponent appears twice.
  const regular = new Set<string>();
  if (report.upgrades) {
    const league = currentDivision(getState())!.instance;
    const stage = league.definition.stages.find(stage => stage.kind === 'league')!;
    for (const f of league.fixtures) if (f.stageId === stage.id && (f.homeId === s.clubId || f.awayId === s.clubId)) regular.add(f.id);
    if (regular.size <= CARD_WEEK.DECREE_MATCH) throw new Error('Missing regular League fixtures');
  }
  const endGame = report.upgrades ? regular.size : CARD_WEEK.DECREE_MATCH;
  let five: UpgradeCounts | undefined;
  while (games < endGame) {
    for (let i = 0; i < CARD_WEEK.HAND_CAP; i++) {
      const state = getState();
      const face = cardHandView(state).find(f => !f.refusal);
      if (!face) break;
      played(face, playChosenCard('hand', face.index, targetFor(state, face)));
    }
    if (!buyRefusal(getState(), 'cut-out-winger')) buyPlay('cut-out-winger');
    if (getState().playbook.owned.includes('cut-out-winger') && !getState().lineup.plays.includes('cut-out-winger'))
      takePlay('cut-out-winger');
    recordPair();
    const before = getState();
    const league = before.competitions!.instances.find(i => i.entrantIds.includes(s.clubId) && i.definition.format.kind === 'league')!;
    const due = league.fixtures.find(f => f.slot === before.week && (f.homeId === s.clubId || f.awayId === s.clubId));
    if (report.upgrades && due && !regular.delete(due.id)) throw new Error('Unexpected League fixture ' + due.id);
    inLeague = !!due;
    advanceWeekAsTapped({ playerAiCoach: true });
    const after = getState();
    if (after.week !== before.week + 1 || after.season !== 1 || failedIntervalProblem())
      throw new Error(failedIntervalProblem() ?? `Week ${before.week} stalled`);
    const settled = settledPreparation(before, after);
    if (settled) {
      // Only cite a plan selected directly from a known offer.
      if (staged?.face.cardId === settled) {
        const { face, week } = staged;
        (report.evidence[settled] ??= {}).match ??= { seed, week, index: face.index, effect: face.effect };
      }
      staged = undefined;
    }
    if (!due) {
      if (after.cardWeek!.offers.length) throw new Error('Unexpected card grant outside League');
      continue;
    }
    games++;
    report.games++;
    const source = games === CARD_WEEK.DECREE_MATCH ? 'decree' : 'match';
    const offer = after.cardWeek!.offers[0];
    const picks = cardOfferView(after, offer?.grant).cards;
    observeChoices(report[source], seen, after.money, picks, source);
    if (!offer || offer.kind !== source || picks.length !== offer.cards.length) throw new Error(`Missing ${source} choice`);
    for (const face of picks) witness(source, seed, after, face);
    report.draws++;
    resolvePick();
    const scheduled = getState().cardWeek!.preparation;
    if (scheduled && !after.cardWeek!.preparation) {
      const face = picks.find(f => f.cardId === scheduled.cardId);
      if (!face) throw new Error('Preparation was absent from the offer');
      staged = { face, week: after.week };
    }
    if (games === 3 || games === CARD_WEEK.DECREE_MATCH || games === endGame) resume(bytes);
    if (report.upgrades && games === CARD_WEEK.DECREE_MATCH) five = upgradesSince(baseline);
  }
  if (report.upgrades) {
    if (!five || regular.size) throw new Error('Incomplete regular season');
    report.upgrades.push({ seed, games, five, regular: upgradesSince(baseline) });
  }
  recordPair();
  count(report.firstSelected, String(selected ?? 'never'));
  count(report.firstAvailable, String(available ?? 'never'));
  if (matched) report.matchedRuns++;
  const end = getState();
  const cap = capTotals(end.squad, end.capAccount, 1);
  report.cash += end.money;
  report.signingRoom += cap.signingRoom;
  if (cap.signingRoom <= cap.cap * 0.1) report.tightCap++;
  report.handLeft += end.cardWeek!.hand.length;
  report.live++;
}

try {
  const lock = await acquireSlotWriterSession(1, null);
  if (lock !== 'acquired' && lock !== 'unsupported') throw new Error('Could not acquire the scratch slot');
  if (profile === 'controls') {
    memory();
    const result = await controls(runs, memory);
    if (profileWrites) throw new Error('Excluded controls wrote to the profile');
    save('controls', result);
    if (runs === 500) {
      const baseline = JSON.parse(readFileSync('tests/fixtures/roguelite-controls.json', 'utf8'));
      for (const [key, expected] of Object.entries(baseline.groups)) {
        if (JSON.stringify(result[key as keyof typeof result]) !== JSON.stringify(expected))
          throw new Error(`${key} changed since ${baseline.revision}`);
      }
    }
  } else if (profile === 'informed') {
    const probe = await informed(version, runs, memory, resume);
    save(`v${version}-informed`, { version, runs, ...probe });
  } else if (profile === 'contrasts') {
    if (version < 7) throw new Error('The contrast careers use the Wave 2 specialists');
    save(`v${version}-contrasts`, { version, cases: await contrasts(version, memory, resume) });
  } else if (profile === 'prepared') {
    if (version !== 12 || values.runs || values.live || values.resume)
      throw Error('The prepared scenario uses version 12 and fixed Local starts.');
    const cases = await preparedOffers(values.out!, memory, resume);
    save('v12-prepared', { version, cases, roundTrips: report.roundTrips });
  } else if (profile === 'career') {
    const seed = single ?? 573, facilities = !!values.facilities;
    await career(seed);
    const name = careerName(seed);
    // The last interval already passed resume(). This export must also work in the title's real importer.
    exportClub(name + '-club.json', getState());
    save(name, { version, seed, facilities, evidence: 'simulated-matches',
      seasons: report.seasons, plays: report.played, roundTrips: report.roundTrips });
  } else if (profile === 'seasons') {
    await career(573);
    save(`v${version}-seasons`, { version, seed: 573, evidence: 'controlled-sporting-results',
      seasons: report.seasons, plays: report.played, roundTrips: report.roundTrips });
  } else {
    const name = `v${version}-${profile}` + (single === undefined ? '' : `-seed${single}`);
    if (values.resume) {
      const prior = JSON.parse(readFileSync(join(values.out!, name + '.json'), 'utf8'));
      if (prior.revision !== revision || prior.profile !== profile || prior.version !== version
        || prior.runs > runs || prior.live !== Math.min(prior.runs, live)
        || (profile === 'upgrades' && prior.upgrades?.length !== prior.runs))
        throw new Error('Checkpoint belongs to a different revision or cohort.');
      Object.assign(report, prior);
    }
    for (let i = report.runs + 1; i <= runs; i++) {
      const seed = single ?? i;
      try { await career(seed, i <= live); }
      catch (error) { console.error('Failed seed', seed); throw error; }
      report.runs++;
      if (i % 10 === 0 || i === runs) {
        console.error(profile, seed, report.live, 'live,', Object.keys(report.evidence).length, 'legal IDs');
        save(name, report);
      }
    }
    const { definitions, candidates, founding, opportunities, shown, extraShown, ready, afterSale } = report;
    const blocked = Object.fromEntries(Object.entries(founding.ids).map(([id, n]) =>
      [id, n - (founding.playable[id] ?? 0)]).filter(([, n]) => n));
    console.log({ definitions, candidates, blocked, observed: Object.keys(founding.ids).length, families: founding.families,
      kinds: founding.kinds, opportunities, shown, extraShown, ready, afterSale });
    if (report.live) {
      const { live, games, firstSelected, firstAvailable, matchedRuns, matchedAttempts, matchedCarries, roundTrips, discarded } = report;
      console.log({ live, games, firstSelected, firstAvailable, matchedRuns, matchedAttempts, matchedCarries, roundTrips, discarded });
    }
  }
} finally { releaseSlotWriterSession(); }
