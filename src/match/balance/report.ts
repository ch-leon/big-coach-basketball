// src/match/balance/report.ts — write an experiment up: per scenario, one row
// per variant with the headline numbers, the §7 target bands marked, and the
// change against the baseline (or a previous run) flagged when it is bigger
// than luck would explain. Pure: results in, Markdown out.
import { ROLES } from '../league/roles';
import { ATTACK_PRESETS, DEFENCE_PRESETS, PRESET_LABEL } from '../league/presets';
import { STAND_OUTCOMES } from '../league/goalLineStand';
import { SIDE_COUNTS, MATCH_MINUTES, stat, type CellResult, type CountKey, type MatchSample, type Stat, type WatchStats } from './measure';
import { LAST_TACKLES, ORIGINS, TAP_ORIGINS } from './watch';

/**
 * §7 balance targets per full Nines match, both sides combined. Tackles, line
 * breaks and kicks are at the sim's tempo (a tackle every 5–7 s of game clock,
 * Phase 3, assumed pending Leon); the rest as first set.
 */
export const BANDS: Partial<Record<CountKey, readonly [number, number]>> = {
  // Counts scaled ×7/9 with the half (9 → 7). Completion is a share, so it stays.
  tackles: [117, 163],
  lineBreaks: [10, 19],
  offloads: [6, 11],
  errors: [8, 12],
  kicks: [16, 25],
  tries: [4, 7],
  completion: [70, 80],
  grubberTries: [0.2, 0.3],
  grubberRepeats: [0.05, 0.3],
  grubberDropouts: [0, 0.15],
};

/** The columns of the summary table. */
const COLUMNS: readonly CountKey[] = ['tackles', 'lineBreaks', 'breaks', 'lateBusts', 'offloads', 'errors', 'kicks', 'tries', 'bonusTries', 'points', 'bigHits', 'runDowns', 'heldUp', 'heldUpMatches', 'dummyPasses', 'dummyBites', 'dummyBreaks', 'dummyTries', 'gassed', 'subs', 'goals', 'fieldGoals', 'touchFinds', 'fortyTwenties', 'deadBalls', 'kickMetres', 'penalties', 'penaltiesWaived', 'sixAgains', 'penaltyGoals', 'scuffles', 'sinBins', 'shortMin', 'binSwing', 'lostInContact', 'injuries', 'completion', 'grubbers', 'grubberTries', 'grubberRepeats', 'grubberDropouts', 'grubberTurnovers'];

/** ✓ inside the §7 band, ↑ above, ↓ below, '' when the metric has no band. */
export function bandMark(key: CountKey, v: number): string {
  const b = BANDS[key];
  if (!b) return '';
  return v < b[0] ? '↓' : v > b[1] ? '↑' : '✓';
}

/** Fewer matches than this per row and the luck estimate itself is too shaky to flag anything. */
export const MIN_SEEDS_TO_FLAG = 8;

/**
 * The change from `base` to `cur`, flagged when it is beyond luck: more than
 * two standard errors of the difference. "+3.1*" is real, "+0.4" is noise.
 * `flag` false (too few matches) never marks.
 */
export function delta(cur: { mean: number; se: number }, base: { mean: number; se: number }, flag = true): string {
  const d = cur.mean - base.mean;
  const se = Math.sqrt(cur.se ** 2 + base.se ** 2);
  const s = `${d >= 0 ? '+' : ''}${d.toFixed(1)}`;
  return flag && se > 0 && Math.abs(d) > 2 * se ? `${s}*` : s;
}

/** Try origins' headings. */
const ORIGIN_LABEL: Record<(typeof ORIGINS)[number], string> = { kick: 'kick', setPlay: 'set play', offload: 'offload', break: 'break 20 m+', drive: 'drive <5 m', other: 'other' };

const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** A tenth. Side win is read against the 42–58% band; retain a tenth when reading endpoints. */
const pct1 = (v: number): string => `${(v * 100).toFixed(1)}%`;
const legsEnd = (r: CellResult): string => {
  const l = r.legs[r.legs.length - 1];
  return l ? `${pct(l.home)}/${pct(l.away)}` : '—';
};

export interface ReportInput {
  plan: { name: string; description?: string; seeds: number; minutes?: number; report?: 'matrix' };
  /** Commit, branch and date the run was made on. */
  meta: Record<string, string>;
  results: readonly CellResult[];
  /** A previous run's results to compare with (same variant and scenario names). */
  previous?: readonly CellResult[];
}

export function reportMarkdown(r: ReportInput): string {
  const out: string[] = [];
  out.push(`# Balance: ${r.plan.name}`, '');
  if (r.plan.description) out.push(r.plan.description, '');
  out.push(Object.entries(r.meta).map(([k, v]) => `**${k}** ${v}`).join(' · '), '');
  if (r.plan.report === 'matrix') {
    out.push(...matrixReport(r.results));
    const secs = r.results.reduce((a, x) => a + x.ms, 0) / 1000;
    out.push(`_${r.results.length} cells in ${secs.toFixed(0)} s._`, '');
    return out.join('\n');
  }
  out.push(
    `${r.plan.seeds} matches per row, ${r.plan.minutes ? `${r.plan.minutes}-minute stretches, counts scaled to a ${MATCH_MINUTES}-minute match` : `whole matches (two ${MATCH_MINUTES / 2}-minute halves)`}; counts are both sides. Wins are on points. ` +
      `✓ inside the §7 target, ↑ above, ↓ below. A change marked * is bigger than luck explains (over 2 standard errors, flagged only with ${MIN_SEEDS_TO_FLAG}+ matches a row); unmarked ones may be noise.`,
    '',
    'Penalties count whistles, including recalls. penaltiesWaived counts offsides where the referee called advantage over.',
    '',
  );
  out.push(...weeklyFatigueTable(r.results), ...draftTrialTable(r.results));
  const scenarios = [...new Set(r.results.map((x) => x.scenario))];
  for (const sc of scenarios) {
    const rows = r.results.filter((x) => x.scenario === sc);
    const base = rows.find((x) => x.variant === 'baseline') ?? rows[0]!;
    out.push(`## ${sc}`, '');
    if (base.minutes !== (r.plan.minutes ?? MATCH_MINUTES)) out.push(`_${base.minutes}-minute stretch, counts scaled to ${MATCH_MINUTES}._`, '');
    if (base.seeds !== r.plan.seeds) out.push(`_${base.seeds} matches in this row (the plan's other rows use ${r.plan.seeds})._`, '');
    const tracked = rows.some((x) => x.trackedWin !== undefined);
    if (tracked && base.trackedSeeds && base.trackedSeeds !== base.seeds) {
      out.push(`_Side win is the tracked side over ${base.trackedSeeds} matches, both ways round. The other columns are the matchup as written (${base.seeds})._`, '');
    }
    if (base.winger) {
      const baseline = base.winger;
      out.push('### Winger and team win rate', '',
        '| Variant | Winger tries per match | Winger line breaks per match | Side win |',
        '|---|---:|---:|---:|');
      for (const row of rows) {
        if (!row.winger || row.trackedWin === undefined) continue;
        const canFlag = Math.min(row.trackedSeeds ?? 0, base.trackedSeeds ?? 0) >= MIN_SEEDS_TO_FLAG;
        const metric = (key: keyof typeof baseline): string => {
          const value = row.winger![key];
          return `${value.mean.toFixed(3)}${row === base ? '' : ` (${delta(value, baseline[key], canFlag)})`}`;
        };
        out.push(`| ${row.variant} | ${metric('tries')} | ${metric('lineBreaks')} | ${pct1(row.trackedWin)} |`);
      }
      out.push('');
    }
    const columns: CountKey[] = [...COLUMNS];
    if (base.counts.cleanBreaks) columns.splice(columns.indexOf('lineBreaks') + 1, 0, 'cleanBreaks');
    if (base.counts.stands) columns.push('stands', 'ankleTaps', 'savesOrHolds', 'bombLeft', 'bombRight', 'fiveEighthKicks', 'fullbackKicks', 'multiKickerSides', 'lastLong', 'lastBomb', 'lastCross', 'lastChip', 'lastGrubber');
    if (base.counts.bombDuels) columns.push('bombDuels', 'crossFieldDuels');
    if (base.counts.kickingPlayers) columns.push('kickingPlayers', 'sidesWithTwoKicks', 'bothSidesShared');
    if (base.counts.trySavers) columns.push('trySavers', 'coverMisses');
    if (base.counts.elapsedSeconds) columns.push('scrumsKnockOn', 'scrumsForwardPass', 'scrumRetains', 'scrumSteals', 'possession', 'elapsedSeconds');
    // Ball-watching (#1203): shown once any row has a lapse, so the baseline's zeros sit beside them.
    if (rows.some((x) => x.counts.lapses?.mean)) columns.push('lapses', 'lapsesCaught', 'lapseBreaks', 'lapseTries');
    out.push(`| Variant | ${columns.join(' | ')} | Home win |${tracked ? ' Side win |' : ''} Wrestle s | Legs end H/A |`);
    out.push(`|---|${columns.map(() => '---:').join('|')}|---:|${tracked ? '---:|' : ''}---:|---:|`);
    for (const row of rows) {
      const cells = columns.map((k) => {
        const v = row.counts[k];
        if (!v) return '—';
        const mark = bandMark(k, v.mean);
        const baseCount = base.counts[k];
        const d = row !== base && baseCount ? ` (${delta(v, baseCount, Math.min(row.seeds, base.seeds) >= MIN_SEEDS_TO_FLAG)})` : '';
        return `${v.mean.toFixed(k.startsWith('grubber') ? 3 : 1)}${mark ? ` ${mark}` : ''}${d}`;
      });
      const side = tracked
        ? ` ${row.trackedWin === undefined ? '—' : `${pct1(row.trackedWin)}${row.trackedDraw ? ` (${pct1(row.trackedDraw)} drawn)` : ''}`} |`
        : '';
      out.push(`| ${row.variant} | ${cells.join(' | ')} | ${pct(row.homeWin)}${row.draw > 0 ? ` (${pct(row.draw)} drawn)` : ''} |${side} ${row.wrestleSecs.toFixed(2)} | ${legsEnd(row)} |`);
    }
    out.push('');
    out.push(...breakRunTable(rows), ...watchTable(rows, base), ...tapTable(rows), ...goalLineTable(rows));
    const prev = r.previous?.filter((x) => x.scenario === sc) ?? [];
    if (prev.length) {
      for (const row of rows) {
        const prior = prev.find(x => x.variant === row.variant);
        if (prior?.counts.stands && row.counts.stands) out.push(...eventComparison(prior, row));
      }
      const moved: string[] = [];
      for (const row of rows) {
        const p = prev.find((x) => x.variant === row.variant);
        if (!p) continue;
        for (const k of columns) {
          // A run from before a metric existed has nothing to compare it with.
          const before = p.counts[k];
          const after = row.counts[k];
          if (!before || !after) continue;
          const d = delta(after, before, Math.min(row.seeds, p.seeds) >= MIN_SEEDS_TO_FLAG);
          if (d.endsWith('*')) moved.push(`${row.variant}: ${k} ${before.mean.toFixed(1)} → ${after.mean.toFixed(1)} (${d})`);
        }
      }
      out.push(moved.length ? `**Changed since the previous run:** ${moved.join('; ')}` : '**Changed since the previous run:** nothing beyond noise.', '');
    }
  }
  const secs = r.results.reduce((a, x) => a + x.ms, 0) / 1000;
  out.push(`_${r.results.length} cells in ${secs.toFixed(0)} s._`, '');
  return out.join('\n');
}

/** Raw per-match results, including the reverse fixture when a plan asks for it. */
function breakRunTable(rows: readonly CellResult[]): string[] {
  if (!rows.some((r) => r.matchSamples?.length)) return [];
  const lines = [
    '### Breaks and finishes across all recorded fixtures', '',
    'Both teams combined, including the reverse match when played. Close means within six points with a minute left.', '',
    '| Variant | Matches | Clean breaks | Another 10 m clear | Fullback first | Tries | Points | No tries | Close | Final margin | Offloads |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const { variant, matchSamples: samples } of rows) {
    if (!samples?.length) continue;
    const mean = (value: (sample: MatchSample) => number) => stat(samples.map(value)).mean;
    const values = [
      variant, samples.length, mean(s => s.cleanBreaks).toFixed(2), mean(s => s.clearRun10).toFixed(2),
      mean(s => s.fullbackFirst).toFixed(2), mean(s => s.tries).toFixed(2), mean(s => s.points).toFixed(2),
      pct1(mean(s => Number(!s.tries))), pct1(mean(s => s.closeLate)),
      mean(s => Math.abs(s.homeMargin)).toFixed(2), mean(s => s.offloads).toFixed(2),
    ];
    lines.push('| ' + values.join(' | ') + ' |');
  }
  return [...lines, ''];
}

function eventComparison(before: CellResult, after: CellResult): string[] {
  const metrics: CountKey[] = ['points', 'tries', 'trySavers', 'ankleTaps', 'heldUp', 'stands', 'dropOuts',
    'sinBins', 'fortyTwenties', 'bombDuels', 'crossFieldDuels', 'lastLong', 'lastBomb', 'lastCross', 'lastGrubber', 'lastChip'];
  const rows = [before, after].map((r, i) => {
    const last = r.watch?.lastTackles;
    const total = last ? last.kick.mean + last.run.mean + last.pass.mean : 0;
    const mix = LAST_TACKLES.map(k => last && total ? pct1(last[k].mean / total) : '—');
    return [i ? 'After' : 'Before', r.seeds, pct1(r.homeWin), ...metrics.map(k => r.counts[k]?.mean.toFixed(3) ?? '—'), ...mix];
  });
  const headings = ['Run', 'Matches', 'Home wins', ...metrics, 'Kick %', 'Run %', 'Pass %'];
  return [
    `**${after.variant} per match** (ankle taps included in try-savers, drop goals included in kick share)`, '',
    `| ${headings.join(' | ')} |`, `|---|${'---:|'.repeat(headings.length - 1)}`,
    ...rows.map(row => `| ${row.join(' | ')} |`), '',
  ];
}

/** Raw opportunity counts per disjoint group; never substitute zero for an empty rate. */
function draftTrialTable(rows: readonly CellResult[]): string[] {
  const trials = rows.filter(row => row.cardWeekDraft);
  if (!trials.length) return [];
  const out = ['## Card Week draft choices', '',
    '| Scenario | Match seeds | Opportunities | Catches | Useful wing carries | Matched opportunities | Matched positive carries | Fullback m | All receiver m | Other receiver catches on offloads | No release | Spills | Turnovers | Wing carries / opportunity | Fullback m / opportunity |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const row of trials) {
    const samples = row.cardWeekDraft!.samples;
    // The predeclared comparison uses 1–20 and 21–40. Keep each subsequent 20 separate on extension.
    for (let i = 0; i < samples.length; i += 20) {
      const group = samples.slice(i, i + 20);
      const sum = (key: Exclude<keyof typeof group[number], 'moment'>) => group.reduce((n, s) => n + s[key], 0);
      const n = sum('opportunities');
      const useful = sum('usefulWingCarries');
      const fullback = sum('fullbackMetres');
      out.push('| ' + [row.scenario, group[0]!.seed + '–' + group[group.length - 1]!.seed, n, sum('catches'),
        useful, sum('matchedOpportunities'), sum('usefulMatchedCarries'), fullback, sum('allMetres'), sum('fallbackCatches'), sum('noRelease'), sum('spills'), sum('turnovers'),
        n ? (useful / n).toFixed(3) : '—', n ? (fullback / n).toFixed(3) : '—'].join(' | ') + ' |');
    }
  }
  for (const trial of trials) {
    const { info, conditions, samples } = trial.cardWeekDraft!;
    const lineup = info.lineup.map((name, slot) => `${ROLES[slot]?.name ?? slot} ${name}`).join(', ');
    const example = samples.find(sample => sample.moment);
    out.push('', `### ${trial.scenario} (${trial.variant})`, '',
      `Career seed ${info.careerSeed}, draw RNG ${info.drawRng}. Selected ${info.card} — ${info.name} (OVR ${info.overall}).`,
      `Partner ${info.partner}${info.partnerAvailable === false ? ' (unavailable)' : ''}. Starting nine in slot order: ${lineup}.`);
    if (conditions) out.push(conditions);
    if (example) out.push(`Matched carry on match seed ${example.seed}: ${example.moment}`);
    const freq = info.offloadOffers;
    if (freq) out.push(`For this fixed career, squad, equipped playbook and level-one Coach’s Office, ${freq.jets} of ${freq.draws} ordinary five-card draws offered a Common Jets fullback; ${freq.fullbacks} offered any Common fullback.`);
  }
  return [...out, ''];
}

function weeklyFatigueTable(rows: readonly CellResult[]): string[] {
  const samples = rows.flatMap(row => Object.entries(row.weeklyFatigue ?? {}).map(([side, target]) => ({ row, side, ...target })));
  if (!samples.length) return [];
  const out = [
    '## Tracked starter injuries', '',
    'Injured matches in the written orientation. A paired change compares each seed with the matching fresh scenario in this plan.',
    '',
    '| Scenario | Variant | Starter | Fatigue | Injured | Rate | Paired change (pp) |',
    '|---|---|---|---:|---:|---:|---:|',
  ];
  for (const s of samples) {
    const injuries = s.hurt.filter(Boolean).length;
    const control = s.compareWith && samples.find(c => c.row.scenario === s.compareWith
      && c.row.variant === s.row.variant && c.side === s.side && c.hurt.length === s.hurt.length);
    const paired = control && s.points > 0
      ? delta(stat(s.hurt.map((hurt, i) => 100 * (Number(hurt) - Number(control.hurt[i])))),
        { mean: 0, se: 0 }, s.hurt.length >= MIN_SEEDS_TO_FLAG)
      : '—';
    out.push(`| ${s.row.scenario} | ${s.row.variant} | ${s.side} ${s.position} | ${s.points} | ${injuries}/${s.hurt.length} | ${pct1(injuries / s.hurt.length)} | ${paired} |`);
  }
  return [...out, ''];
}

/** Raw samples keep repeat sets visible even in large or shortened runs. */
function goalLineTable(rows: readonly CellResult[]): string[] {
  if (!rows.some((row) => row.goalLine)) return [];
  const out = [
    `| Variant | Starts inside 20 | Min sets | Stands | Matches with a stand | ${STAND_OUTCOMES.join(' | ')} | Unfinished |`,
    `|---|---:|---:|---:|---:|${STAND_OUTCOMES.map(() => '---:').join('|')}|---:|`,
  ];
  for (const row of rows) {
    const stats = row.goalLine;
    if (!stats) {
      out.push(`| ${row.variant} | ${Array(STAND_OUTCOMES.length + 5).fill('—').join(' | ')} |`);
      continue;
    }
    const outcomes = STAND_OUTCOMES.map((kind) => stats.outcomes[kind]);
    const total = outcomes.reduce((n, count) => n + count, stats.unfinished);
    out.push(`| ${row.variant} | ${stats.starts} | ${stats.minSets ?? '—'} | ${total} | ${stats.matches}/${row.seeds} (${pct1(stats.matches / row.seeds)}) | ${outcomes.join(' | ')} | ${stats.unfinished} |`);
  }
  out.push('', '_Goal-line stands are raw counts in the written matchup. Each passage counts once when the attacking side earns the required consecutive starts inside the opposition 20._', '');
  return out;
}

/**
 * A set of per-match counts as shares of their total, in percent. The standard
 * error treats the events (tries, last tackles) as independent draws, which is
 * all a share of a few per match can claim; `matches` is how many matches the
 * counts came over and `minutes` how long each was (a stretch's counts are
 * scaled, its events are not).
 */
export function sharesOf<K extends string>(counts: Record<K, Stat>, keys: readonly K[], matches: number, minutes: number): { shares: Record<K, Stat>; perMatch: number } {
  const total = keys.reduce((a, k) => a + counts[k].mean, 0);
  const n = total * matches * (minutes / MATCH_MINUTES);
  const shares = Object.fromEntries(keys.map((k) => {
    const p = total > 0 ? counts[k].mean / total : 0;
    return [k, { mean: 100 * p, se: n > 0 ? 100 * Math.sqrt((p * (1 - p)) / n) : 0 }];
  })) as Record<K, Stat>;
  return { shares, perMatch: total };
}

const pctStat = (s: Stat): Stat => ({ mean: s.mean * 100, se: s.se * 100 });

/** The watchability columns, in order: header, and the value of each for one result (undefined when it predates them). */
const WATCH_COLUMNS: readonly { head: string; digits: number; get: (w: WatchStats, r: CellResult) => Stat | undefined }[] = [
  { head: 'Lead changes', digits: 2, get: (w) => w.flow.leadChanges },
  { head: 'Within 6, 1 min out %', digits: 0, get: (w) => pctStat(w.flow.closeLate) },
  { head: 'Decided last min %', digits: 0, get: (w) => pctStat(w.flow.decidedLate) },
  { head: 'Winner\'s biggest deficit', digits: 1, get: (w) => w.flow.comeback },
  { head: 'Eligible dart %', digits: 1, get: (w) => w.markerDarts?.all.attempts ? w.markerDarts.all.rate : undefined },
  { head: 'Fresh marker dart %', digits: 1, get: (w) => w.markerDarts?.fresh.attempts ? w.markerDarts.fresh.rate : undefined },
  { head: 'Tired marker dart %', digits: 1, get: (w) => w.markerDarts?.tired.attempts ? w.markerDarts.tired.rate : undefined },
  { head: 'Early line breaks', digits: 2, get: (w) => w.breakWindows?.early },
  { head: 'Late line breaks', digits: 2, get: (w) => w.breakWindows?.late },
  ...ORIGINS.map((k) => ({ head: `Try ${ORIGIN_LABEL[k]} %`, digits: 0, get: (w: WatchStats, r: CellResult) => sharesOf(w.origins, ORIGINS, r.seeds, r.minutes).shares[k] })),
  ...LAST_TACKLES.map((k) => ({ head: `Last tackle ${k} %`, digits: 0, get: (w: WatchStats, r: CellResult) => sharesOf(w.lastTackles, LAST_TACKLES, r.seeds, r.minutes).shares[k] })),
  // Who took the dummy-half's ball (#649); a dash in results from before it.
  { head: '1st receiver same man %', digits: 0, get: (w) => w.receivers?.sameMan },
  { head: '1st receiver slots', digits: 1, get: (w) => w.receivers?.slots },
  // Kicks on the second-last tackle and where a won ball's set starts (#650); a dash in results from before it.
  { head: '2nd-last kicks', digits: 2, get: (w) => w.territory?.earlyKicks },
  { head: 'Set start m to go', digits: 1, get: (w) => w.territory?.startM },
  { head: 'Long return m', digits: 1, get: (w) => w.kickReturns?.long.count ? w.kickReturns.long.metres : undefined },
  { head: 'Bomb return m', digits: 1, get: (w) => w.kickReturns?.bomb.count ? w.kickReturns.bomb.metres : undefined },
];

/** The watchability table for one scenario's rows, or nothing when none of them has the measures (a run from before #648). */
function watchTable(rows: readonly CellResult[], base: CellResult): string[] {
  if (!rows.some((x) => x.watch)) return [];
  const out: string[] = [];
  out.push(`| Variant | ${WATCH_COLUMNS.map((c) => c.head).join(' | ')} |`, `|---|${WATCH_COLUMNS.map(() => '---:').join('|')}|`);
  for (const row of rows) {
    const cells = WATCH_COLUMNS.map((c) => {
      const v = row.watch ? c.get(row.watch, row) : undefined;
      if (!v) return '—';
      const b = base.watch ? c.get(base.watch, base) : undefined;
      const d = row === base || !b ? '' : ` (${delta(v, b, Math.min(row.seeds, base.seeds) >= MIN_SEEDS_TO_FLAG)})`;
      return `${v.mean.toFixed(c.digits)}${d}`;
    });
    out.push(`| ${row.variant} | ${cells.join(' | ')} |`);
  }
  const w = base.watch;
  if (w) {
    out.push('', `_Tries ${sharesOf(w.origins, ORIGINS, base.seeds, base.minutes).perMatch.toFixed(1)} and last tackles ${sharesOf(w.lastTackles, LAST_TACKLES, base.seeds, base.minutes).perMatch.toFixed(1)} a match in the baseline row. Origins and last-tackle plays are shares of those; their ± test treats each try or last tackle as an independent draw. The attribution rules are in balance/README.md._`);
  }
  out.push('');
  return out;
}

/** Same-origin comparisons in the written orientation, using the pooled tap counts. */
function tapTable(rows: readonly CellResult[]): string[] {
  if (!rows.some(row => row.watch?.taps)) return [];
  const out = [
    '| Variant | Tap mark | Quick / all | Quick % | Quick first play m (n) | Ordinary first play m (n) | Quick breaks | Ordinary breaks |',
    '|---|---|---:|---:|---:|---:|---:|---:|',
  ];
  for (const row of rows) {
    const taps = row.watch?.taps;
    if (!taps) continue;
    for (const origin of TAP_ORIGINS) {
      const { quick, ordinary } = taps[origin];
      const all = quick.taps + ordinary.taps;
      const metres = (sample: typeof quick) => sample.completed ? `${(sample.metres / sample.completed).toFixed(1)} (${sample.completed})` : '—';
      const breaks = (sample: typeof quick) => sample.completed ? `${sample.breaks}/${sample.completed}` : '—';
      out.push(`| ${row.variant} | ${origin} | ${quick.taps}/${all} | ${all ? pct1(quick.taps / all) : '—'} | ${metres(quick)} | ${metres(ordinary)} | ${breaks(quick)} | ${breaks(ordinary)} |`);
    }
  }
  out.push('');
  return out;
}

/** Opt-in counter report. Matrix rows use the documented `<attack> v <defence>` names. */
function matrixReport(results: readonly CellResult[]): string[] {
  const out: string[] = [];
  const share = (s: Stat | undefined): string => s ? `${pct1(s.mean)} ± ${pct1(s.se)}` : '—';
  const variants = [...new Set(results.map((r) => r.variant))];
  out.push('Points share = wins + half draws; ± is one sample standard error over matches. Tracked/opponent counts pool both orientations when bothWays is set; the legacy pooled counts remain the written orientation.', '');
  for (const variant of variants) {
    const rows = results.filter((r) => r.variant === variant);
    out.push(`## Attack × defence points share — ${variant}`, '');
    out.push(`| Attack | ${DEFENCE_PRESETS.map((d) => PRESET_LABEL[d]).join(' | ')} |`);
    out.push('|---|---:|---:|---:|');
    for (const attack of ATTACK_PRESETS) {
      out.push(`| ${PRESET_LABEL[attack]} | ${DEFENCE_PRESETS.map((defence) => share(rows.find((r) => r.scenario === `${attack} v ${defence}`)?.pointsShare)).join(' | ')} |`);
    }
    out.push('', `## Tracked-side rows — ${variant}`, '');
    out.push('| Scenario | Matches | Points share ± SE |', '|---|---:|---:|');
    for (const row of rows) out.push(`| ${row.scenario} | ${row.trackedSeeds ?? '—'} | ${share(row.pointsShare)} |`);
    out.push('', `## Per-side counts — ${variant}`, '', `| Scenario | Side | ${SIDE_COUNTS.join(' | ')} |`, `|---|---|${SIDE_COUNTS.map(() => '---:').join('|')}|`);
    for (const row of rows) {
      for (const [side, counts] of [['tracked', row.trackedCounts], ['opponent', row.opponentCounts]] as const) {
        if (counts) out.push(`| ${row.scenario} | ${side} | ${SIDE_COUNTS.map((k) => counts[k].mean.toFixed(1)).join(' | ')} |`);
      }
    }
    out.push('');
  }
  return out;
}
