// tests/qa/moduleSpecifiers.ts — reads a source file's imports as text, for the
// boundary tests (sportBoundary.test.ts, sportNeutral.test.ts).

/** Drops whole-line comments (`//…` and `/* … *\/` starting a line), so a
 *  commented-out import is not counted. Comments after code on the same line stay. */
export function stripLineComments(source: string): string {
  return source
    .replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/** Every module specifier in the source: `import … from`, `export … from`,
 *  side-effect `import '…'`, `import('…')` (dynamic or inline type) and a Worker's
 *  `new URL('…', import.meta.url)`. */
export function moduleSpecifiers(source: string): string[] {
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
