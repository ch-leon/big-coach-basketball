// scripts/soak.ts — headless multi-season soak of the club/league systems.
//
//   npm run soak                         5 seasons × 20 seeds, idle + managed + idle Hard
//   npm run soak -- --shard 1/7 --jobs 4   one partition of the same complete case set
//   npm run soak -- --seasons 3 --seeds 5
//   npm run soak -- --difficulties easy,normal,hard   idle + managed on each difficulty (#148)
//   npm run soak -- --managed-only --difficulties easy,normal,hard   managed career guardrails
//   npm run soak -- --json out.json      also write every run's samples to a file
//   npm run soak -- --jobs 4             split the runs over 4 processes (same results, in order)
//   npm run soak -- --live-rivals        rival rounds on the live sim too (N9.2's setting; several times slower),
//                                        each style's score against its strength (#249), and at a level
//                                        rating the wins ÷ games (N14.2)
//   npm run soak -- --tune pace.extraPerStat=0.045   a match knob overridden by name for the whole run, as the
//                                        balance harness names it (repeatable; #322)
//   npm run soak -- --personas all --career-mode league   a normal League career
//   npm run soak -- --career-agency --jobs 4   fixed 44-seed, two-season AU Normal managed/idle gate
//   npm run soak -- --personas all --career-mode league --missions --seasons 3   the League control with the
//                                        coaches taking missions and sending the scouts (#1000)
//   npm run soak -- --personas casual-weekly --career-mode league --missions --buildings scoutOffice:1,videoRoom:1
//                                        the same, from a club with those buildings placed free before season 1
//   npm run soak -- --personas min-maxer --career-mode league --seasons 3 --seeds 2 --buildings sponsorBoard:1
//                                        coaches courting sponsors from a level-1 Sponsor Board (#1025); no coach
//                                        builds one, so without --buildings none ever signs a sponsor
//
//   npm run soak -- --personas strategies --career-mode league --climb --quick-rivals   rival-v-rival games on
//                                        quick scores, as the game's own setting allows: for scouting a change
//
//   npm run soak -- --personas all --career-mode league --climb --seasons 4   each season in the highest
//                                        league the club has opened, not always its first (#1769)
//
// Since the switch-over to the live match sim (BAK-207 Phase 4) every match the
// player's club plays is a whole live match, about 15 s a season headless, so the
// default size is over an hour on one core: use --jobs, or a smaller size.
//
// Prints one row per run, then the per-season averages by mode (the player's
// record, ladder finish, the rating gap between the player's best five and the
// rival mean, and the managed manager's signings — GitHub #138; finals
// appearances and the win rate against the three nearest-rated rivals — N12.1),
// then every problem found; exits 1 if there were any. The checks live in
// src/qa/soak.ts.
//
// --live-rivals (N12.1) turns on "Rival matches on the match engine" for the
// fresh-game runs. The game plays those only in a week that is not
// fast-forwarded, so the runs advance a week at a time like a player tapping
// Advance Week, and in Node (no Worker) each round's matches play in place.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PERSONAS, personaById, STRATEGIES } from '../src/qa/personas';
import { compareBaseline, makeBaseline, personaDiaryFiles, personaReport, summarisePersonas, type PersonaBaseline } from '../src/qa/personas/report';
import { fieldedTable, levelWinRates, measuredMatch, offTheLevelMean, runSoak, styleTable, summariseSeasons, tallyNet, LEVEL_OFF_MEAN, STYLE_GAP_BAND, type FinanceLine, type SoakOptions, type SoakResult } from '../src/qa/soak';
import { DIFFICULTIES, type Difficulty } from '../src/config';
import { FACILITY_CATALOG, type FacilityDefId } from '../src/data/facility';
import { applyHoops } from '../src/match/hoops/knobs';
import { shardCases } from '../src/qa/shard';
import { careerAgencyCases, careerAgencyMarkdown, careerAgencyReport } from '../src/qa/careerAgency';
import { leaguePersonaMarkdown, runLeaguePersona, type LeaguePersonaResult } from '../src/qa/personas/league';

const args = process.argv.slice(2).filter((a) => a !== '--');
const agency = args.includes('--career-agency');
if (agency && ['seasons', 'seeds', 'first-seed', 'weeks', 'pack', 'personas', 'managed-only', 'difficulties', 'live-rivals', 'shard', 'tune', 'career-mode', 'missions', 'climb', 'buildings'].some(name => args.includes(`--${name}`))) {
  throw new Error('--career-agency uses the complete fixed two-season AU Normal cohort; tuning, sizing, mode, pack, difficulty and shard options cannot be combined with it');
}
const opt = (name: string, dflt: number): number => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const seasons = agency ? 2 : opt('seasons', 5);
const seeds = agency ? 44 : opt('seeds', 20);
const str = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const personaIds = str('personas');
if (args.includes('--personas') && !personaIds) throw new Error('--personas requires all or comma-separated ids');
const personaConfigs = personaIds ? (personaIds === 'all' ? PERSONAS : personaIds === 'strategies' ? STRATEGIES : personaIds.split(',').map(personaById)) : undefined;
const careerMode = str('career-mode');
if (args.includes('--career-mode') && careerMode !== 'league') throw new Error('--career-mode currently accepts league; omit it for Classic');
const leaguePersonas = careerMode === 'league';
if (leaguePersonas && !personaConfigs) throw new Error('--career-mode league requires --personas');
// #1000: missions are a League career (the club loop).
const missions = args.includes('--missions');
if (missions && careerMode !== 'league') throw new Error('--missions requires --career-mode league');
// #1769: move up when a league opens, instead of the matched runs' fixed league.
const climb = args.includes('--climb');
if (climb && !leaguePersonas) throw new Error('--climb requires a League persona run');
const buildingsArg = str('buildings');
// #1025: the buildings also set up a club for sponsors, so they need only the club loop.
if (args.includes('--buildings') && (careerMode !== 'league' || !buildingsArg)) throw new Error('--buildings requires --career-mode league and a list such as scoutOffice:1,videoRoom:3');
const buildings = buildingsArg?.split(',').map((entry) => {
  const [defId, level] = entry.split(':');
  if (!defId || !(defId in FACILITY_CATALOG) || !['1', '2', '3'].includes(level ?? '')) throw new Error(`--buildings: bad entry ${entry}`);
  return { defId: defId as FacilityDefId, level: Number(level) as 1 | 2 | 3 };
});
if (leaguePersonas && ['baseline', 'write-baseline', 'diary'].some(name => args.includes(`--${name}`))) {
  throw new Error('League persona observations have no Classic baseline or Classic diary');
}
for (const name of ['seasons', 'seeds', 'first-seed', 'weeks', 'jobs']) {
  if (args.includes(`--${name}`) && (!Number.isInteger(opt(name, 0)) || opt(name, 0) < 1)) throw new Error(`--${name} must be a positive integer`);
}
const pack = str('pack') ?? 'au';
if (pack !== 'au') throw new Error('--pack must be au');
const jsonOut = str('json');
const shard = str('shard');
if (args.includes('--shard') && !shard) throw new Error('--shard requires i/n');
// Without --difficulties: idle and managed on Normal plus idle on Hard (the original soak).
const difficultyNames = str('difficulties')?.split(',');
if (difficultyNames?.some(d => !DIFFICULTIES.includes(d as Difficulty))) throw new Error('--difficulties must contain easy,normal,hard');
const difficulties = difficultyNames as Difficulty[] | undefined;
// Confirm a tuned number on seeds it was not tuned on: --first-seed 31 --seeds 30 plays 31 to 60.
const firstSeed = opt('first-seed', 1);
const liveRivals = args.includes('--live-rivals');
// The game's "Play out rival matches" setting, off: about four times quicker, for scouting a change.
const quickRivals = args.includes('--quick-rivals');
if (quickRivals && (!leaguePersonas || liveRivals)) throw new Error('--quick-rivals requires --career-mode league, without --live-rivals');
// Match knobs by name (#322): set in this process and passed to every --jobs child, so a
// candidate value can be soaked before its default moves. Never on in the game.
const tuneArgs = args.flatMap((a, i) => (a === '--tune' && args[i + 1] ? ['--tune', args[i + 1]!] : []));
const tuning = Object.fromEntries(tuneArgs.filter((_, i) => i % 2 === 1).map((kv) => {
  const [key, value] = kv.split('=');
  return [key!, Number(value)];
}));
applyHoops(tuning);
const modes = args.includes('--managed-only') ? ['managed'] as const : ['idle', 'managed'] as const;

// Child of a --jobs run: play the runs in the given file, write the results, stop.
const childIn = str('child');
if (childIn) {
  const out = str('out')!;
  const specs = JSON.parse(readFileSync(childIn, 'utf8')) as SoakOptions[];
  const done = [];
  for (const spec of specs) {
    const result = spec.careerMode === 'league' ? await runLeaguePersona(spec) : runSoak(spec);
    const who = typeof spec.persona === 'string' ? spec.persona : spec.persona?.id;
    if (who) console.error(`persona ${who} ${spec.difficulty ?? 'normal'} seed ${spec.seed}: ${result.problems.length} problems, ${'ms' in result ? `${Math.round(result.ms / 1000)}s` : `${result.intervals} intervals`}`);
    done.push(result);
  }
  writeFileSync(out, JSON.stringify(done));
  process.exit(0);
}

// Every run, in the order they print. --live-rivals is for the fresh games; the old saves stay a save check.
const live = liveRivals ? { liveRivals: true } : quickRivals ? { liveRivals: false } : {};
const specs: SoakOptions[] = [];
if (agency) specs.push(...careerAgencyCases());
else for (let seed = firstSeed; seed < firstSeed + seeds; seed++) {
  if (personaConfigs) {
    for (const config of personaConfigs) for (const difficulty of difficulties ?? config.difficulties) {
      specs.push({ seed: seed * 7919, seasons, mode: 'persona', persona: config.id, difficulty, pack, ...(leaguePersonas ? {careerMode:'league' as const, ...(missions ? {missions} : {}), ...(climb ? {climb} : {}), ...(buildings ? {buildings} : {})} : {}), ...live, ...(str('weeks') ? { weeks: opt('weeks', 1) } : {}) });
    }
  } else if (difficulties) {
    for (const difficulty of difficulties) {
      for (const mode of modes) specs.push({ seed: seed * 7919, seasons, mode, difficulty, ...live, pack });
    }
  } else {
    for (const mode of modes) specs.push({ seed: seed * 7919, seasons, mode, ...live, pack });
    if (!args.includes('--managed-only')) specs.push({ seed: seed * 7919, seasons, mode: 'idle', difficulty: 'hard', ...live, pack });
  }
}
// Format 24 is new careers only. Historical refusal/preservation is covered
// by the save corpus and boundary tests; old saves cannot be soak inputs.
const selectedSpecs = shardCases(specs, shard);
if (shard) console.log(`Soak case shard ${shard}: ${selectedSpecs.length} of ${specs.length} unchanged cases.`);

/** Play the runs over `jobs` child processes (round-robin), and return the results in run order. */
async function runInJobs<T extends SoakResult | LeaguePersonaResult>(all: SoakOptions[], jobs: number): Promise<T[]> {
  const dir = mkdtempSync(join(tmpdir(), 'soak-'));
  try {
    const chunks = Array.from({ length: jobs }, (_, j) => all.map((o, i) => ({ o, i })).filter(({ i }) => i % jobs === j));
    const outs = await Promise.all(chunks.map((chunk, j) => new Promise<{ i: number; r: T }[]>((resolve, reject) => {
      const inFile = join(dir, `in-${j}.json`);
      const outFile = join(dir, `out-${j}.json`);
      writeFileSync(inFile, JSON.stringify(chunk.map(({ o }) => o)));
      const child = spawn('npx', ['vite-node', 'scripts/soak.ts', '--', '--child', inFile, '--out', outFile, ...tuneArgs], { stdio: ['ignore', 'ignore', 'inherit'] });
      child.on('exit', (code) => {
        if (code !== 0) return reject(new Error(`soak job ${j + 1} exited ${code}`));
        const rs = JSON.parse(readFileSync(outFile, 'utf8')) as T[];
        resolve(rs.map((r, k) => ({ i: chunk[k]!.i, r })));
      });
    })));
    return outs.flat().sort((a, b) => a.i - b.i).map(({ r }) => r);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const jobs = Math.max(1, Math.min(opt('jobs', 1), selectedSpecs.length));
if (leaguePersonas) {
  const results: LeaguePersonaResult[] = [];
  if (jobs > 1) results.push(...await runInJobs<LeaguePersonaResult>(selectedSpecs, jobs));
  else for (const spec of selectedSpecs) results.push(await runLeaguePersona(spec));
  const machinePath = jsonOut ?? 'work/league-personas.json';
  const reportPath = str('report') ?? machinePath.replace(/\.json$/, '') + '.md';
  if (machinePath === reportPath) throw new Error('--json and --report must be different files');
  for (const path of [machinePath, reportPath]) mkdirSync(dirname(path), {recursive:true});
  const report = leaguePersonaMarkdown(results);
  writeFileSync(machinePath, JSON.stringify({
    schema: 1, careerMode: 'league', pack, seasons, seeds,
    ...(missions ? {missions} : {}), ...(climb ? {climb} : {}), ...(buildings ? {buildings} : {}),
    ...(shard ? {shard} : {}), ...(str('weeks') ? {weeks: opt('weeks', 1)} : {}),
    liveRivals, ...(quickRivals ? {quickRivals} : {}), tuning, match: measuredMatch(), results,
  }));
  writeFileSync(reportPath, report);
  console.log(report);
  console.log(`\nWrote ${machinePath} and ${reportPath}`);
  process.exit(results.some(r => r.problems.length) ? 1 : 0);
}
const results: SoakResult[] = jobs > 1 ? await runInJobs<SoakResult>(selectedSpecs, jobs) : selectedSpecs.map((o) => runSoak(o));

if (personaConfigs) {
  const baselinePath = str('baseline') ?? 'src/qa/personas/baseline.json';
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as PersonaBaseline;
  const comparison = compareBaseline(results, baseline);
  const match = measuredMatch();
  const report = personaReport(results, comparison, match);
  const machinePath = jsonOut ?? 'work/personas.json';
  const reportPath = str('report') ?? machinePath.replace(/\.json$/, '') + '.md';
  if (machinePath === reportPath) throw new Error('--json and --report must be different files');
  for (const path of [machinePath, reportPath]) mkdirSync(dirname(path), { recursive: true });
  const diaryDir = str('diary') ?? reportPath.replace(/\.md$/, '') + '-diary';
  mkdirSync(diaryDir, { recursive: true });
  for (const file of personaDiaryFiles(results)) writeFileSync(join(diaryDir, file.name), file.csv);
  const payload = { schema: 2, seasons, seeds, pack, match, ...(shard ? { shard } : {}), results, perRun: results.map(r => ({ seed: r.seed, persona: typeof r.persona === 'object' ? r.persona?.id : r.persona, difficulty: r.difficulty, summary: summarisePersonas([r])[0] })), summary: summarisePersonas(results), comparison };
  writeFileSync(machinePath, JSON.stringify(payload));
  const summaryPayload = { ...payload, results: results.map(r => {
    if (!r.career) return r;
    const { diary, cash, matches, ...career } = r.career;
    return { ...r, career: { ...career, diaryWeeks: diary.length, seasons: career.seasons.map(({ players, ...season }) => season) }, matchCount: matches.length, cashPoints: cash.length };
  }) };
  writeFileSync(machinePath.replace(/\.json$/, '.summary.json'), JSON.stringify(summaryPayload));
  writeFileSync(reportPath, report);
  console.log(`Match: ${match.quarters} x ${match.quarterMinutes} min = ${match.totalMinutes} min.`);
  const baselineOut = str('write-baseline');
  if (baselineOut) {
    mkdirSync(dirname(baselineOut), { recursive: true });
    writeFileSync(baselineOut, JSON.stringify(makeBaseline(results, `Persona harness baseline; ${seasons} seasons, ${seeds} seeds, ${pack}; ${match.quarters}x${match.quarterMinutes} min; weeks=${str('weeks') ?? 'whole seasons'}.`), null, 2));
  }
  console.log(report);
  console.log(`\nWrote ${machinePath}, ${reportPath} and ${diaryDir}`);
  process.exit(results.some(r => r.problems.length) ? 1 : 0);
}

const pad = (s: string | number, n: number): string => String(s).padStart(n);
const signed = (n: number, digits = 1): string => `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`;
const k = (n: number): string => `$${Math.round(n / 1000)}k`;
const modeLabel = (r: { mode: string; difficulty?: string }): string =>
  r.difficulty && r.difficulty !== 'normal' ? `${r.mode}/${r.difficulty[0]!.toUpperCase()}` : r.mode;

const pct = (n: number): string => `${Math.round(n * 100)}%`;

// One row per run; the record, finish, gap and signings columns are the last season's;
// fin (finals appearances of seasons played) and near (wins ÷ games against the
// three nearest-rated rivals, games in brackets) are the whole run's (N12.1), and so is
// forf (rounds forfeited with nobody fit, finding 20).
if (liveRivals) console.log('Rival rounds on the live sim (--live-rivals) in the fresh-game runs.');
if (tuneArgs.length) console.log(`Match knobs overridden (--tune): ${Object.entries(tuning).map(([key, v]) => `${key} = ${v}`).join(', ')}.`);
console.log(`${pad('seed', 7)} ${pad('mode', 9)} ${pad('seasons', 7)} ${pad('money', 9)} ${pad('minMoney', 9)} ${pad('squad', 5)} ${pad('pool', 5)} ${pad('KB', 6)} ${pad('rivals', 7)} ${pad('rep', 4)} ${pad('record', 8)} ${pad('margin', 6)} ${pad('pos', 3)} ${pad('forf', 4)} ${pad('fin', 4)} ${pad('near', 9)} ${pad('five', 5)} ${pad('rmean', 5)} ${pad('gap', 5)} ${pad('signed', 12)} ${pad('ms', 6)} problems`);
for (const r of results) {
  const last = r.seasons[r.seasons.length - 1];
  const minMoney = Math.min(...r.seasons.map((s) => s.minMoney));
  const nearGames = r.seasons.reduce((t, s) => t + s.nearRivalGames, 0);
  const nearWins = r.seasons.reduce((t, s) => t + Math.round(s.nearRivalWinRate * s.nearRivalGames), 0);
  console.log([
    pad(r.seed, 7), pad(modeLabel(r), 9), pad(r.seasons.length, 7),
    pad(last ? Math.round(last.money) : '-', 9), pad(Number.isFinite(minMoney) ? Math.round(minMoney) : '-', 9),
    pad(last?.squad ?? '-', 5), pad(last?.freeAgents ?? '-', 5), pad(last ? (last.saveBytes / 1024).toFixed(0) : '-', 6),
    pad(last ? `${last.rivalStrength[0]}-${last.rivalStrength[1]}` : '-', 7), pad(last?.reputation ?? '-', 4),
    pad(last ? `${last.wins}-${last.draws}-${last.losses}` : '-', 8), pad(last ? signed(last.marginPerGame) : '-', 6),
    pad(last?.ladderPosition ?? '-', 3), pad(r.seasons.reduce((t, s) => t + s.forfeits, 0), 4),
    pad(last ? `${r.seasons.filter((s) => s.madeFinals).length}/${r.seasons.length}` : '-', 4),
    pad(nearGames ? `${pct(nearWins / nearGames)} (${nearGames})` : '-', 9),
    pad(last ? last.bestFive.toFixed(1) : '-', 5), pad(last ? last.rivalMean.toFixed(1) : '-', 5),
    pad(last ? signed(last.bestFive - last.rivalMean) : '-', 5),
    pad(last ? (last.signings ? `${last.signings}×${last.signedOverall.toFixed(0)} ${k(last.signingFees)}` : '-') : '-', 12),
    pad(r.ms, 6),
    `${r.problems.length}${last?.sacked ? ' (sacked)' : ''}`,
  ].join(' '));
}

// Per-season averages over the seeds, by mode: the baseline for the parity work.
const summary = summariseSeasons(results);
if (summary.length) {
  console.log(`\nPer season, averaged over ${seeds} seeds of the fresh-game runs (record, margin a game, ladder finish, share in the top eight / premiers / sacked, rounds forfeited, finals appearances per run so far, the win rate against the three nearest-rated rivals (games in brackets), the player's best five v the rival mean, rival range, money, managed signings${liveRivals ? ', distinct offence/defence styles' : ''}). Start gap = best five − rival mean at week 1.`);
  console.log(`${pad('mode', 9)} ${pad('season', 6)} ${pad('runs', 4)} ${pad('record', 14)} ${pad('margin', 6)} ${pad('pos', 4)} ${pad('top8', 4)} ${pad('prem', 4)} ${pad('sack', 4)} ${pad('forf', 4)} ${pad('fin', 4)} ${pad('near', 10)} ${pad('five', 5)} ${pad('rmean', 5)} ${pad('gap', 5)} ${pad('range', 7)} ${pad('money', 7)} ${pad('signings', 18)} ${pad('start', 5)}${liveRivals ? ` ${pad('styles', 7)}` : ''}`);
  for (const s of summary) {
    console.log([
      pad(modeLabel(s), 9), pad(s.season, 6), pad(s.runs, 4),
      pad(`${s.wins.toFixed(1)}-${s.draws.toFixed(1)}-${s.losses.toFixed(1)}`, 14), pad(signed(s.marginPerGame), 6), pad(s.ladderPosition.toFixed(1), 4),
      pad(pct(s.finals), 4), pad(pct(s.premierships), 4), pad(pct(s.sacked), 4), pad(s.forfeits.toFixed(1), 4),
      pad(s.finalsAppearances.toFixed(1), 4), pad(s.nearRivalGames ? `${pct(s.nearRivalWinRate)} (${s.nearRivalGames})` : '-', 10),
      pad(s.bestFive.toFixed(1), 5), pad(s.rivalMean.toFixed(1), 5), pad(signed(s.gap), 5), pad(`${s.rivalRange[0]}-${s.rivalRange[1]}`, 7),
      pad(k(s.money), 7), pad(s.signings ? `${s.signings.toFixed(1)} at ${s.signedOverall.toFixed(0)} ovr, ${k(s.signingFees)}` : '-', 18),
      pad(signed(s.startGap), 5),
      ...(liveRivals ? [pad(`${s.offenceStyles.toFixed(1)}/${s.defenceStyles.toFixed(1)}`, 7)] : []),
    ].join(' '));
  }
}

// The season P&L by mode (N6, #161): where the money came from and went.
if (summary.length) {
  const ks = (n: number): string => (Math.abs(n) < 500 ? '0' : `${n < 0 ? '-' : '+'}${Math.round(Math.abs(n) / 1000)}k`);
  const cols: readonly [FinanceLine, string][] = [
    ['wages', 'wages'], ['upkeep', 'upkeep'], ['overhead', 'overhead'], ['sponsor', 'sponsor'], ['grant', 'grant'], ['gate', 'gates'], ['prize', 'prize'], ['boardGrant', 'board'],
    ['events', 'events'], ['transfers', 'transfers'], ['contracts', 'contracts'], ['facilities', 'facilities'], ['other', 'other'],
  ];
  console.log(`\nSeason P&L, averaged over ${seeds} seeds ($k a season; negative = spent). sponsor = Sponsor Board, grant = the reputation grant, board = objective grants, transfers = signing fees and sales, contracts = renewals and releases, facilities = build / upgrade / move / demolish. Net = Σ lines; money = the balance at the rollover.`);
  console.log(`${pad('mode', 9)} ${pad('season', 6)} ${cols.map(([, h]) => pad(h, 10)).join(' ')} ${pad('net', 7)} ${pad('money', 7)}`);
  for (const s of summary) {
    console.log([
      pad(modeLabel(s), 9), pad(s.season, 6),
      ...cols.map(([l]) => pad(ks(s.finance[l]), 10)),
      pad(ks(tallyNet(s.finance)), 7), pad(k(s.money), 7),
    ].join(' '));
  }
}

// Rival styles over the seasons (#249, N11): every rival-v-rival game on the live sim, each
// style's score (a win 1, a draw ½) against what its strength gaps alone predict.
if (liveRivals) {
  const games = results.flatMap((r) => r.styleGames ?? []);
  console.log(`\nRival styles in ${games.length} rival-v-rival games on the live sim (#249, N14.2).`);
  const mix = (key: 'offence' | 'defence'): string => {
    const rows = styleTable(games, key);
    const total = rows.reduce((t, r) => t + r.games, 0);
    return rows.map((r) => `${r.style} ${total ? Math.round((r.games / total) * 100) : 0}%`).join(', ');
  };
  console.log(`Offence mix: ${mix('offence') || '-'}`);
  console.log(`Defence mix: ${mix('defence') || '-'}`);
  console.log(`\nWins ÷ games at a level rating (clubs within ${STYLE_GAP_BAND} points as the week began). A draw is half a win. ! = more than ${LEVEL_OFF_MEAN * 100} points from even; logged for N13, not tuned here.`);
  for (const key of ['offence', 'defence'] as const) {
    console.log(`${pad(key, 11)} ${pad('games', 6)} ${pad('score', 6)} ${pad('off', 6)}`);
    const rows = levelWinRates(games, key);
    for (const row of rows) {
      const off = (row.score - 0.5) * 100;
      console.log([pad(row.style, 11), pad(row.games, 6), pad(pct(row.score), 6), pad(`${signed(off, 1)}${Math.abs(off) > LEVEL_OFF_MEAN * 100 ? '!' : ''}`, 6)].join(' '));
    }
    const logged = offTheLevelMean(rows);
    console.log(logged.length
      ? `Logged for N13 (${key}, level rating): ${logged.map((r) => `${r.style} ${pct(r.score)} over ${r.games} sides (${signed((r.score - 0.5) * 100)} pts)`).join('; ')}.`
      : `Logged for N13 (${key}, level rating): none more than 4 points from even.`);
  }
  console.log(`\nAgainst strength, every game (#249): each side's score against the score its strength gap predicts (the mean of every side with the same gap, in 2-point bands). * = beyond two standard errors. A difference over 4 points is logged for N13 too.`);
  for (const key of ['offence', 'defence'] as const) {
    console.log(`${pad(key, 11)} ${pad('games', 6)} ${pad('score', 6)} ${pad('expect', 6)} ${pad('diff', 6)} ${pad('se', 5)}`);
    const rows = styleTable(games, key);
    const wide: string[] = [];
    for (const row of rows) {
      const d = row.score - row.expected;
      console.log([pad(row.style, 11), pad(row.games, 6), pad(pct(row.score), 6), pad(pct(row.expected), 6), pad(`${signed(d * 100)}${Math.abs(d) > 2 * row.se ? '*' : ''}`, 6), pad((row.se * 100).toFixed(1), 5)].join(' '));
      if (Math.abs(d) > LEVEL_OFF_MEAN) wide.push(`${row.style} ${signed(d * 100)} over ${row.games} sides`);
    }
    console.log(wide.length
      ? `Logged for N13 (${key}, against strength): ${wide.join('; ')}.`
      : `Logged for N13 (${key}, against strength): none more than 4 points from the strength-adjusted mean.`);
  }
  console.log(`\nThe five each side fielded (#322): strength is the best five of the whole squad, injured men too; the fielded five is the one the coach picks from his fit men, and the style is read from it. Short = strength − fielded, a side's mean. Level = wins ÷ games when the two fielded fives were within ${STYLE_GAP_BAND} points.`);
  for (const key of ['offence', 'defence'] as const) {
    console.log(`${pad(key, 11)} ${pad('sides', 6)} ${pad('short', 6)} ${pad('level', 6)} ${pad('score', 6)}`);
    for (const row of fieldedTable(games, key)) {
      console.log([pad(row.style, 11), pad(row.sides, 6), pad(row.shortfall.toFixed(2), 6), pad(row.level, 6), pad(pct(row.levelScore), 6)].join(' '));
    }
  }
}

const agencyReport = agency ? careerAgencyReport(results) : undefined;
if (agencyReport) console.log(`\n${careerAgencyMarkdown(agencyReport)}`);

if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify({ seasons, seeds, liveRivals, tuning, ...(shard ? { shard } : {}), ...(agencyReport ? { agency: agencyReport } : {}), results, summary }, null, 1));
  console.log(`\nWrote ${jsonOut}`);
}

// Forfeits are the game working as written (a club with nobody fit forfeits), not a problem;
// but a run that forfeits whole seasons says the manager can't keep a squad (finding 20).
const forfeiting = results.filter((r) => r.seasons.some((s) => s.forfeits > 0));
if (forfeiting.length) {
  const by = new Map<string, number>();
  for (const r of forfeiting) {
    const label = modeLabel(r);
    by.set(label, (by.get(label) ?? 0) + 1);
  }
  const whole = results.filter((r) => r.seasons.some((s) => s.forfeits > 0 && s.forfeits >= s.wins + s.draws + s.losses)).length;
  console.log(`\nForfeits: ${forfeiting.length} of ${results.length} runs forfeited rounds (${[...by].map(([m, n]) => `${m} ${n}`).join(', ')}); ${whole} forfeited a whole season.`);
} else console.log(`\nForfeits: none in ${results.length} runs.`);

// The agency report already includes each run's problems with its seed and mode.
const all = agencyReport ? agencyReport.problems : results.flatMap((r) =>
  r.problems.map((p) => `seed ${r.seed} ${r.mode}: ${p}`));
console.log(all.length ? `\n${all.length} problems:\n${all.join('\n')}` : '\nNo problems.');
process.exit(all.length ? 1 : 0);
