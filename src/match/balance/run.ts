// src/match/balance/run.ts — the balance harness's run loop, for any sport
// (balance/README.md): read a plan, expand it to cells, play each cell over
// its seeds and write the run directory. The sport brings its own parts (see
// `Sport`); scripts/balance.ts is rugby league's entry.
//
// Each finished cell is appended to <run>/results*.jsonl at once, so a run that
// is stopped keeps what it did and --resume carries on from there (with or
// without --jobs). The report (<run>/report.md) is rewritten after every cell.
// A cell that throws stops its process and is named; a run that ends with any
// cell unplayed exits 1, so a crash never passes for a finished run (#1608).
// Node only: no game code imports this, so it stays out of the browser bundle.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { cellKey, cellsOf, type Cell, type SweepPlan } from './sweep';

/** What the loop needs of a cell's result; the rest is the sport's. */
export interface CellRow {
  variant: string;
  scenario: string;
  /** Wall-clock milliseconds the cell took. */
  ms: number;
}

/** A sport's parts of the harness. */
export interface Sport<P extends SweepPlan<{ name: string }>, R extends CellRow> {
  /** The entry script, which --jobs starts once per worker (it calls runBalance with this sport). */
  script: string;
  /** Problems with a plan, one line each (empty when it is fine). */
  checkPlan(plan: P): string[];
  /** Play one cell over its seeds. */
  measure(cell: Cell<P['scenarios'][number]>, plan: P): R | Promise<R>;
  /** The run's report.md. */
  report(input: { plan: P; meta: Record<string, string>; results: readonly R[]; previous?: readonly R[] }): string;
  /** Every knob and its current value, for --list. */
  knobs(): readonly { path: string; value: number }[];
}

/** Run the harness on the command line's arguments; resolves to the exit code. */
export async function runBalance<P extends SweepPlan<{ name: string }>, R extends CellRow>(sport: Sport<P, R>, argv: readonly string[]): Promise<number> {
  const args = argv.filter((a) => a !== '--');
  const flag = (name: string): boolean => args.includes(`--${name}`);
  const opt = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const die = (msg: string): number => {
    console.error(msg);
    return 1;
  };

  if (flag('list')) {
    for (const k of sport.knobs()) console.log(`${k.path} = ${k.value}`);
    return 0;
  }

  const resume = opt('resume');
  /** A worker started by --jobs: "i/N" runs every Nth of the plan's cells from i, less those done. */
  const shard = opt('shard');
  const jobs = Math.max(1, Number(opt('jobs') ?? 1) || 1);
  const planPath = resume ? join(resume, 'plan.json') : opt('plan');
  if (!planPath) return die('Usage: npm run balance -- --plan <file.json> | --resume <run dir> | --list');
  if (!existsSync(planPath)) return die(`No such plan: ${planPath}`);
  const plan: P = JSON.parse(readFileSync(planPath, 'utf8'));
  if (!resume) {
    if (opt('seeds')) plan.seeds = Number(opt('seeds'));
    if (opt('minutes')) plan.minutes = Number(opt('minutes'));
  }
  const errs = sport.checkPlan(plan);
  if (errs.length) return die(`Plan has problems:\n  ${errs.join('\n  ')}`);
  const cells = cellsOf(plan);
  if (flag('check')) {
    console.log(`OK: ${cells.length} cells (${cells.length / plan.scenarios.length} variants × ${plan.scenarios.length} scenarios) × ${plan.seeds} seeds × ${plan.minutes ? `${plan.minutes} min` : 'whole matches'}`);
    return 0;
  }

  const git = (cmd: string): string => {
    try {
      return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      return '?';
    }
  };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const slug = plan.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  /** A fresh run never lands in an existing folder (that would silently reuse its results): add -2, -3… if it must. */
  const freshDir = (base: string): string => {
    let d = base;
    for (let i = 2; existsSync(d); i++) d = `${base}-${i}`;
    return d;
  };
  const dir = resume ?? freshDir(join(opt('out') ?? 'balance/runs', `${stamp}-${slug}`));
  mkdirSync(dir, { recursive: true });
  const shardIdx = shard ? Number(shard.split('/')[0]) : -1;
  const shardN = shard ? Number(shard.split('/')[1]) : 1;
  const resultsPath = join(dir, shard ? `results.shard-${shardIdx}.jsonl` : 'results.jsonl');
  const metaPath = join(dir, 'meta.json');
  if (!resume) {
    writeFileSync(join(dir, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
    const dirty = git('status --porcelain -- src') ? ' (uncommitted changes)' : '';
    writeFileSync(metaPath, `${JSON.stringify({ commit: `${git('rev-parse --short HEAD')}${dirty}`, branch: git('rev-parse --abbrev-ref HEAD'), started: new Date().toISOString() }, null, 2)}\n`);
  }
  const meta: Record<string, string> = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
  const readFile = (p: string): R[] => (existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as R) : []);
  /** A run's results: results.jsonl plus any workers' shard files, in plan order. */
  const order = new Map(cells.map((c, i) => [cellKey(c), i]));
  const keyOf = (r: R): string => cellKey({ variant: { name: r.variant }, scenario: { name: r.scenario } });
  const readRun = (d: string): R[] =>
    existsSync(d) ? readdirSync(d).filter((f) => /^results(\.shard-\d+)?\.jsonl$/.test(f)).flatMap((f) => readFile(join(d, f))) : [];
  const sorted = (rs: R[]): R[] => rs.sort((a, b) => (order.get(keyOf(a)) ?? 1e9) - (order.get(keyOf(b)) ?? 1e9));
  const results = sorted(readRun(dir));
  const prevArg = opt('previous');
  const previous = prevArg ? (prevArg.endsWith('.jsonl') ? readFile(prevArg) : readRun(prevArg)) : undefined;
  const writeReport = (): void => writeFileSync(join(dir, 'report.md'), sport.report({ plan, meta, results: sorted(results), ...(previous ? { previous } : {}) }));

  const done = new Set(results.map(keyOf));
  // Share the plan's cells out, not the remaining ones: a worker that starts late
  // already sees the others' results, and would count its share from a shorter list.
  const todo = cells.filter((_, i) => !shard || i % shardN === shardIdx).filter((c) => !done.has(cellKey(c)));
  /** The exit code of a run that got to its end: 1, naming the cells, when any has no result. */
  const finish = (): number => {
    const have = new Set(results.map(keyOf));
    const missing = cells.map(cellKey).filter((k) => !have.has(k));
    if (!missing.length) return 0;
    return die(`Run incomplete: ${missing.length} of ${cells.length} cells have no result:\n  ${missing.join('\n  ')}\nCarry on with: npm run balance -- --resume ${dir}`);
  };

  if (jobs > 1 && !shard) {
    // Fan out: one worker per job on the same run directory, then one report.
    console.log(`${plan.name}: ${cells.length} cells, ${todo.length} to run on ${jobs} workers → ${dir}`);
    const bin = join('node_modules', '.bin', 'vite-node');
    const workers = Array.from({ length: jobs }, (_, i) =>
      new Promise<number>((res) => spawn(bin, [sport.script, '--', '--resume', dir, '--shard', `${i}/${jobs}`], { stdio: 'inherit' }).on('exit', (code) => res(code ?? 1))),
    );
    const codes = await Promise.all(workers);
    results.splice(0, results.length, ...readRun(dir));
    writeReport();
    console.log(`Report: ${join(dir, 'report.md')}`);
    const code = finish();
    return codes.every((c) => c === 0) ? code : 1;
  }
  const tag = shard ? `[worker ${shardIdx + 1}/${shardN}] ` : '';
  if (!shard) console.log(`${plan.name}: ${cells.length} cells, ${todo.length} to run → ${dir}`);
  let spent = 0;
  for (const [i, cell] of todo.entries()) {
    let r: R;
    try {
      r = await sport.measure(cell, plan);
    } catch (e) {
      console.error(`${tag}Cell failed: ${cellKey(cell)}`, e);
      // A worker leaves the list of unplayed cells to the run that started it.
      return shard ? 1 : finish();
    }
    appendFileSync(resultsPath, `${JSON.stringify(r)}\n`);
    results.push(r);
    if (!shard) writeReport();
    spent += r.ms;
    const eta = (spent / (i + 1)) * (todo.length - i - 1);
    console.log(`${tag}[${i + 1}/${todo.length}] ${cellKey(cell)} — ${(r.ms / 1000).toFixed(1)} s, about ${Math.ceil(eta / 60000)} min left`);
  }
  if (!shard) {
    writeReport();
    console.log(`Report: ${join(dir, 'report.md')}`);
  }
  return shard ? 0 : finish();
}
