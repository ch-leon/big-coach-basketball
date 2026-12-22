// src/match/lab/sheets.ts — team sheets for the lab from the fictional league's
// clubs (real names, colours and generated rosters), so the lab needs no save.
// The trait mode lets a mechanic be watched in isolation: as rolled, with no
// traits at all, or with every player a superstar.
import { RIVAL_CLUBS } from '../../data/league';
import { POOL_IDS, TRAITS, type TraitInstance } from '../../data/traits';
import { teamSheetFromRival } from '../league/sheets';
import { makeRng } from '../../utils/rng';
import type { RosterEntry, TeamSheet } from '../../sim/events';
import { DEFAULT_TACTICS, type TeamTactics } from '../league/presets';
import { PLAYS, stylePlays } from '../league/plays';
import { MATCH_PREVIEW } from '../preview';
import { previewSheet } from './previewSheets';

export interface LabClub {
  id: string;
  name: string;
}

export const LAB_CLUBS: readonly LabClub[] = [
  ...(MATCH_PREVIEW ? [{ id: 'preview-home', name: 'Even Home (60)' }, { id: 'preview-away', name: 'Even Away (60)' }] : []),
  ...RIVAL_CLUBS.map((c) => ({ id: c.id, name: c.name })),
];

export const DEFAULT_HOME = LAB_CLUBS[0]?.id ?? 'home';
export const DEFAULT_AWAY = LAB_CLUBS[1]?.id ?? 'away';

/**
 * gen: traits as the club rolled them · none: strip them · stars: two level-III position traits each ·
 * jets2 / jets3: both wingers Jets II or III and nobody else a trait, so Flat chat (specials.md) is the
 * only special on the field. boot2 / boot3: the halfback Big Boot II or III (The big one); hitman2 /
 * hitman3: the hooker Hitman II or III (Line him up), the same way.
 */
export type TraitMode = 'gen' | 'none' | 'stars' | 'jets2' | 'jets3' | 'boot2' | 'boot3' | 'hitman2' | 'hitman3';
export const TRAIT_MODES: readonly TraitMode[] = ['gen', 'none', 'stars', 'jets2', 'jets3', 'boot2', 'boot3', 'hitman2', 'hitman3'];

/** The specials modes: the one position given the trait, at level II or III, and nobody else a trait. */
const SPECIAL_MODES: Readonly<Partial<Record<TraitMode, { position: RosterEntry['position']; id: TraitInstance['id']; level: 2 | 3 }>>> = {
  jets2: { position: 'winger', id: 'jets', level: 2 },
  jets3: { position: 'winger', id: 'jets', level: 3 },
  boot2: { position: 'halfback', id: 'bigBoot', level: 2 },
  boot3: { position: 'halfback', id: 'bigBoot', level: 3 },
  hitman2: { position: 'hooker', id: 'hitman', level: 2 },
  hitman3: { position: 'hooker', id: 'hitman', level: 3 },
};
export const isTraitMode = (s: string | null | undefined): s is TraitMode => TRAIT_MODES.includes(s as TraitMode);

/**
 * Sheet for a club id; unknown ids fall back to the first club. `tactics`
 * overrides the club's own style per preset (BAK-208 §5) for the lab's picker.
 */
export function labSheet(clubId: string, traits: TraitMode = 'gen', tactics: Partial<TeamTactics> = {}): TeamSheet {
  const club = RIVAL_CLUBS.find((c) => c.id === clubId) ?? RIVAL_CLUBS[0];
  if (!club) throw new Error('no clubs defined');
  const base = (MATCH_PREVIEW && previewSheet(clubId)) || teamSheetFromRival(club);
  const sheet: TeamSheet = { ...base, tactics: { ...(base.tactics ?? { attack: 'balanced', defence: 'slide' }), ...stripUndefined(tactics) } };
  if (traits === 'gen' || !sheet.roster) return sheet;
  return {
    ...sheet,
    roster: sheet.roster.map((r, i) => withMode(r, traits, `${club.id}:${i}`)),
    ...(sheet.bench ? { bench: sheet.bench.map((r, i) => withMode(r, traits, `${club.id}:bench:${i}`)) } : {}),
  };
}

function stripUndefined(t: Partial<TeamTactics>): Partial<TeamTactics> {
  const out: Partial<TeamTactics> = {};
  if (t.attack) out.attack = t.attack;
  if (t.defence) out.defence = t.defence;
  return out;
}

function withMode(r: RosterEntry, mode: TraitMode, key: string): RosterEntry {
  const { traits: _drop, ...rest } = r;
  if (mode === 'none') return rest;
  const special = SPECIAL_MODES[mode];
  if (special) return r.position === special.position ? { ...rest, traits: [{ id: special.id, level: special.level }] } : rest;
  return { ...rest, traits: starTraits(r.position, key) };
}

/** Two different position-fit traits at level III, deterministic per player. */
export function starTraits(position: RosterEntry['position'], key: string): TraitInstance[] {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  const rng = makeRng(h);
  const fit = POOL_IDS.filter((id) => TRAITS[id].fit === null || TRAITS[id].fit!.includes(position));
  const pool = rng.shuffle(fit.length >= 2 ? fit : POOL_IDS);
  return pool.slice(0, 2).map((id) => ({ id, level: 3 as const }));
}

/** The lab's `plays=1` (#326): the sheet takes the first three plays of its style's family (Balanced borrows the width coach's). */
export function withPlays(sheet: TeamSheet, on: boolean | undefined): TeamSheet {
  if (!on) return sheet;
  return { ...sheet, plays: stylePlays((sheet.tactics ?? DEFAULT_TACTICS).attack).slice(0, PLAYS.takeMax) };
}
