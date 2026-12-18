import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';

const systems = fileURLToPath(new URL('../../src/systems/', import.meta.url));

function runtimeImports(file: string): string[] {
  // Read emitted static imports so type imports and lazy loads do not count.
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  });
  const source = ts.createSourceFile(file, outputText, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  return source.statements.flatMap(statement => {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return [];
    const name = statement.moduleSpecifier;
    if (!name || !ts.isStringLiteral(name) || !name.text.startsWith('.')) return [];
    const path = resolve(dirname(file), name.text);
    const imported = [path.endsWith('.ts') ? path : path + '.ts', join(path, 'index.ts')].find(existsSync);
    return imported ? [imported] : [];
  });
}

function importPath(from: string, target: string): string[] {
  const paths = [[from]];
  const seen = new Set([from]);
  for (const path of paths) {
    const last = path[path.length - 1]!;
    if (last === target) return path;
    for (const imported of runtimeImports(last)) {
      if (seen.has(imported)) continue;
      seen.add(imported);
      paths.push([...path, imported]);
    }
  }
  return [];
}

it('the gear and sponsors used in weekly payout do not import settlement', () => {
  const settlement = join(systems, 'clubLoop.ts');
  const cycles = ['gear.ts', 'sponsorQuests.ts', 'sponsors.ts'].flatMap(name => {
    const path = importPath(join(systems, name), settlement);
    return path.length ? [path.map(file => relative(systems, file)).join(' → ')] : [];
  });
  expect(cycles).toEqual([]);
});
