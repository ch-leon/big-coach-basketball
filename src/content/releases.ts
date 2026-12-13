import { version } from '../../package.json';
import entries from './changelog.json';

export interface ReleaseEntry {
  version: string;
  date: string;
  bullets: readonly string[];
  details?: readonly string[];
}

export const APP_VERSION = version;
export const CHANGELOG: readonly ReleaseEntry[] = entries;

const PLAIN_VERSION = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(BigInt);
  const right = b.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) {
    if (left[i] < right[i]) return -1;
    if (left[i] > right[i]) return 1;
  }
  return 0;
}

export function newerRelease(candidate: string, installed: string): boolean {
  return PLAIN_VERSION.test(candidate) && PLAIN_VERSION.test(installed) && compareVersions(candidate, installed) > 0;
}

function isLine(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === value && value.length > 0 && !/[\r\n]/.test(value);
}

export function validateChangelog(changelog: readonly ReleaseEntry[], currentVersion: string): void {
  if (changelog[0]?.version !== currentVersion) {
    throw new Error('The newest entry must match the app version.');
  }
  let previous: string | undefined;
  for (const entry of changelog) {
    if (!PLAIN_VERSION.test(entry.version)) throw new Error(`Invalid release version: ${entry.version}`);
    if (previous !== undefined && compareVersions(previous, entry.version) <= 0) {
      throw new Error('Changelog versions must be unique and ordered newest first.');
    }
    previous = entry.version;
    const time = Date.parse(entry.date);
    if (!ISO_DAY.test(entry.date) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== entry.date) {
      throw new Error(`Invalid release date for ${entry.version}`);
    }
    if (!Array.isArray(entry.bullets) || entry.bullets.length < 3 || entry.bullets.length > 4 || !entry.bullets.every(isLine)) {
      throw new Error(`Release ${entry.version} needs 3 or 4 nonempty, single-line bullets.`);
    }
    if (entry.details !== undefined && (!Array.isArray(entry.details) || !entry.details.every(isLine))) {
      throw new Error(`Release ${entry.version} has invalid details.`);
    }
    formatReleaseNotes(changelog, entry.version, 'play');
    formatReleaseNotes(changelog, entry.version, 'app-store');
  }
}

const STORE_LIMITS = { play: 500, 'app-store': 4000 } as const;
export type ReleaseNoteStore = keyof typeof STORE_LIMITS;

export function formatReleaseNotes(
  changelog: readonly ReleaseEntry[], version: string, store: ReleaseNoteStore,
): string {
  const entry = changelog.find((item) => item.version === version);
  if (!entry) throw new Error(`Unknown release: ${version}`);
  const text = entry.bullets.map((bullet) => `- ${bullet}`).join('\n');
  const limit = STORE_LIMITS[store];
  if (text.length > limit) throw new Error(`Release ${version} exceeds ${limit} characters for ${store}.`);
  return text;
}

/** Never move the marker backwards, even when a tester installs an older build. */
export function releaseNotice(seen: string | null, current = APP_VERSION, notes = CHANGELOG) {
  if (!seen || !PLAIN_VERSION.test(seen)) return { kind: 'baseline' } as const;
  const entry = notes.find(item => item.version === current);
  if (!entry || compareVersions(current, seen) <= 0) return { kind: 'skip' } as const;
  const earlier = notes.filter(item =>
    compareVersions(item.version, seen) > 0 && compareVersions(item.version, current) < 0).length;
  return { kind: 'show', entry, earlier } as const;
}
