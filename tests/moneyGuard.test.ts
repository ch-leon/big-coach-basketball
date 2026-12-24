import { describe, it, expect } from 'vitest';

// samwise's guard: a sum of money is written by src/utils/money.ts only (fmtMoney, fmtMoneyShort; #615).
// Four private copies had grown back: individualChallengeCopy's `'$' + n.toLocaleString('en-AU')`
// (a negative came out "$-5", the very thing #427 fixed), two QA report helpers and a QA log line.
// A `$` glued to a number by hand (`$${n}` in a template, or `'$' + n`) anywhere else in
// src/**/*.ts fails CI. Comments are fine. tests/ and docs/ are not scanned.

const OWNER = 'src/utils/money.ts';

// The files as text through Vite's ?raw glob (the tsconfig has no Node types).
const SOURCES: [string, string][] = Object.entries(
  import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }),
).map(([p, text]) => [p.replace(/^\.\.\//, ''), text as string]);

/** The source with its block comments and `//` line comments (not `://` in URLs) blanked. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

// `$${…}` in a template (a dollar sign, then an interpolation), or a quoted '$' being added to something.
const HAND_ROLLED = /\$\$\{|(['"])\$\1\s*\+|\+\s*(['"])\$\2/;

/** Each line (1-based) where a sum of money is formatted by hand, outside a comment. */
function handRolled(src: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  stripComments(src).split('\n').forEach((text, i) => {
    if (HAND_ROLLED.test(text)) out.push({ line: i + 1, text: text.trim() });
  });
  return out;
}

describe('the money guard', () => {
  it('finds no hand-rolled "$" formatting outside src/utils/money.ts', () => {
    const files = SOURCES.filter(([p]) => p !== OWNER);
    expect(files.length).toBeGreaterThan(100);
    expect(files.map(([p]) => p)).toEqual(expect.arrayContaining(['src/ui/screens/finance.ts', 'src/qa/personas/report.ts']));
    const hits = files.flatMap(([p, text]) => handRolled(text).map((h) => `${p}:${h.line}: ${h.text}`));
    expect(hits, "write money with fmtMoney / fmtMoneyShort from src/utils/money.ts (a variant belongs there as an option, not here)").toEqual([]);
  });

  it('src/utils/money.ts is where the dollar sign is', () => {
    const owner = SOURCES.find(([p]) => p === OWNER);
    expect(owner).toBeDefined();
    expect(handRolled(owner![1]).length).toBeGreaterThan(0);
  });

  it('catches each way the old copies wrote it', () => {
    expect(handRolled("export const money = (n: number) => '$' + n.toLocaleString('en-AU');")).toHaveLength(1);
    expect(handRolled("  const money = (n: number): string => `$${Math.round(n).toLocaleString('en-AU')}`;")).toHaveLength(1);
    expect(handRolled('  return `${sign}$${Math.round(a)}`;')).toHaveLength(1);
    expect(handRolled("log.signings.push(`${p.name} $${Math.round(fee)}`);")).toHaveLength(1);
    expect(handRolled("const s = n.toFixed(0) + '$';")).toHaveLength(1);
    expect(handRolled("a\nb\nconst t = `$${n}`;")).toEqual([{ line: 3, text: 'const t = `$${n}`;' }]);
  });

  it('lets comments, the shared formatter and ordinary text through', () => {
    expect(handRolled('// `$${n}` is what the old helper wrote')).toEqual([]);
    expect(handRolled('/** "$12k" from $10,000 */ const x = 1;')).toEqual([]);
    expect(handRolled('const t = fmtMoney(n);')).toEqual([]);
    expect(handRolled("const t = name.replace(/^(.*)$/, '$1');")).toEqual([]);
    expect(handRolled('const t = `Needs ${n} supporters`;')).toEqual([]);
  });
});
