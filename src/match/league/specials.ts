// src/match/league/specials.ts — specials in the live match (docs/specs/specials.md,
// "The rules"). The catalogue is data (src/data/specials.ts); the live sim runs
// them (live/setPlays.ts). Pure: who on a sheet has one, why one can't be called
// now, and the rule that calls one for a side whose coach doesn't (rivals, a
// skipped stretch, and the player himself late in a half). No dice: a special
// steers the ball to its man with a script the sim already has.
import { SPECIALS_BY_ID, SPECIALS_CATALOGUE, type SpecialId } from '../../data/specials';
import { traitLevel, type TraitInstance } from '../../data/traits';
import { POSTS_CHARGE, POSTS_CHARGE_PLAY, playWhen, type PlayFacts } from './plays';
import { PROP } from './roles';

/** The specials knobs (tuning reference, group `specials`). Overridable by name in balance experiments (tuning.ts). */
export const SPECIALS = {
  /** 1 = specials as the spec has them; 0 = today's Posts charge rule, untouched (the kill switch). */
  on: 1,
  /** Each player's special fires this many times a half (rule 2). A substitute brings his own. */
  perHalf: 1,
  /** At most this many specials on a team sheet, bench included (rule 3). */
  sheetMax: 3,
  /**
   * The last share of each half in which a special still unspent on a side whose coach
   * holds it is called by the player himself (D4). Golden point counts as late.
   */
  selfCallLast: 0.25,
  /**
   * The rule calls specials for sides whose coach doesn't hold them: rivals and a skipped
   * stretch (rule 7). 0 = no rule calls there (a plan's "without" row); the player's own
   * late call on a held side still happens.
   */
  ai: { on: 1 },
};

/** The shirts a special is run from. Posts charge is the prop's short ball (POSTS_CHARGE_PLAY's script). */
export const SPECIAL_SLOTS: Readonly<Record<SpecialId, readonly number[]>> = {
  'posts-charge': [PROP],
};

/** A man on a sheet who holds a special (rule 1), keyed as the live sim keys its players (squad id, else name). */
export interface SheetSpecial {
  key: string;
  id: SpecialId;
  level: number;
}

/**
 * A sheet's specials (rules 1 and 3): each man whose trait opens one, at most
 * `max`, the highest level first, then catalogue order, then sheet order (the
 * nine, then the bench). Pure.
 */
export function sheetSpecials(entries: readonly { key: string; traits?: readonly TraitInstance[] | undefined }[], max = SPECIALS.sheetMax): SheetSpecial[] {
  const found: (SheetSpecial & { order: number; at: number })[] = [];
  entries.forEach((e, at) => {
    SPECIALS_CATALOGUE.forEach((def, order) => {
      const level = traitLevel(e.traits ?? [], def.trait);
      if (level >= def.minLevel) found.push({ key: e.key, id: def.id, level, order, at });
    });
  });
  return found
    .sort((a, b) => b.level - a.level || a.order - b.order || a.at - b.at)
    .slice(0, Math.max(0, Math.floor(max)))
    .map(({ key, id, level }) => ({ key, id, level }));
}

/** What the sim knows about one special now, for its refusal (rules 2, 4 and 7, and the move's own limits). */
export interface SpecialFacts {
  /** The match is in open play, a tackle or a ruck (not a break, a kick at goal, a scrum or full time). */
  live: boolean;
  /** His side has the ball. */
  attacking: boolean;
  /** He is on the field in a shirt the special runs from, not on his way off or in the bin. */
  fielded: boolean;
  /** He is up and able: not hurt, not down in a tackle. */
  fit: boolean;
  /** The half he last used it in, when he has used up this half's (perHalf); null when he has one left. */
  spentIn: number | null;
  /** His coach has called it and it is waiting for the play-the-ball. */
  called: boolean;
  /** His side has had or called its play this set (rule 4: a special takes the set's play). */
  playTaken: boolean;
  /** Where the ball will be played from (the next play-the-ball while it is carried). */
  play: PlayFacts;
  /** Metres from the middle of the posts, across the field, of the ball now. */
  fromPostsM: number;
}

/** Why a special can't be called now (the tray's greyed reason), or null when it can. Pure, no dice. */
export function specialRefusal(id: SpecialId, f: SpecialFacts): string | null {
  const def = SPECIALS_BY_ID[id];
  if (SPECIALS.on <= 0) return 'not on';
  if (!f.live) return 'at the breaks';
  if (def.way === 'attack' && !f.attacking) return 'not your ball';
  if (def.way === 'defence' && f.attacking) return 'not while you have the ball';
  if (!f.fielded) return 'not on the field';
  if (!f.fit) return 'he’s down';
  if (f.spentIn !== null) return f.spentIn === 1 ? '2nd half' : 'used';
  if (f.called) return 'called';
  if (f.playTaken) return 'one play a set';
  if (id === 'posts-charge') {
    const why = playWhen(POSTS_CHARGE_PLAY, f.play);
    if (why === 'last tackle' || why === 'the kick’s away') return why;
    if (f.play.tackle < 1 || f.play.tackle > 4) return 'tackles 1–4';
    if (why !== null || f.fromPostsM > POSTS_CHARGE.maxFromPostsM) return 'not near the posts';
  }
  return null;
}

/** Is this the last `SPECIALS.selfCallLast` of the half (golden point always is)? */
export function lateInHalf(half: number, halves: number, secondsIn: number, halfSeconds: number): boolean {
  if (half > halves) return true;
  return secondsIn >= (1 - SPECIALS.selfCallLast) * halfSeconds;
}

/** One man's special as the rule sees it at a play-the-ball: null `refusal` when it would go now. */
export interface SpecialChance {
  id: SpecialId;
  slot: number;
  key: string;
  refusal: string | null;
}

/**
 * The rule that calls a special nobody called (rule 7, D4): no dice. A side whose
 * coach holds his specials (the coach's own, in a match he is watching) waits for
 * him until the last quarter of the half, when the player calls it himself. Any
 * other side (rivals, a skipped stretch) calls it whenever it may, unless
 * `specials.ai.on` is 0. The first chance that may go, in the order given.
 */
export function pickAutoSpecial(chances: readonly SpecialChance[], who: { held: boolean; late: boolean }): SpecialChance | null {
  if (SPECIALS.on <= 0) return null;
  if (who.held ? !who.late : SPECIALS.ai.on <= 0) return null;
  return chances.find((c) => c.refusal === null) ?? null;
}
