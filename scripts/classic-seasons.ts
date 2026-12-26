// scripts/classic-seasons.ts — does going to the Concrete Classic win a club more matches (#175)?
//   npx vite-node scripts/classic-seasons.ts -- 24 0 > out.jsonl     (24 careers, from seed 0; run several at once; add bench,stars for only those)
//   npx vite-node scripts/classic-seasons.ts -- --read a.jsonl b.jsonl
// Each seed is one career played to the end of its first regular season three times: staying home, sending the
// sixth to ninth men (the last four, when injuries leave fewer), and sending the best four. Only the answer differs, so the three are compared seed by seed.
import { readFileSync } from 'node:fs';
import { __setStorage, __unlockSaves, setActiveSlot } from '../src/core/save';
import { bus } from '../src/core/events';
import { getState, loadState, setState } from '../src/core/state';
import { setCareerNamespace } from '../src/core/storage/local';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../src/core/time';
import { CLASSIC, CLASSIC_STYLES, wonGame, type ClassicRun } from '../src/data/classic';
import { overallRating } from '../src/data/player';
import { advanceWeekAsTapped, registerAllSystems } from '../src/qa/soak';
import { classicBlock, playClassic, styleFit } from '../src/systems/classic';
import { previewLeagueEntry } from '../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../src/systems/leagueEntryCommit';
import { startLeagueCareer } from '../src/systems/leagueCareerSetup';
import { leagueClubResults, leagueSeasonView } from '../src/systems/leagueSeasonView';

const POLICIES = ['home', 'bench', 'stars'] as const;
type Policy = (typeof POLICIES)[number];
interface Row { seed: number; policy: Policy; wins: number; margin: number; place: number; games: number; classicWins: number; title: boolean; hurt: number }

async function season(seed: number, policy: Policy): Promise<Row> {
  bus.clear(); clearHeldWeek(); clearTickHooks(); clearSeasonHooks(); setCareerNamespace(null);
  const bytes = new Map<string, string>();
  const storage = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  __setStorage(storage); __unlockSaves(); setActiveSlot(1);
  const started = await startLeagueCareer({ clubName: 'Measure', seed });
  if (!started.ok) throw new Error(started.message);
  const entry = previewLeagueEntry(getState(), getState().competitions!.world!.divisions[0]!.id);
  if (!entry.ok) throw new Error(entry.message);
  confirmLeagueEntry(entry.preview);
  registerAllSystems();
  // Rivals play each other on the quick score. Ours are always the real match. Level points are spent
  // as they come: nobody here opens the player page, and banked points would hide what the XP is worth.
  setState({ settings: { ...getState().settings, liveRivals: false, spendPointsMyself: false } });
  let run: ClassicRun | undefined;
  for (;;) {
    const s = getState(), view = leagueSeasonView(s);
    const mine = view ? leagueClubResults(view, s.clubId) : [];
    if (view && mine.length >= view.regularRounds) {
      const ladder = view.ladder.findIndex(r => r.clubId === s.clubId) + 1;
      return { seed, policy, wins: mine.filter(r => r.result === 'W').length, margin: mine.reduce((n, r) => n + r.pointsFor - r.pointsAgainst, 0) / mine.length,
        place: ladder, games: mine.length, classicWins: run ? run.games.filter(wonGame).length : 0, title: run?.place === 1, hurt: run ? run.men.filter(m => m.hurt).length : 0 };
    }
    if (s.week === CLASSIC.week && policy !== 'home' && !run) {
      const able = s.squad.filter(p => !classicBlock(s, p)).sort((a, b) => overallRating(b) - overallRating(a) || (a.id < b.id ? -1 : 1));
      const men = policy === 'stars' ? able.slice(0, 4) : able.slice(5, 9).length === 4 ? able.slice(5, 9) : able.slice(-4);
      const style = [...CLASSIC_STYLES].sort((a, b) => styleFit(men, b) - styleFit(men, a))[0]!;
      const r = playClassic(s, { kind: 'enter', men: men.map(p => p.id), style });
      if (!r.ok || r.record.choice !== 'entered') throw new Error('did not enter');
      run = r.record;
      loadState(r.state);
    }
    advanceWeekAsTapped();
  }
}

function read(files: string[]): void {
  const rows = files.flatMap(f => readFileSync(f, 'utf8').split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l) as Row));
  const of = (p: Policy): Map<number, Row> => new Map(rows.filter(r => r.policy === p).map(r => [r.seed, r]));
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const ci = (xs: number[]): number => { const m = mean(xs); return 1.96 * Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1) / xs.length); };
  const home = of('home');
  for (const p of POLICIES) {
    const all = [...of(p).values()];
    const say = (what: string, pick: (r: Row) => number): string => {
      const gap = all.filter(r => home.has(r.seed)).map(r => pick(r) - pick(home.get(r.seed)!));
      return `${what} ${mean(all.map(pick)).toFixed(2)}${p === 'home' ? '' : ` (${mean(gap) >= 0 ? '+' : ''}${mean(gap).toFixed(2)} ± ${ci(gap).toFixed(2)})`}`;
    };
    console.log(`${p}: ${all.length} seasons of ${all[0]?.games}; ${say('wins', r => r.wins)}; ${say('margin', r => r.margin)}; ${say('place', r => r.place)}; classic wins ${mean(all.map(r => r.classicWins)).toFixed(2)}, titles ${(100 * mean(all.map(r => Number(r.title)))).toFixed(1)}%, hurt ${mean(all.map(r => r.hurt)).toFixed(3)} a trip`);
  }
}

const args = process.argv.slice(2).filter(a => a !== '--');
if (args[0] === '--read') read(args.slice(1));
else {
  const [count, from] = [Number(args[0] ?? 8), Number(args[1] ?? 0)];
  const policies = args[2] ? POLICIES.filter(p => args[2]!.split(',').includes(p)) : POLICIES;
  for (let seed = from; seed < from + count; seed++) for (const policy of policies) console.log(JSON.stringify(await season(seed, policy)));
}
