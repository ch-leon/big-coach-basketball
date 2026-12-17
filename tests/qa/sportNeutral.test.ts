import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { moduleSpecifiers, stripLineComments } from './moduleSpecifiers';

// The parts of src/match/ a second sport reuses as they are (docs/ARCHITECTURE.md
// §1.3, #1595 to #1598). Each may import only another file on this list or a Node
// built-in, so none can pick up rugby league code again. To share another module,
// add it here; to make one of these depend on the sport, take it off and say why.

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SHARED = [
  'src/match/core/ball.ts',
  'src/match/core/body.ts',
  'src/match/core/engine.ts',
  'src/match/core/flag.ts',
  'src/match/core/knobs.ts',
  'src/match/core/vec.ts',
  'src/match/lab/runControl.ts',
  'src/match/balance/run.ts',
  'src/match/balance/stats.ts',
  'src/match/balance/sweep.ts',
];
/** The engine's type parameters default to the rugby league snapshot so today's callers
 *  compile unchanged (#1595). That import must stay `import type`: erased at build. */
const TYPE_ONLY = { file: 'src/match/core/engine.ts', target: 'src/match/core/snapshot.ts' };

/** The repo path a relative specifier points at; a bare specifier (a package, `node:fs`) as it is. */
function targetOf(importer: string, specifier: string): string {
  if (!specifier.startsWith('.')) return specifier;
  const path = posix.join(posix.dirname(importer), specifier.replace(/\?.*$/, ''));
  return /\.(?:[cm]?[jt]s|tsx)$/.test(path) ? path : `${path}.ts`;
}

/** The specifiers of `import type … from '…'` statements: imports erased at build. */
function typeOnlySpecifiers(source: string): string[] {
  const form = /^[ \t]*import\s+type\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]+)\1/gm;
  return [...stripLineComments(source).matchAll(form)].map((m) => m[2]!);
}

/** `file -> target` for every import of `file` that is not another shared module or a Node
 *  built-in. The engine's snapshot import passes only as an `import type` statement: a
 *  runtime import, a re-export, a side-effect or a dynamic import of it is a stray. */
function strays(file: string, source: string): string[] {
  const out: string[] = [];
  const exempt = file === TYPE_ONLY.file ? TYPE_ONLY.target : null;
  let typeOnly = exempt ? typeOnlySpecifiers(source).filter((spec) => targetOf(file, spec) === exempt).length : 0;
  for (const spec of moduleSpecifiers(source)) {
    const target = targetOf(file, spec);
    if (target.startsWith('node:') || SHARED.includes(target)) continue;
    if (target === exempt && typeOnly-- > 0) continue;
    out.push(`${file} -> ${target}`);
  }
  return out;
}

const read = (file: string): string => readFileSync(posix.join(ROOT, file), 'utf8');

describe('sport-neutral match modules', () => {
  it('import only each other and Node built-ins', () => {
    expect(SHARED.flatMap((file) => strays(file, read(file)))).toEqual([]);
  });

  it('the engine takes the rugby league snapshot as a type only', () => {
    const engine = "import type { Snapshot } from './snapshot';\n";
    expect(strays(TYPE_ONLY.file, engine)).toEqual([]);
    const stray = [`${TYPE_ONLY.file} -> ${TYPE_ONLY.target}`];
    for (const line of [
      "import { copySnapshot } from './snapshot';",
      "import { type Snapshot, copySnapshot } from './snapshot';",
      "import { copySnapshot } from './snapshot.ts';",
      "import { copySnapshot } from '../core/snapshot';",
      "export { copySnapshot } from './snapshot';",
      "export * from './snapshot';",
      "import './snapshot';",
      "export const lazy = () => import('./snapshot');",
    ]) {
      expect(strays(TYPE_ONLY.file, engine + line), line).toEqual(stray);
      expect(strays(TYPE_ONLY.file, line), line).toEqual(stray);
    }
    // The exception is the engine's alone.
    expect(strays('src/match/core/body.ts', engine)).toEqual(['src/match/core/body.ts -> src/match/core/snapshot.ts']);
  });

  it('catches an import of rugby league code, a package, and a side-effect import', () => {
    const probe = [
      "import { PRESET_TABLES } from '../league/presets';",
      "import Phaser from 'phaser';",
      "import '../view/duels';",
      "const m = await import('../../sim/events');",
      "import { len } from './vec';",
      "import { join } from 'node:path';",
    ].join('\n');
    expect(strays('src/match/core/body.ts', probe)).toEqual([
      'src/match/core/body.ts -> src/match/league/presets.ts',
      'src/match/core/body.ts -> phaser',
      'src/match/core/body.ts -> src/match/view/duels.ts',
      'src/match/core/body.ts -> src/sim/events.ts',
    ]);
  });
});
