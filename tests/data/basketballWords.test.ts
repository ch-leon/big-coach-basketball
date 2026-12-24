import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * No rugby league words in anything a player can read (#99). Every string literal in `src` is
 * read from the source, so new text is covered the day it is written. Saved ids (`shedsFm`,
 * `whiteBoots`, `minorPremiership`), class names and comments are not text, and keep theirs.
 */
const ROOT = join(__dirname, '../../src');
/** Not the club game's text: the labs and test bots. */
const SKIP = /^(labs|qa|match\/balance)\//;
const RUGBY = new RegExp(String.raw`\b(${[
  'rugby', 'nrl', 'footy', 'try-?line', 'tackl(?:e|es|ed|er|ers|ing)', 'scrums?', 'rucks?', 'offloads?',
  'conversions?', '(?:a|the|scored|try) (?:try|tries)', 'the halves', 'footballers?', 'boots', 'studs', 'jerseys?', '(?:minor )?premiers', 'premierships?', 'sheds', 'half-?back', 'hooker',
  'five-?eighth', 'winger', 'fullback', 'kicks? off', 'kick-?off', 'paddock', 'sin.?bin', 'first.?grade(?:rs?)?',
  'reserve grade', 'touch judge', 'knock.?on', 'goal ?posts?', 'drop.?goal', 'line.?out',
].join('|')})\b`, 'i');
/** A string that is allowed a word above, and why. */
const ALLOWED: readonly RegExp[] = [
  /Careers from the rugby league game do not open here/, // an old save says what it is
  /^Kel Paddock$/, // a surname
  /^white boots$/, // the saved field's name, in a broken save's log line
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []);
}

/** The words in a string: class names and custom properties (`nrl-…`) and stylesheet comments are taken out first. Text is words with a space, or a capitalised word. */
function textOf(raw: string): string {
  const text = raw.replace(/\/\*[\s\S]*?(\*\/|$)/g, '').replace(/[\w-]*\bnrl-[\w-]*/g, '');
  return /\s/.test(text) || /^[A-Z]/.test(text) ? text : '';
}

function rugbyIn(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      const word = ALLOWED.some(a => a.test(node.text)) ? null : RUGBY.exec(textOf(node.text));
      if (word) found.push(`${relative(ROOT, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} "${word[0]}" in: ${node.text.slice(0, 120)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('the words a player reads', () => {
  it('are caught in prose, in markup and before a semicolon, and class names are not', () => {
    for (const line of ['He scored a try', 'Off to the sheds;', '<b class="nrl-x">Win the premiership</b>', 'Get the footballers in']) {
      expect(RUGBY.test(textOf(line)), line).toBe(true);
    }
    expect(RUGBY.test(textOf('nrl-title-jersey nrl-num'))).toBe(false);
  });

  it('have no rugby league in them', () => {
    const all = files(ROOT).filter(f => !SKIP.test(relative(ROOT, f).split('\\').join('/')));
    expect(all.length).toBeGreaterThan(200);
    expect(all.flatMap(rugbyIn)).toEqual([]);
  });
});
