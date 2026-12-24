// scripts/fork-stage2-rename.ts — the Stage 2 stat renames (docs/plans/2026-12-basketball-stage-2-map.md):
// Kicking to Shooting and Hoops IQ to Hoops IQ, over a directory or over a patch from nrl-sim.
//
//   npx vite-node scripts/fork-stage2-rename.ts <dir>                      print what would change
//   npx vite-node scripts/fork-stage2-rename.ts <dir> --write              change it
//   npx vite-node scripts/fork-stage2-rename.ts --patch <file>             print what would change in a patch
//   npx vite-node scripts/fork-stage2-rename.ts --patch <file> --write --out <file>
//
//   --verbose            list every changed line, not only the ones left for a person
//   --save-format        also rename the stat keys in the files that check saved careers
//   --allow-repo-src     needed as well as --write to change a checkout of the game
//
// It writes nothing without --write. Exit codes: 0 done, 1 refused or bad arguments.
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { renamePatch, renameText, type Hit, type HoldReason, type RenameResult } from './lib/stage2Rename';

const EXTENSIONS = /\.(?:ts|tsx|mts|js|mjs|json)$/;
const SKIPPED = new Set(['node_modules', 'dist', 'vendor', '.git', '.claude']);
/** Saves captured from real play are frozen: they are evidence of the old format. */
const FROZEN = /(?:^|\/)tests\/fixtures\/saves(?:\/|$)/;
/** This script, its rules and its test hold the old names on purpose: renamed, they would find nothing. */
const OWN_FILES = new Set(['fork-stage2-rename.ts', 'stage2Rename.ts', 'forkStage2Rename.test.ts']);

const REASONS: Readonly<Record<HoldReason, string>> = {
  ambiguous: 'nothing beside it says it is the stat',
  'other-meaning': 'a side, a coach speciality or a team rating, not the stat',
  compound: 'a longer name with the word in it',
  copy: 'inside a sentence: needs new words, not a rename',
  comment: 'a comment',
  'save-format': 'a check on saved careers: decide the save reset first, then pass --save-format',
  collision: 'the new name is already in the same list',
  'patch-context': 'the two sides of the patch read differently here',
};

/** Is it the same folder on disk? Names cannot say: macOS reads `SRC` and `src` as one. */
function sameFolder(a: string, b: string): boolean {
  const x = statSync(a, { bigint: true, throwIfNoEntry: false });
  const y = statSync(b, { bigint: true, throwIfNoEntry: false });
  return x !== undefined && y !== undefined && x.ino === y.ino && x.dev === y.dev;
}

/**
 * The game source a write to `target` (a real path) would reach, or null. Any checkout of the
 * game counts: this one, another worktree, or nrl-sim. Every folder above is tried, so another
 * `.git` on the way up hides nothing.
 */
export function protectedSource(target: string): string | null {
  const above = [target];
  while (dirname(above[above.length - 1]!) !== above[above.length - 1]) above.push(dirname(above[above.length - 1]!));
  for (const root of above) {
    const src = join(root, 'src');
    if (!existsSync(join(root, '.git')) || !existsSync(join(src, 'main.ts'))) continue;
    if (root === target || above.some((dir) => sameFolder(dir, src))) return src;
  }
  return null;
}

function filesUnder(dir: string): { files: string[]; checkouts: string[]; own: string[] } {
  const files: string[] = [];
  const own: string[] = [];
  const checkouts: string[] = [];
  const walk = (d: string): void => {
    if (d !== dir && existsSync(join(d, '.git'))) { checkouts.push(d); return; }
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = join(d, e.name);
      // Symbolic links are neither, so nothing outside the directory is reached.
      if (e.isDirectory()) { if (!SKIPPED.has(e.name)) walk(p); }
      else if (e.isFile() && EXTENSIONS.test(e.name) && !FROZEN.test(p.split(sep).join('/'))) (OWN_FILES.has(e.name) ? own : files).push(p);
    }
  };
  walk(dir);
  return { files, checkouts, own };
}

export interface RunResult { code: 0 | 1; lines: string[]; written: string[] }

export function run(argv: readonly string[]): RunResult {
  const lines: string[] = [];
  const written: string[] = [];
  const refuse = (why: string): RunResult => ({ code: 1, lines: [...lines, `Refused: ${why}`, 'Nothing was written.'], written: [] });

  const flags = new Set<string>();
  const values = new Map<string, string>();
  const targets: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--patch' || a === '--out') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) return refuse(`${a} needs a file.`);
      values.set(a, v);
    } else if (['--write', '--allow-repo-src', '--save-format', '--verbose'].includes(a)) flags.add(a);
    else if (a.startsWith('--')) return refuse(`unknown option ${a}.`);
    else targets.push(a);
  }
  const write = flags.has('--write');
  const opts = { saveFormat: flags.has('--save-format') };
  const patch = values.get('--patch');
  if (patch ? targets.length > 0 : targets.length !== 1) return refuse('give one directory, or --patch <file>.');

  const results: { name: string; r: RenameResult }[] = [];
  const pending: { path: string; text: string }[] = [];
  if (patch) {
    if (!existsSync(patch) || !statSync(patch).isFile()) return refuse(`${patch} is not a file.`);
    const r = renamePatch(readFileSync(patch, 'utf8'), opts);
    results.push({ name: patch, r });
    if (write) {
      const out = values.get('--out');
      if (!out) return refuse('--write with --patch needs --out <file>; the patch itself is never overwritten.');
      const at = resolve(out);
      if (!existsSync(dirname(at))) return refuse(`${dirname(at)} does not exist.`);
      // lstat, not exists: a link to a file that is not there yet is still something in the way.
      if (lstatSync(at, { throwIfNoEntry: false })) return refuse(`${out} already exists.`);
      const src = protectedSource(join(realpathSync.native(dirname(at)), basename(at)));
      if (src && !flags.has('--allow-repo-src')) return refuse(`${out} is inside ${src}.`);
      pending.push({ path: at, text: r.text });
    }
  } else {
    if (values.has('--out')) return refuse('--out goes with --patch.');
    if (!existsSync(targets[0]!) || !statSync(targets[0]!).isDirectory()) return refuse(`${targets[0]} is not a directory.`);
    // The name as it is on disk: the frozen and save-format lists are matched by name.
    const dir = realpathSync.native(targets[0]!);
    const src = protectedSource(dir);
    if (write && src && !flags.has('--allow-repo-src')) return refuse(`${src} is the game's own source. Stage 2 has to have begun; then add --allow-repo-src.`);
    const { files, checkouts, own } = filesUnder(dir);
    for (const c of checkouts) lines.push(`Skipped ${c}: another checkout.`);
    for (const f of own) lines.push(`Skipped ${f}: part of this script.`);
    for (const f of files) {
      const before = readFileSync(f, 'utf8');
      const r = renameText(before, f, opts);
      if (r.changed.length + r.held.length > 0) results.push({ name: relative(dir, f), r });
      if (r.text !== before) pending.push({ path: f, text: r.text });
    }
  }

  const all = (pick: (r: RenameResult) => Hit[]): { name: string; hit: Hit }[] =>
    results.flatMap(({ name, r }) => pick(r).map((hit) => ({ name, hit })));
  const changed = all((r) => r.changed);
  const held = all((r) => r.held);
  const clip = (s: string): string => (s.length > 140 ? `${s.slice(0, 137)}...` : s);
  if (flags.has('--verbose')) for (const { name, hit } of changed) lines.push(`${name}:${hit.line}  ${hit.word} -> ${hit.to}  ${clip(hit.text)}`);
  for (const reason of Object.keys(REASONS) as HoldReason[]) {
    const some = held.filter((h) => h.hit.reason === reason);
    if (some.length === 0) continue;
    lines.push('', `Left for a person, ${reason} (${REASONS[reason]}): ${some.length}`);
    for (const { name, hit } of some) lines.push(`  ${name}:${hit.line}  ${clip(hit.text)}`);
  }
  if (write) for (const p of pending) {
    // `wx` makes a new file or fails. It never follows a link.
    writeFileSync(p.path, p.text, { flag: patch ? 'wx' : 'w' });
    written.push(p.path);
  }
  const files = results.filter(({ r }) => r.changed.length > 0).length;
  lines.push('', `${write ? 'Changed' : 'Would change'} ${changed.length} names in ${files} ${files === 1 ? 'file' : 'files'}; ${held.length} left for a person.`);
  if (held.some((h) => h.hit.reason === 'save-format'))
    lines.push('Warning: the stat type and the save checks must change together, or a new career fails its own validation.');
  if (!write) lines.push('Dry run: nothing was written. Add --write to change files.');
  return { code: 0, lines, written };
}

// Run from the command line, not when a test imports it.
if (!process.env.VITEST) {
  const r = run(process.argv.slice(2));
  console.log(r.lines.join('\n'));
  process.exitCode = r.code;
}
