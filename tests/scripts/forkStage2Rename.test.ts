import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { protectedSource, run } from '../../scripts/fork-stage2-rename';
import { renamePatch, renameText } from '../../scripts/lib/stage2Rename';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const text = (src: string, path?: string, saveFormat = false): string => renameText(src, path, { saveFormat }).text;
const reasons = (src: string, path?: string): (string | undefined)[] => renameText(src, path).held.map((h) => h.reason);

describe('stage 2 rename: what is the stat', () => {
  it('renames stat keys, reads, lists and whole labels', () => {
    expect(text('interface PlayerStats { speed: number; kicking: number; footyIQ: number }'))
      .toBe('interface PlayerStats { speed: number; shooting: number; hoopsIQ: number }');
    expect(text(`const K = ['speed', 'handling', 'kicking', 'footyIQ'] as const;`)).toBe(`const K = ['speed', 'handling', 'shooting', 'hoopsIQ'] as const;`);
    expect(text('{"stats":{"speed":37,"kicking":13,"footyIQ":33}}')).toBe('{"stats":{"speed":37,"shooting":13,"hoopsIQ":33}}');
    expect(text('best(nine, (p) => p.stats.kicking); e.stats?.kicking; p.stats.footyIQ')).toBe('best(nine, (p) => p.stats.shooting); e.stats?.shooting; p.stats.hoopsIQ');
    expect(text(`const L = { speed: 'Speed', handling: 'Handling', kicking: 'Kicking', footyIQ: 'Footy IQ' };`))
      .toBe(`const L = { speed: 'Speed', handling: 'Handling', shooting: 'Shooting', hoopsIQ: 'Hoops IQ' };`);
    expect(text(`if (key === 'kicking') f({ kind: 'stat', stat: 'kicking' });`)).toBe(`if (key === 'shooting') f({ kind: 'stat', stat: 'shooting' });`);
  });

  it('leaves kicking the action, the side, the speciality and the team rating', () => {
    for (const src of [
      'protected kickCover(kicking: Side): number { return this.slideEffect(kicking); }',
      'highBall(a.stats.speed, b.stats.handling, this.tactics[kicking].attack);',
      `this.phase = { kind: 'restart', t0: this.tick, kicking };`,
      'const side = this.kicker(ph.kicking);',
      `type PlayFamily = 'direct' | 'width' | 'kicking' | 'razzle';`,
      `const S = ['direct', 'width', 'kicking', 'razzle'];`,
      'const sheet = { attack: 60, defense: 60, kicking: 60, fitness: 60 };',
      'const LAST = { bootPerKicking: 0.02 }; let kickingSide = null;',
    ]) {
      const r = renameText(src);
      expect(r.text, src).toBe(src);
      expect(r.changed, src).toEqual([]);
      expect(r.held.length, src).toBeGreaterThan(0);
    }
  });

  it('reports copy and comments, and does not change them', () => {
    const src = `// the kicker's Kicking\nconst t = 'His Kicking is what goes over, and his Footy IQ helps';\nconst u = \`Half \${n} Footy IQ short\`;`;
    expect(text(src)).toBe(src);
    expect(reasons(src)).toEqual(['comment', 'copy', 'copy', 'copy']);
  });

  it('reads code inside a template, and is not thrown by a quote in a regular expression', () => {
    expect(text('`${p.stats.kicking} points`')).toBe('`${p.stats.shooting} points`');
    expect(text(`s.replace(/['"\`]/g, ''); p.stats.kicking;`)).toBe(`s.replace(/['"\`]/g, ''); p.stats.shooting;`);
  });

  it('holds the keys that check saved careers until told the save reset is decided', () => {
    const src = `const stats = ['speed', 'handling', 'kicking', 'footyIQ'] as const;`;
    for (const path of ['src/core/saveValidation.ts', '/x/src/systems/liveMatchRecord.ts']) {
      expect(text(src, path)).toBe(src);
      expect(reasons(src, path)).toEqual(['save-format', 'save-format']);
      expect(text(src, path, true)).toContain(`'shooting', 'hoopsIQ'`);
    }
  });

  it('does not make a duplicate key, and changes nothing on a second run', () => {
    const both = 'const s = { speed: 1, shooting: 2, kicking: 3 };';
    expect(text(both)).toBe(both);
    expect(reasons(both)).toEqual(['collision']);
    const once = renameText('const s = { speed: 1, kicking: 3, footyIQ: 2 };').text;
    expect(renameText(once)).toEqual({ text: once, changed: [], held: [] });
  });

  it('gives the line of each hit', () => {
    expect(renameText('a;\nb;\nx.stats.kicking;').changed).toMatchObject([{ line: 3, word: 'kicking', to: 'shooting' }]);
  });
});

describe('stage 2 rename: the command', () => {
  let dir = '';
  const put = (path: string, body: string): string => {
    const at = join(dir, path);
    mkdirSync(join(at, '..'), { recursive: true });
    writeFileSync(at, body);
    return at;
  };
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'stage2-rename-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  const STAT = 'x.stats.kicking;\n';

  it('is a dry run unless told to write', () => {
    const f = put('copy/a.ts', STAT);
    const dry = run([join(dir, 'copy')]);
    expect(dry).toMatchObject({ code: 0, written: [] });
    expect(dry.lines.join('\n')).toContain('Would change 1 names in 1 file');
    expect(readFileSync(f, 'utf8')).toBe(STAT);
    expect(run([join(dir, 'copy'), '--write']).written).toHaveLength(1);
    expect(readFileSync(f, 'utf8')).toBe('x.stats.shooting;\n');
  });

  it('needs a second flag to write to a checkout of the game, from any folder of it', () => {
    put('game/.git', 'gitdir: elsewhere\n');
    put('game/src/main.ts', '');
    const f = put('game/src/ui/a.ts', STAT);
    symlinkSync(join(dir, 'game/src'), join(dir, 'link'));
    for (const target of ['game', 'game/src', 'game/src/ui', 'link']) {
      expect(run([join(dir, target), '--write']), target).toMatchObject({ code: 1, written: [] });
      expect(readFileSync(f, 'utf8')).toBe(STAT);
    }
    expect(run([join(dir, 'game/src'), '--write', '--allow-repo-src']).code).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('x.stats.shooting;\n');
  });

  /** A pretend checkout of the game, and whether this disk reads `SRC` as `src`. */
  const game = (): { file: string; anyCase: boolean } => {
    put('game/.git', 'gitdir: elsewhere\n');
    put('game/src/main.ts', '');
    return { file: put('game/src/ui/a.ts', STAT), anyCase: existsSync(join(dir, 'game/SRC')) };
  };

  it('is not fooled by the letter case of the folder', (ctx) => {
    const { file, anyCase } = game();
    if (!anyCase) ctx.skip(); // On a disk that tells them apart, SRC is not the game's source.
    for (const target of ['game/SRC', 'game/Src/ui', 'GAME/src', 'Game/SRC/UI']) {
      expect(run([join(dir, target), '--write']), target).toMatchObject({ code: 1, written: [] });
    }
    expect(readFileSync(file, 'utf8')).toBe(STAT);
  });

  it('is not fooled by another .git inside src', () => {
    const { file } = game();
    put('game/src/ui/.git', 'gitdir: elsewhere\n');
    expect(run([join(dir, 'game/src/ui'), '--write'])).toMatchObject({ code: 1, written: [] });
    expect(readFileSync(file, 'utf8')).toBe(STAT);
  });

  it('knows captured saves and save checks by any letter case', (ctx) => {
    const { anyCase } = game();
    if (!anyCase) ctx.skip();
    const save = put('copy/tests/fixtures/saves/v1.json', '{"stats":{"speed":1,"kicking":2}}');
    const check = put('copy/core/saveValidation.ts', STAT);
    for (const target of ['copy/tests/Fixtures/SAVES', 'copy/CORE']) {
      expect(run([join(dir, target), '--write']), target).toMatchObject({ code: 0, written: [] });
    }
    expect(readFileSync(save, 'utf8')).toContain('kicking');
    expect(readFileSync(check, 'utf8')).toBe(STAT);
  });

  const PATCH = '--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a;\n+x.stats.kicking;\n';

  it('does not put a rewritten patch in src, by any letter case', () => {
    const { anyCase } = game();
    const patch = put('fix.patch', PATCH);
    for (const to of ['game/src/out.ts', 'game/src/ui/out.ts', ...(anyCase ? ['game/SRC/out.ts', 'game/Src/UI/out.ts'] : [])]) {
      expect(run(['--patch', patch, '--write', '--out', join(dir, to)]), to).toMatchObject({ code: 1, written: [] });
      expect(existsSync(join(dir, to)), to).toBe(false);
    }
    expect(run(['--patch', patch, '--write', '--out', join(dir, 'game/out.patch')]).code).toBe(0);
  });

  it('does not follow a link to a file that is not there yet', () => {
    game();
    const patch = put('fix.patch', PATCH);
    const link = join(dir, 'link.patch');
    symlinkSync(join(dir, 'game/src/out.ts'), link);
    for (const more of [[], ['--allow-repo-src']]) {
      expect(run(['--patch', patch, '--write', '--out', link, ...more])).toMatchObject({ code: 1, written: [] });
    }
    expect(existsSync(join(dir, 'game/src/out.ts'))).toBe(false);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
  });

  it('leaves its own script, rules and test alone, as they hold the old names', () => {
    const own = ['scripts/fork-stage2-rename.ts', 'scripts/lib/stage2Rename.ts', 'tests/scripts/forkStage2Rename.test.ts'];
    const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
    for (const p of own) put(`copy/${p}`, read(p));
    const other = put('copy/scripts/soak.ts', STAT);
    const r = run([join(dir, 'copy'), '--write', '--save-format']);
    expect(r.code).toBe(0);
    expect(r.written.map((p) => p.endsWith('soak.ts'))).toEqual([true]);
    expect(readFileSync(other, 'utf8')).toBe('x.stats.shooting;\n');
    for (const p of own) {
      expect(readFileSync(join(dir, 'copy', p), 'utf8') === read(p), p).toBe(true);
      expect(r.lines.some((l) => l.startsWith('Skipped') && l.includes(p.split('/').pop()!)), p).toBe(true);
    }
  });

  it('skips a checkout inside the folder, node_modules and captured saves', () => {
    put('all/game/.git/HEAD', '');
    const inner = put('all/game/src/a.ts', STAT);
    const dep = put('all/node_modules/a.ts', STAT);
    const save = put('all/tests/fixtures/saves/v1.json', '{"stats":{"speed":1,"kicking":2}}');
    expect(run([join(dir, 'all'), '--write'])).toMatchObject({ code: 0, written: [] });
    expect(readFileSync(inner, 'utf8') + readFileSync(dep, 'utf8')).toBe(STAT + STAT);
    expect(readFileSync(save, 'utf8')).toContain('kicking');
  });

  it('refuses arguments it does not know, and writes nothing', () => {
    const f = put('copy/a.ts', STAT);
    for (const args of [[], [join(dir, 'copy'), '--wirte'], [join(dir, 'nope'), '--write'], [join(dir, 'copy'), join(dir, 'copy')], ['--patch']]) {
      expect(run(args)).toMatchObject({ code: 1, written: [] });
    }
    expect(readFileSync(f, 'utf8')).toBe(STAT);
  });

  const OLD = `const a = 1;\nconst base = { speed: 1, kicking: 2 };\nfunction f(kicking: Side) {}\n// Kicking\nconst z = p.stats.footyIQ;\n`;
  const NEW = OLD.replace('const a = 1;', 'const a = p.stats.kicking;').replace('p.stats.footyIQ', 'p.stats.footyIQ + 1');

  it('rewrites a patch so it applies after the rename and gives the renamed result', () => {
    const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8' });
    const at = put('repo/src/a.ts', OLD);
    const repo = join(dir, 'repo');
    git(repo, 'init', '-q');
    git(repo, 'add', '.');
    writeFileSync(at, NEW);
    const patch = put('fix.patch', `Subject: Kicking and footyIQ stay in the message\n\n${git(repo, 'diff')}`);
    const out = join(dir, 'fixed.patch');

    expect(run(['--patch', patch])).toMatchObject({ code: 0, written: [] });
    expect(run(['--patch', patch, '--write']).code).toBe(1);
    expect(run(['--patch', patch, '--write', '--out', out]).code).toBe(0);
    expect(run(['--patch', patch, '--write', '--out', out]).code).toBe(1);
    expect(readFileSync(out, 'utf8')).toContain('Subject: Kicking and footyIQ stay in the message');

    writeFileSync(at, renameText(OLD).text);
    git(repo, 'apply', out);
    expect(readFileSync(at, 'utf8')).toBe(renameText(NEW).text);
    expect(readFileSync(at, 'utf8')).toContain('p.stats.hoopsIQ + 1');
  });

  it('leaves a shared line of a patch alone when its two sides disagree', () => {
    const patch = ['--- a/x.ts', '+++ b/x.ts', '@@ -1,3 +1,3 @@', ' const s = {', '-  speed: 1,', '+  direct: 1,', '   kicking: 2,', ''].join('\n');
    const r = renamePatch(patch);
    expect(r.text).toBe(patch);
    expect(r.held).toMatchObject([{ line: 7, reason: 'patch-context' }]);
  });

  it('dry runs over the real src without writing a byte, and knows it is protected', () => {
    const src = join(ROOT, 'src');
    const read = (d: string): Map<string, string> => {
      const all = new Map<string, string>();
      for (const e of readdirSync(d, { withFileTypes: true, recursive: true })) {
        if (!e.isFile()) continue;
        const p = join(e.parentPath, e.name);
        all.set(p, `${statSync(p).mtimeMs}:${readFileSync(p, 'latin1')}`);
      }
      return all;
    };
    const before = read(src);
    const dry = run([src]);
    expect(dry).toMatchObject({ code: 0, written: [] });
    expect(dry.lines[dry.lines.length - 1]).toMatch(/^Dry run/);
    // Asked, not tried: no test passes --write for a real checkout.
    if (existsSync(join(ROOT, '.git'))) expect(protectedSource(src)).toBe(src);
    const after = read(src);
    expect([...after.keys()]).toEqual([...before.keys()]);
    expect([...after].filter(([p, body]) => before.get(p) !== body).map(([p]) => p)).toEqual([]);
  });
});
