import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { moduleSpecifiers } from './moduleSpecifiers';

// The parts of src/match/ that know nothing of the sport (docs/ARCHITECTURE.md §1.3). Each may
// import only another file on this list or a Node built-in. To share another module, add it
// here; to make one of these depend on the sport, take it off and say why.

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SHARED = [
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

/** The repo path a relative specifier points at; a bare specifier (a package, `node:fs`) as it is. */
function targetOf(importer: string, specifier: string): string {
  if (!specifier.startsWith('.')) return specifier;
  const path = posix.join(posix.dirname(importer), specifier.replace(/\?.*$/, ''));
  return /\.(?:[cm]?[jt]s|tsx)$/.test(path) ? path : `${path}.ts`;
}

/** `file -> target` for every import of `file` that is not another shared module or a Node built-in. */
function strays(file: string, source: string): string[] {
  return moduleSpecifiers(source).map((spec) => targetOf(file, spec))
    .filter((target) => !target.startsWith('node:') && !SHARED.includes(target))
    .map((target) => `${file} -> ${target}`);
}

describe('sport-neutral match modules', () => {
  it('import only each other and Node built-ins', () => {
    expect(SHARED.flatMap((file) => strays(file, readFileSync(posix.join(ROOT, file), 'utf8')))).toEqual([]);
  });

  it('catches an import of basketball code, a package, a side-effect import and a type', () => {
    const probe = [
      "import { HOOPS } from '../hoops/knobs';",
      "import Phaser from 'phaser';",
      "import '../hoops/view/court';",
      "const m = await import('../../sim/events');",
      "import type { Rotation } from '../club/plans';",
      "import { len } from './vec';",
      "import { join } from 'node:path';",
    ].join('\n');
    expect(strays('src/match/core/body.ts', probe).sort()).toEqual([
      'src/match/core/body.ts -> phaser',
      'src/match/core/body.ts -> src/match/club/plans.ts',
      'src/match/core/body.ts -> src/match/hoops/knobs.ts',
      'src/match/core/body.ts -> src/match/hoops/view/court.ts',
      'src/match/core/body.ts -> src/sim/events.ts',
    ]);
  });
});
