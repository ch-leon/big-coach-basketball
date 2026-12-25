// npm run qa:promises -- [--careers 3] [--seasons 1] [--rotation standard|tight|deep|board] [--coach newcomer] [--out <directory>]
// How often an ordinary club keeps its promised minutes (docs/specs/basketball-club-features.md §3).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isRotation, ROTATIONS } from '../src/match/club/plans';
import { PERSONAS } from '../src/qa/personas';
import type { PromisePlan } from '../src/qa/personas/promises';
import { runLeaguePersona } from '../src/qa/personas/league';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: { careers: { type: 'string', default: '3' }, seasons: { type: 'string', default: '1' }, rotation: { type: 'string' }, coach: { type: 'string' }, out: { type: 'string' } },
});
const rotations: PromisePlan[] = values.rotation === 'board' ? ['board'] : isRotation(values.rotation) ? [values.rotation] : [...ROTATIONS, 'board'];
const pct = (n: number, of: number): string => (of ? `${Math.round(100 * n / of)}%` : '-');
const at = (sorted: readonly number[], q: number): string => (sorted.length ? `${sorted[Math.floor((sorted.length - 1) * q)]}%` : '-');

const lines = ['| Rotation | Coach | Role | Judged | Kept | Share, lowest tenth | Share, middle | Share, highest tenth | Morale at the end |', '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
for (const rotation of rotations) for (const { id } of PERSONAS.filter((p) => !values.coach || p.id === values.coach)) {
  const seasons = [];
  for (let n = 1; n <= Number(values.careers); n++) {
    const run = await runLeaguePersona({ mode: 'persona', careerMode: 'league', persona: id, seed: 7919 * n, seasons: Number(values.seasons), promises: rotation });
    if (run.problems.length) throw new Error(run.problems.join('; '));
    seasons.push(...run.seasons.map((s) => s.promises!));
  }
  for (const role of ['starter', 'rotation'] as const) {
    const all = seasons.map((s) => s[role]), shares = all.flatMap((t) => t.shares).sort((a, b) => a - b);
    const judged = shares.length, kept = all.reduce((n, t) => n + t.kept, 0);
    lines.push(`| ${rotation} | ${id} | ${role} | ${judged} | ${pct(kept, judged)} | ${at(shares, 0.1)} | ${at(shares, 0.5)} | ${at(shares, 0.9)} | ${Math.round(seasons.reduce((n, s) => n + s.morale, 0) / seasons.length)} |`);
  }
}
const report = `${lines.join('\n')}\n`;
if (values.out) {
  mkdirSync(values.out, { recursive: true });
  writeFileSync(join(values.out, `promises-${values.rotation ?? 'all'}-${values.coach ?? 'all'}.md`), report);
}
console.log(report);
