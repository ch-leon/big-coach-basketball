// src/match/league/whatWon.ts — what a match's traits and specials did, tallied off the
// sim's own events for the report's "What won it" (#1585, docs/specs/specials.md, Full time).
// A read: no dice, no sim change, nothing in the recorded events. The recorder feeds it every
// tick's events (match.ts), so a watched match, a skipped one and a resumed one all tally the
// same way, from the same events, and agree.
//
// A trait is credited to the player the event names. Three kinds are left out because the
// name on the event is not the player the trait belongs to, or the trait did not win anything:
// a tackle (it credits the carrier's Wrecking Ball to the tackler's event), a penalty and a
// missed gamble (Hothead's and the Gambler's costs). A double-edged trait's own credits are
// dropped too: Razzle Dazzle's flick sparkles whether it sticks or spills.
import { TRAITS, traitOfLabel } from '../../data/traits';
import { isSpecialId } from '../../data/specials';
import type { Side, SimEvent } from '../core/snapshot';
import type { SpecialRecord, TeamSheet, TraitCredit, WhatWon } from '../../sim/events';
import { matchSideActors } from '../../sim/matchActors';

/** Sim event kinds whose trait label is not a win for the player the event names. */
const NOT_A_WIN: ReadonlySet<string> = new Set(['tackle', 'penalty', 'gamble']);

export class WhatWonTally {
  private readonly traits = new Map<string, TraitCredit>();
  private readonly specials: SpecialRecord[] = [];
  private readonly actors: Record<Side, ReturnType<typeof matchSideActors>>;

  constructor(sheets?: Readonly<Record<Side, TeamSheet>>) {
    this.actors = { home: matchSideActors(sheets?.home), away: matchSideActors(sheets?.away) };
  }

  note(e: SimEvent): void {
    if (e.recalled || e.side === undefined || (!e.player && e.playerId === undefined)) return;
    const fired = e.kind === 'signature-play' || e.kind === 'special';
    const success = e.kind === 'signature-success' || e.kind === 'special-success';
    if (!fired && !success && (!e.trait || NOT_A_WIN.has(e.kind))) return;
    const actor = this.actors[e.side](e);
    if (!actor) return;
    const { player, playerId, key } = actor;
    const idField = playerId === undefined ? {} : { playerId };
    if (fired) {
      // Posts charge launches as `signature-play`, Flat chat (no script of its own) as `special`, as in
      // specialCard.specialFired. Detail: `posts-charge:coach` when the coach called it, `posts-charge` when the player or a rival's rule did (live/setPlays.ts).
      const [id, by] = (e.detail ?? '').split(':');
      if (player && isSpecialId(id)) this.specials.push({ side: e.side, player, ...idField, special: id, byCoach: by === 'coach', cameOff: false });
      return;
    }
    if (success) {
      // The man's latest firing of it that has not come off yet.
      for (let i = this.specials.length - 1; i >= 0; i--) {
        const s = this.specials[i]!;
        const samePlayer = s.playerId === playerId && (playerId !== undefined || s.player === player);
        if (s.side === e.side && samePlayer && s.special === e.detail && !s.cameOff) {
          s.cameOff = true;
          return;
        }
      }
      return;
    }
    if (!player || !e.trait) return;
    const t = traitOfLabel(e.trait);
    if (!t || TRAITS[t.id].bad) return;
    const traitKey = JSON.stringify([e.side, key, e.trait]);
    const seen = this.traits.get(traitKey);
    if (seen) seen.count++;
    else this.traits.set(traitKey, { side: e.side, player, ...idField, trait: e.trait, count: 1 });
  }

  /** The tally so far, copied; undefined when no trait was credited and no special fired. */
  result(): WhatWon | undefined {
    if (!this.traits.size && !this.specials.length) return undefined;
    return { traits: [...this.traits.values()].map((c) => ({ ...c })), specials: this.specials.map((s) => ({ ...s })) };
  }
}
