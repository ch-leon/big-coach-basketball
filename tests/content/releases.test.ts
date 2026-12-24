import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, CHANGELOG, formatReleaseNotes, releaseNotice, validateChangelog } from '../../src/content/releases';
import type { ReleaseEntry } from '../../src/content/releases';

const entry = (version: string, bullets = ['Pick your club.', 'Build your squad.', 'Chase a title.']): ReleaseEntry => ({
  version, date: '2026-12-10', bullets,
});
const formats = ['play', 'app-store'] as const;
const readRepo = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

describe('release changelog', () => {
  it('matches the app, lockfile and native marketing versions', () => {
    expect(() => validateChangelog(CHANGELOG, APP_VERSION)).not.toThrow();
    const lock = JSON.parse(readRepo('package-lock.json'));
    expect(lock.version).toBe(APP_VERSION);
    expect(lock.packages[''].version).toBe(APP_VERSION);
    // Play builds take the tag from CI (ANDROID_VERSION_NAME); the gradle fallback is what a local or test-APK build shows.
    const android = [...readRepo('android/app/build.gradle').matchAll(/ANDROID_VERSION_NAME'\)\s*\?:\s*'([^']+)'/g)].map((m) => m[1]);
    const ios = [...readRepo('ios/App/App.xcodeproj/project.pbxproj').matchAll(/^\s*MARKETING_VERSION = ([^;]+);/gm)].map((m) => m[1]);
    expect([...new Set(android)]).toEqual([APP_VERSION]);
    expect([...new Set(ios)]).toEqual([APP_VERSION]);
  });

  it('talks about the basketball game, in no rugby league words', () => {
    const rugby = /rugby|\bnrl\b|footy|kick|\btr(y|ies)\b|scrum|tackl|line-?out|offload|conversion|sin.?bin|origin|champions series|half-?back|hooker|\bprops?\b|grand final|play the ball|state of/i;
    for (const { bullets, details = [] } of CHANGELOG) for (const line of [...bullets, ...details]) expect(line).not.toMatch(rugby);
    expect('Coach a local club from kickoff to finals').toMatch(rugby);
    expect(CHANGELOG.flatMap((e) => e.bullets).join(' ')).toMatch(/basketball/);
  });

  it('accepts newest-first numeric versions and rejects inversions and duplicates', () => {
    expect(() => validateChangelog([entry('1.10.0'), entry('1.9.0')], '1.10.0')).not.toThrow();
    expect(() => validateChangelog([entry('1.9.0'), entry('1.10.0')], '1.9.0')).toThrow(/newest first/);
    expect(() => validateChangelog([entry('1.0.0'), entry('1.0.0')], '1.0.0')).toThrow(/newest first/);
  });

  it('rejects missing, stale or malformed releases', () => {
    expect(() => validateChangelog([], '1.0.0')).toThrow(/newest entry/);
    expect(() => validateChangelog([entry('1.0.0')], '1.0.1')).toThrow(/newest entry/);
    expect(() => validateChangelog([entry('01.0.0')], '01.0.0')).toThrow(/version/);
    expect(() => validateChangelog([{ ...entry('1.0.0'), date: '2026-02-31' }], '1.0.0')).toThrow(/date/);
    expect(() => validateChangelog([entry('1.0.0', ['Too few.'])], '1.0.0')).toThrow(/bullets/);
    expect(() => validateChangelog([entry('1.0.0', ['Ready.', 'New\nline.', 'Go.'])], '1.0.0')).toThrow(/bullets/);
    expect(() => validateChangelog([entry('1.0.0', ['Ready.', ' ', 'Go.'])], '1.0.0')).toThrow(/bullets/);
  });

  it('prints one version as plain store text without including optional in-game detail', () => {
    const notes = [{ ...entry('1.0.0'), details: ['More in-game context.'] }];
    for (const store of formats) {
      expect(formatReleaseNotes(notes, '1.0.0', store)).toBe('- Pick your club.\n- Build your squad.\n- Chase a title.');
      expect(() => formatReleaseNotes(notes, '1.3.0', store)).toThrow(/Unknown release/);
    }
  });

  it('rejects over-length export without truncating a bullet', () => {
    const notes = [entry('1.0.0', ['a'.repeat(490), 'Play.', 'Win.'])];
    expect(() => formatReleaseNotes(notes, '1.0.0', 'play')).toThrow(/500 characters/);
    expect(formatReleaseNotes(notes, '1.0.0', 'app-store')).toContain('Play.');
    expect(() => formatReleaseNotes([entry('1.0.0', ['a'.repeat(4000), 'Play.', 'Win.'])], '1.0.0', 'app-store')).toThrow(/4000 characters/);
  });
});

describe('release notice', () => {
  const notes = ['1.10.0', '1.9.0', '1.8.0', '1.7.0'].map(v => entry(v));
  it.each([[null, 'baseline'], ['broken', 'baseline'], ['1.0', 'baseline'],
    ['1.10.0', 'skip'], ['2.0.0', 'skip'], ['1.9.0', 'show']])('%s → %s', (seen, kind) => {
    expect(releaseNotice(seen, '1.10.0', notes).kind).toBe(kind);
  });
  it('counts only missed entries and requires current notes', () => {
    expect(releaseNotice('1.7.0', '1.10.0', notes)).toEqual({ kind: 'show', entry: notes[0], earlier: 2 });
    expect(releaseNotice('1.7.0', '1.11.0', notes).kind).toBe('skip');
  });
});
