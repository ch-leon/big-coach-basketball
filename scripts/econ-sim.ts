// QA only. Run each seed in a fresh process, then print the mean of matching runs:
// npx -y node@22 ./node_modules/.bin/vite-node scripts/econ-sim.ts -- --seed 7919 --drills none --out f.json
// Replace the flags with --table f.json g.json h.json to average an arm.
import './primeField';
import { readFileSync, writeFileSync } from 'node:fs';
import { preparePack } from '../src/content';
import { bus, type Events } from '../src/core/events';
import { __setStorage } from '../src/core/save';
import { getState, setState } from '../src/core/state';
import { advanceWeek, failedIntervalProblem, weekHeld } from '../src/core/time';
import { DRILLS, DRILL_MAX_PLAYERS } from '../src/data/drills';
import { FACILITY_CATALOG, type FacilityDefId } from '../src/data/facility';
import { addFacility } from '../src/data/club';
import { advanceWeekAsTapped, firstFreeSpot, registerAllSystems } from '../src/qa/soak';
import { createPersonaManager } from '../src/qa/personas/policy';
import { personaById } from '../src/qa/personas';
import { discoveredFreeAgents } from '../src/systems/playerCareer';
import { signPlayer, signingFee } from '../src/systems/freeagency';
import { isFieldable } from '../src/systems/lineup';
import { buildPrice } from '../src/systems/buildPrice';
import { applyDrill, drillCandidates, drillClub, previewDrill } from '../src/systems/drills';
import { startLeagueCareer } from '../src/systems/leagueCareerSetup';
import { previewLeagueEntry } from '../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../src/systems/leagueEntryCommit';
import { leagueSeasonView, nextSeasonFixture } from '../src/systems/leagueSeasonView';
import { isFacilityOpen } from '../src/systems/unlocks';
import { upgradeFacility } from '../src/world/placement';

// One affordable project a week. Place producers before upgrading, keeping $30k on hand.
const builds: FacilityDefId[] = ['grandstand', 'sponsorBoard', 'trainingPaddock', 'videoRoom', 'canteen',
  'scoutOffice', 'weightsRoom', 'coachsOffice', 'academy', 'teamGym'];
function build() {
  const s = getState();
  for (const level of [1, 2, 3] as const) for (const id of builds) {
    const existing = s.facilities.find(f => f.defId === id);
    if ((existing?.level ?? 0) !== level - 1 || !isFacilityOpen(s, id)) continue;
    const price = buildPrice(s, FACILITY_CATALOG[id], level);
    if (s.money < price + 30_000) continue;
    if (existing) {
      if (upgradeFacility(existing.id)) return;
    } else {
      const spot = firstFreeSpot(s, id);
      if (spot && addFacility(id, spot.x, spot.y, 1, price)) return;
    }
  }
}

// Buy sessions in catalogue order until none can be run.
function train() {
  for (;;) {
    const s = getState(), club = drillClub(s);
    const session = DRILLS.map(d => {
      const ids = drillCandidates(club, d.id).filter(p => !p.block).slice(0, DRILL_MAX_PLAYERS).map(p => p.player.id);
      return previewDrill(club, d.id, ids);
    }).find(p => p.ok);
    if (!session?.ok) return;
    setState(applyDrill(s, session.preview));
  }
}

function playWeek() {
  const s = getState();
  const next = leagueSeasonView(s)?.next;
  if (next?.slot !== s.week) {
    advanceWeekAsTapped();
  } else {
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    off();
    if (match) {
      const home = match.fixture.homeId === s.clubId;
      bus.emit('match:finished', { fixture: match.fixture, result: {
        homeScore: home ? 24 : 0, awayScore: home ? 0 : 24, events: [], injuries: [],
        stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] }, weather: 'clear', momentumTimeline: [],
      } });
    }
    // A rival can forfeit before kick-off. Count the win without inventing match income.
    const result = getState().competitions!.instances.find(i => i.id === next.instance.id)
      ?.fixtures.find(f => f.id === next.fixture.id)?.result;
    if (result?.winnerId !== s.clubId) throw Error(`Expected a win in season ${s.season}, week ${s.week}`);
  }
  if (weekHeld() || failedIntervalProblem() || getState().competitions!.calendar!.elapsedIntervals !== s.competitions!.calendar!.elapsedIntervals + 1)
    throw Error(failedIntervalProblem() ?? 'Week did not settle');
}

async function simulate(seed: number, drills: string) {
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  const bytes = new Map<string, string>();
  const storage = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); },
    removeItem: (k: string) => { bytes.delete(k); } };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  __setStorage(storage);
  await preparePack('au');
  const started = await startLeagueCareer({ clubName: 'Rovers', seed, pack: 'au', difficulty: 'normal' });
  if (!started.ok) throw Error(started.message);
  registerAllSystems();
  const config = personaById('min-maxer');
  const manager = createPersonaManager({ ...config, mistakeRate: 0,
    facilities: { ...config.facilities, policy: 'none' } },
    seed, { buildFirstFree: () => false, weeklyNet: () => 0, nextMatch: s => nextSeasonFixture(s) });
  const seasons = [];
  for (const rank of [0, 0, 0, 1, 2]) {
    const s = getState();
    const quote = previewLeagueEntry(s, s.competitions!.world!.divisions[rank]!.id);
    if (!quote.ok) throw Error(quote.message);
    const entered = confirmLeagueEntry(quote.preview);
    if (!entered.ok) throw Error(entered.message);
    const made = { protein: 0, electrolytes: 0, snags: 0 };
    const off = bus.on('clubLoop:paid', ({ total }) => {
      made.protein += total.electrolytes;
      made.electrolytes += total.smarts;
      made.snags += total.snags;
    });
    while (getState().competitions!.leagueCareer!.phase === 'active') {
      // Contracts can all expire together. Field a team before reserving cash for construction.
      const club = getState();
      if (!club.squad.some(isFieldable)) {
        const candidates = discoveredFreeAgents(club).filter(p => !p.junior && isFieldable(p))
          .sort((a, b) => signingFee(club, a) - signingFee(club, b));
        if (!candidates.some(p => signPlayer(club, p.id).ok)) throw Error('No available player for kick-off');
      }
      build();
      manager.weekly();
      if (drills === 'greedy') train();
      if (leagueSeasonView(getState())?.next?.slot === getState().week) manager.prepareMatch();
      playWeek();
      manager.spendPoints();
    }
    off();
    const closed = getState(), loop = closed.clubLoop;
    const row = closed.history[closed.history.length - 1];
    if (!row?.premiership || !row.review?.money) throw Error('Missing title or season books');
    seasons.push({ season: closed.season, gross: row.review.money.in, cash: closed.money,
      protein: loop.electrolytes, electrolytes: loop.smarts, snags: loop.snags, made });
  }
  return { seed, drills, seasons };
}

type Run = Awaited<ReturnType<typeof simulate>>;
function table(runs: Run[]) {
  if (!runs.length || runs.some(r => r.drills !== runs[0]!.drills)) throw Error('Supply runs for one drill policy');
  console.table(runs[0]!.seasons.map(({ season }, i) => {
    const mean = (key: 'gross' | 'cash' | 'protein' | 'electrolytes' | 'snags', scale = 1) =>
      Math.round(runs.reduce((sum, r) => sum + r.seasons[i]![key], 0) / runs.length / scale);
    return { season, 'gross $k': mean('gross', 1000), 'cash $k': mean('cash', 1000),
      Protein: mean('protein'), Electrolytes: mean('electrolytes'), Snags: mean('snags') };
  }));
}

const args = process.argv.slice(2).filter(a => a !== '--');
const arg = (flag: string) => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
if (args[0] === '--table') {
  table(args.slice(1).map(file => JSON.parse(readFileSync(file, 'utf8'))));
} else {
  const seed = Number(arg('--seed')), drills = arg('--drills'), out = arg('--out');
  if (!Number.isSafeInteger(seed) || (drills !== 'none' && drills !== 'greedy') || !out)
    throw Error('Use --seed 7919 --drills none|greedy --out f.json');
  const run = await simulate(seed, drills);
  writeFileSync(out, JSON.stringify(run, null, 2) + '\n');
}
