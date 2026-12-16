import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The club shell (src/ outside src/match/) may not gain new imports from the
// rugby league code in src/match/league/ (docs/ARCHITECTURE.md §1.3, #1586).
// Today's imports are pinned in sportBoundary.pinned.json; that list only shrinks,
// and it is the list a fork for another sport has to change.

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LEAGUE = 'src/match/league/';
const SKIPPED = ['src/match/', 'src/vendor/'];
const PINNED_FILE = 'tests/qa/sportBoundary.pinned.json';

/** Drops whole-line comments (`//…` and `/* … *\/` starting a line), so a
 *  commented-out import is not counted. Comments after code on the same line stay. */
function stripLineComments(source: string): string {
  return source
    .replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/** Every module specifier in the source: `import … from`, `export … from`,
 *  side-effect `import '…'`, `import('…')` (dynamic or inline type) and a Worker's
 *  `new URL('…', import.meta.url)`. */
function moduleSpecifiers(source: string): string[] {
  const code = stripLineComments(source);
  const forms = [
    /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]+)\1/g,
    /\bimport\s*(['"])([^'"\n]+)\1/g,
    /\bimport\s*\(\s*(['"`])([^'"`\n]+)\1\s*\)/g,
    /\bnew\s+URL\(\s*(['"`])([^'"`\n]+)\1\s*,\s*import\.meta\.url/g,
  ];
  const found: string[] = [];
  for (const form of forms) for (const m of code.matchAll(form)) found.push(m[2]!);
  return found;
}

/** The league module a specifier points at (`presets`, `live/types`), resolved from
 *  the importing file, or null when it points anywhere else. */
function leagueModule(importer: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const target = posix.join(posix.dirname(importer), specifier.replace(/\?.*$/, ''));
  if (!target.startsWith(LEAGUE)) return null;
  return target.slice(LEAGUE.length).replace(/\.(?:[cm]?[jt]s|tsx)$/, '');
}

/** `src/ui/screens/lineup.ts -> presets` for each league module the file imports. */
function boundaryPairs(file: string, source: string): string[] {
  const modules = new Set<string>();
  for (const spec of moduleSpecifiers(source)) {
    const mod = leagueModule(file, spec);
    if (mod) modules.add(mod);
  }
  return [...modules].map((mod) => `${file} -> ${mod}`);
}

function shellFiles(dir = 'src'): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(posix.join(ROOT, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIPPED.includes(`${path}/`)) files.push(...shellFiles(path));
    } else if (/\.(?:ts|tsx|mts)$/.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

function currentPairs(): string[] {
  const pairs = shellFiles().flatMap((file) => boundaryPairs(file, readFileSync(posix.join(ROOT, file), 'utf8')));
  return pairs.sort();
}

const pinned: string[] = JSON.parse(readFileSync(posix.join(ROOT, PINNED_FILE), 'utf8'));

describe('sport boundary: finding league imports', () => {
  const file = 'src/ui/screens/lineup.ts';
  const pairs = (source: string) => boundaryPairs(file, source);

  it('finds static, type-only, side-effect and export-from imports in either quote style', () => {
    expect(pairs(`import { a } from '../../match/league/presets';`)).toEqual([`${file} -> presets`]);
    expect(pairs(`import type { R } from "../../match/league/bench";`)).toEqual([`${file} -> bench`]);
    expect(pairs(`import '../../match/league/live/types.ts';`)).toEqual([`${file} -> live/types`]);
    expect(pairs(`export { x } from '../../match/league/rules';`)).toEqual([`${file} -> rules`]);
    expect(pairs(`export * from '../../match/league/rules';`)).toEqual([`${file} -> rules`]);
  });

  it('finds multi-line, dynamic, inline type and Worker URL imports', () => {
    expect(pairs(`import {\n  a,\n  type B,\n} from '../../match/league/plays';`)).toEqual([`${file} -> plays`]);
    expect(pairs(`const m = await import('../../match/league/match');`)).toEqual([`${file} -> match`]);
    expect(pairs(`let r: import('../../match/league/bench').Rotation;`)).toEqual([`${file} -> bench`]);
    expect(pairs('const m = await import(`../../match/league/fatigue`);')).toEqual([`${file} -> fatigue`]);
    expect(pairs(`new Worker(new URL('../../match/league/match.ts', import.meta.url));`)).toEqual([`${file} -> match`]);
  });

  it('ignores other modules, sport-neutral match code and whole-line comments', () => {
    expect(pairs(`import { a } from '../../match/core/rng';`)).toEqual([]);
    expect(pairs(`import { b } from '../dom';\nimport c from 'phaser';`)).toEqual([]);
    expect(pairs(`// import { a } from '../../match/league/presets';`)).toEqual([]);
    expect(pairs(`/*\nimport { a } from '../../match/league/presets';\n*/`)).toEqual([]);
    // Resolved from the importing file, not matched as text.
    expect(boundaryPairs('src/match.ts', `import x from './league/presets';`)).toEqual([]);
  });
});

describe('sport boundary: the club shell keeps to its pinned league imports', () => {
  const actual = currentPairs();

  it('adds no new imports of the rugby league code', () => {
    const added = actual.filter((pair) => !pinned.includes(pair));
    expect(
      added,
      `New imports of src/match/league/ from outside src/match/:\n  ${added.join('\n  ')}\n\n` +
        'Code outside src/match/ must not gain new imports from the rugby league code ' +
        '(docs/ARCHITECTURE.md §1.3). Take what you need as data (a parameter, GameState, ' +
        'the content pack) or put the code under src/match/. If there is no other way, add ' +
        `the line to ${PINNED_FILE} and say why in the PR.`,
    ).toEqual([]);
  });

  it('pins no import that has gone', () => {
    const stale = pinned.filter((pair) => !actual.includes(pair));
    expect(
      stale,
      `Pinned imports no longer in the source:\n  ${stale.join('\n  ')}\n\n` +
        `The import is gone, so delete the line from ${PINNED_FILE}. The list only shrinks.`,
    ).toEqual([]);
  });

  it('keeps the pinned list sorted with no duplicates', () => {
    expect(pinned, `${PINNED_FILE} must be sorted with no duplicate lines`).toEqual([...new Set(pinned)].sort());
  });
});
