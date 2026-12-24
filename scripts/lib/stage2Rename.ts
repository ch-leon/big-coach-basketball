// scripts/lib/stage2Rename.ts — the two stat renames of the fork plan's Stage 2, as pure
// functions: Kicking to Shooting (`kicking` → `shooting`) and Hoops IQ to Hoops IQ
// (`hoopsIQ` → `hoopsIQ`). No file access; scripts/fork-stage2-rename.ts does that.
//
// `hoopsIQ` only ever means the stat. `kicking` is also a side ("the side kicking off"), a
// style of attack coach and a team rating, so it changes only where the code around it says
// it is the stat: a read off a stats object, or a key or list entry beside the other stats.
// Anything else is left as it was and reported for a person.

/** Why a hit was left alone. */
export type HoldReason =
  /** `kicking` with nothing beside it to say whether it is the stat. */
  | 'ambiguous'
  /** `kicking` as a side, a coach's speciality or a team rating: not the stat. */
  | 'other-meaning'
  /** A longer name with the word in it (`bootPerKicking`, `kickingSide`). */
  | 'compound'
  /** The stat's name inside a sentence a player reads. */
  | 'copy'
  /** A comment. */
  | 'comment'
  /** A stat key in a file that checks or reads saved careers. */
  | 'save-format'
  /** The new name is already there, so the rename would make a duplicate key. */
  | 'collision'
  /** In a patch: the old and new sides of a shared line read differently. */
  | 'patch-context';

export interface Hit {
  /** 1-based, in the file or in the patch. */
  line: number;
  text: string;
  /** The word found. */
  word: string;
  /** What it becomes, or null when it is held. */
  to: string | null;
  reason?: HoldReason;
}

export interface RenameResult {
  text: string;
  changed: Hit[];
  held: Hit[];
}

export interface RenameOptions {
  /** Also rename stat keys in the files that validate saves. Only once the save reset is decided. */
  saveFormat?: boolean;
}

/** Files whose stat keys are compared with a saved career's as plain strings: the compiler cannot see a mismatch. */
export const SAVE_FORMAT_FILES: readonly string[] = [
  'core/save.ts',
  'core/saveValidation.ts',
  'core/saveVersions.ts',
  'core/classicSave.ts',
  'core/groundsMigration.ts',
  'systems/liveMatchRecord.ts',
  'systems/playerCareer.ts',
  'systems/leagueEntryValidation.ts',
  'systems/miniMissions/validation.ts',
  'data/playerAssignments.ts',
];

export const isSaveFormatFile = (path: string): boolean => {
  const p = `/${path.replace(/\\/g, '/')}`;
  return SAVE_FORMAT_FILES.some((f) => p.endsWith(`/${f}`));
};

const NAMES: Readonly<Record<string, string>> = { shooting: 'shooting', hoopsIQ: 'hoopsIQ' };
const LABELS: Readonly<Record<string, string>> = { Kicking: 'Shooting', 'Hoops IQ': 'Hoops IQ' };
const WORDS = /[A-Za-z0-9_$]*(?:[kK]icking|[fF]ooty ?I[qQ])[A-Za-z0-9_$]*/g;

/** The four stats whose names do not change: what a real stat table has beside `kicking`. */
const SIBLINGS = new Set(['speed', 'strength', 'stamina', 'handling', 'hoopsIQ', 'hoopsIQ']);
/** Beside these, `kicking` is an attack coach's speciality or a team sheet's rating. */
const OTHERS = new Set(['direct', 'width', 'razzle', 'attack', 'defense', 'fitness']);
const STAT_OBJECTS = new Set(['stats', 'ceilings', 'rolled', 'ratings']);

type Kind = 'code' | 'string' | 'comment';

/**
 * What each character is: code, the inside of a string, or a comment. A small scanner, not
 * a parser, because a patch is only pieces of a file.
 */
export function scanKinds(src: string): Kind[] {
  const kinds: Kind[] = new Array<Kind>(src.length).fill('code');
  // Template literals nest: `a ${ `b` } c`. Each entry is the brace depth inside one `${}`.
  const templates: number[] = [];
  let i = 0;
  let lastCode = '';
  const template = (from: number): number => {
    let j = from;
    while (j < src.length) {
      if (src[j] === '\\') { kinds[j] = 'string'; if (j + 1 < src.length) kinds[j + 1] = 'string'; j += 2; continue; }
      if (src[j] === '`') { lastCode = '`'; return j + 1; }
      if (src[j] === '$' && src[j + 1] === '{') { templates.push(0); lastCode = '{'; return j + 2; }
      kinds[j++] = 'string';
    }
    return j;
  };
  while (i < src.length) {
    const c = src[i]!;
    const lineStart = i === 0 || src[i - 1] === '\n';
    // A patch can open inside a block comment: ` * like this`.
    if (lineStart && /^[ \t]*\*(?:[ \t/]|$)/.test(src.slice(i, src.indexOf('\n', i) < 0 ? undefined : src.indexOf('\n', i)))) {
      while (i < src.length && src[i] !== '\n') kinds[i++] = 'comment';
    } else if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') kinds[i++] = 'comment';
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      while (i < stop) kinds[i++] = 'comment';
    } else if (c === '/' && (lastCode === '' || /[(,=:[!&|?{};>]/.test(lastCode))) {
      // A regular expression: skip it whole, so a quote in it opens nothing.
      let inClass = false;
      let j = i + 1;
      for (; j < src.length && src[j] !== '\n'; j++) {
        if (src[j] === '\\') j++;
        else if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
      }
      i = Math.min(j + 1, src.length);
      lastCode = '/';
    } else if (c === '\'' || c === '"') {
      i++;
      while (i < src.length && src[i] !== c && src[i] !== '\n') {
        kinds[i] = 'string';
        if (src[i] === '\\' && i + 1 < src.length) kinds[++i] = 'string';
        i++;
      }
      if (src[i] === c) i++;
      lastCode = c;
    } else if (c === '`') {
      i = template(i + 1);
    } else {
      if (templates.length > 0) {
        const top = templates.length - 1;
        if (c === '{') templates[top]!++;
        else if (c === '}') {
          if (templates[top] === 0) { templates.pop(); i = template(i + 1); continue; }
          templates[top]!--;
        }
      }
      if (!/\s/.test(c)) lastCode = c;
      i++;
    }
  }
  return kinds;
}

const OPEN = '([{';
const CLOSE = ')]}';

/** The names at the top level of the bracket around `at`, and the text before that bracket. */
function around(src: string, kinds: readonly Kind[], at: number): { open: string; before: string; names: Set<string> } {
  let depth = 0;
  let start = -1;
  for (let i = at - 1; i >= 0; i--) {
    if (kinds[i] !== 'code') continue;
    if (CLOSE.includes(src[i]!)) depth++;
    else if (OPEN.includes(src[i]!)) {
      if (depth === 0) { start = i; break; }
      depth--;
    }
  }
  const names = new Set<string>();
  depth = 0;
  let i = start + 1;
  while (i < src.length) {
    const c = src[i]!;
    if (kinds[i] === 'comment') { i++; continue; }
    if (kinds[i] === 'code' && OPEN.includes(c)) depth++;
    else if (kinds[i] === 'code' && CLOSE.includes(c)) {
      if (depth === 0) break;
      depth--;
    }
    if (depth === 0 && /[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < src.length && kinds[j] === kinds[i] && /[\w$]/.test(src[j]!)) j++;
      if (isEntry(src, kinds, i, j)) names.add(src.slice(i, j));
      i = j;
    } else i++;
  }
  return { open: start < 0 ? '' : src[start]!, before: src.slice(Math.max(0, start - 120), Math.max(0, start)), names };
}

/** The code character before `at` (skipping space and comments), or '' at the start. */
function prev(src: string, kinds: readonly Kind[], at: number): string {
  for (let i = at - 1; i >= 0; i--) if (kinds[i] !== 'comment' && !/\s/.test(src[i]!)) return src[i]!;
  return '';
}
function next(src: string, kinds: readonly Kind[], at: number): string {
  for (let i = at; i < src.length; i++) if (kinds[i] !== 'comment' && !/\s/.test(src[i]!)) return src[i]!;
  return '';
}

/** Is the word a key, a shorthand property or a whole quoted string, not a value being read? */
function isEntry(src: string, kinds: readonly Kind[], from: number, to: number): boolean {
  if (kinds[from] === 'string') return /['"`]/.test(src[from - 1] ?? '') && /['"`]/.test(src[to] ?? '');
  const after = next(src, kinds, to);
  if (after === ':' || after === '?') return prev(src, kinds, from) !== '?' && prev(src, kinds, from) !== '.';
  return /^[{,]?$/.test(prev(src, kinds, from)) && /^[},]?$/.test(after);
}

type Verdict = { to: string } | { reason: HoldReason };

function judge(src: string, kinds: readonly Kind[], word: string, from: number, to: number, saveFile: boolean): Verdict {
  if (kinds[from] === 'comment') return { reason: 'comment' };
  const quoted = kinds[from] === 'string';
  const whole = quoted && /['"`]/.test(src[from - 1] ?? '') && /['"`]/.test(src[to] ?? '')
    && kinds[from - 1] === 'code' && kinds[to] === 'code';
  if (quoted && !whole) return { reason: 'copy' };

  const label = LABELS[word];
  const name = NAMES[word];
  if (!label && !name) return { reason: 'compound' };
  if (label && !quoted) return { reason: 'compound' };

  if (word === 'hoopsIQ') {
    if (isEntry(src, kinds, from, to) && around(src, kinds, from).names.has('hoopsIQ')) return { reason: 'collision' };
    return saveFile ? { reason: 'save-format' } : { to: name! };
  }
  if (word === 'Hoops IQ') return { to: label! };

  // A label: `shooting: 'Kicking'` in a table of the stats, or `['shooting', 'Kicking']`.
  if (label) {
    const own = around(src, kinds, from);
    if ([...own.names].some((n) => OTHERS.has(n)) || own.names.has('title')) return { reason: 'other-meaning' };
    const stats = [...own.names].filter((n) => SIBLINGS.has(n)).length;
    if (stats >= 2) return { to: label };
    if (own.open === '[' && own.names.has('shooting')) {
      const line = src.slice(src.lastIndexOf('\n', from) + 1, (src.indexOf('\n', from) + 1 || src.length + 1) - 1);
      if ([...SIBLINGS].filter((s) => line.includes(`'${s}'`)).length >= 2) return { to: label };
    }
    return { reason: 'ambiguous' };
  }

  const ok = (): Verdict => (saveFile ? { reason: 'save-format' } : { to: name! });
  const left = src.slice(Math.max(0, from - 80), from);

  // Read off an object: `p.stats.shooting`.
  if (!quoted && prev(src, kinds, from) === '.') {
    const owner = /([A-Za-z_$][\w$]*)!?\s*(?:\?\.|\.)\s*$/.exec(left)?.[1] ?? '';
    if (STAT_OBJECTS.has(owner)) return ok();
    if (owner === 'ph' || owner === 'phase') return { reason: 'other-meaning' };
    // `shooting: s.shooting` or `shooting: step(s.shooting)`: the key it fills is the stat's name, and
    // another stat is read off the same object close by.
    const line = src.slice(src.lastIndexOf('\n', from) + 1, from);
    if (/(?:^|[\s{,])kicking:/.test(line)
      && new RegExp(`(?:^|[^\\w$.])${owner.replace(/\$/g, '\\$')}\\??\\.(?:speed|strength|stamina|handling|hoopsIQ)\\b`).test(src.slice(Math.max(0, from - 600), to + 600))) return ok();
    return { reason: 'ambiguous' };
  }

  if (isEntry(src, kinds, from, to)) {
    const list = around(src, kinds, from);
    const names = [...list.names];
    if (list.names.has('shooting')) return { reason: 'collision' };
    if (names.some((n) => OTHERS.has(n))) return { reason: 'other-meaning' };
    if (list.open === '(' && !quoted) return { reason: 'ambiguous' };
    // `['shooting', 'Kicking']`, one row of a list of rows: the other stats are on its line.
    const line = src.slice(src.lastIndexOf('\n', from) + 1, (src.indexOf('\n', from) + 1 || src.length + 1) - 1);
    const row = quoted && list.open === '[' && [...SIBLINGS].filter((s) => line.includes(`'${s}'`)).length >= 2;
    if (names.some((n) => SIBLINGS.has(n)) || row) return ok();
    if (list.open === '{' && /(?:\b(?:interface|type)\s+\w*Stats\b[^{}]*|\bstats\??\s*[:=]\s*)$/.test(list.before)) return ok();
  }
  if (quoted) {
    const lead = src.slice(Math.max(0, from - 81), from - 1);
    if (/(?:\bstat|\bkey|\bk)\s*(?:===|!==|:)\s*$/.test(lead) || /\bshown\w*\.includes\(\s*$/.test(lead)
      || /\bstat\(\s*$/.test(lead) || /\bstats\[\s*$/.test(lead) || /\bgains:\s*\[[^\]]*$/.test(lead)) return ok();
  }
  return { reason: 'ambiguous' };
}

/** Rename one file's text. `path` decides whether it is one of the save-format files. */
export function renameText(src: string, path = '', opts: RenameOptions = {}): RenameResult {
  const changed: Hit[] = [];
  const held: Hit[] = [];
  WORDS.lastIndex = 0;
  if (!WORDS.test(src)) return { text: src, changed, held };
  const kinds = scanKinds(src);
  const saveFile = isSaveFormatFile(path) && !opts.saveFormat;
  let out = '';
  let done = 0;
  let line = 1;
  let counted = 0;
  WORDS.lastIndex = 0;
  for (let m = WORDS.exec(src); m; m = WORDS.exec(src)) {
    const from = m.index;
    const to = from + m[0].length;
    for (; counted < from; counted++) if (src[counted] === '\n') line++;
    const end = src.indexOf('\n', from);
    const text = src.slice(src.lastIndexOf('\n', from - 1) + 1, end < 0 ? src.length : end).trim();
    const v = judge(src, kinds, m[0], from, to, saveFile);
    if ('to' in v) {
      out += src.slice(done, from) + v.to;
      done = to;
      changed.push({ line, text, word: m[0], to: v.to });
    } else held.push({ line, text, word: m[0], to: null, reason: v.reason });
  }
  return { text: out + src.slice(done), changed, held };
}

/**
 * Rename the code inside a unified diff, so a fix made before the rename can be applied after
 * it. Headers, commit messages and line counts are left alone. Both sides of each hunk are
 * read as code (old: context and `-`; new: context and `+`). A context line is on both, so if
 * the two readings differ it stays as it was and is reported.
 */
export function renamePatch(patch: string, opts: RenameOptions = {}): RenameResult {
  const lines = patch.split('\n');
  const out = [...lines];
  const changed: Hit[] = [];
  const held: Hit[] = [];
  let path = '';
  for (let i = 0; i < lines.length; i++) {
    const file = /^(?:---|\+\+\+) (?:[ab]\/)?([^\t]+)/.exec(lines[i]!);
    if (file && file[1] !== '/dev/null') path = file[1]!.trimEnd();
    const h = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(lines[i]!);
    if (!h) continue;
    let oldLeft = Number(h[1] ?? 1);
    let newLeft = Number(h[2] ?? 1);
    const oldAt: number[] = [];
    const newAt: number[] = [];
    while ((oldLeft > 0 || newLeft > 0) && i + 1 < lines.length) {
      const l = lines[++i]!;
      if (l.startsWith('\\')) continue;
      if (!l.startsWith('+')) { oldAt.push(i); oldLeft--; }
      if (!l.startsWith('-')) { newAt.push(i); newLeft--; }
    }
    const side = (at: readonly number[]): { byLine: Map<number, string>; r: RenameResult } => {
      const r = renameText(at.map((n) => lines[n]!.slice(1)).join('\n'), path, opts);
      const text = r.text.split('\n');
      return { byLine: new Map(at.map((n, k) => [n, text[k]!])), r };
    };
    const a = side(oldAt);
    const b = side(newAt);
    const clash = new Set<number>();
    for (const n of new Set([...oldAt, ...newAt])) {
      const x = a.byLine.get(n);
      const y = b.byLine.get(n);
      if (x !== undefined && y !== undefined && x !== y) { clash.add(n); continue; }
      const text = x ?? y!;
      // An empty context line may have lost its leading space in transit: keep it as it came.
      if (lines[n] !== '') out[n] = lines[n]![0]! + text;
    }
    const seen = new Set<string>();
    const report = (r: RenameResult, at: readonly number[]): void => {
      const count = new Map<string, number>();
      for (const hit of [...r.changed, ...r.held].sort((p, q) => p.line - q.line)) {
        const n = at[hit.line - 1]!;
        const nth = (count.get(`${n}:${hit.word}`) ?? 0) + 1;
        count.set(`${n}:${hit.word}`, nth);
        const id = `${n}:${hit.word}:${nth}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const here = { ...hit, line: n + 1 };
        if (clash.has(n)) held.push({ ...here, to: null, reason: 'patch-context' });
        else (hit.to === null ? held : changed).push(here);
      }
    };
    report(a.r, oldAt);
    report(b.r, newAt);
  }
  return { text: out.join('\n'), changed, held };
}
