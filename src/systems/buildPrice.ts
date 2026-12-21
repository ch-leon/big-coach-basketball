// src/systems/buildPrice.ts — what a building costs the club (Stage 3b, #1022;
// docs/specs/club-loop-stage-3b-sponsors.md, Perks). One read model for the
// price of a new building (level 1) or an upgrade into a level: the usual
// `upgradeCost`, less Bolts & All Hardware's 10% while its perk is on, rounded
// to the nearest $100. The Build screen, the facility card, the placement bar,
// the purchase, its Undo and the "can't afford" reason all read it, so the price
// shown is the price charged. A purchase keeps what it paid (`constructionSpend`,
// the Undo's own copy), so an Undo after the perk stops still refunds what was paid.
// Not staff, set plays, signing fees, cap upgrades, Card Week blueprints, the
// move fee or the demolish refund. Pure.
import type { GameState } from '../core/state';
import { SPONSORS } from '../data/sponsors';
import { upgradeCost, type FacilityDef } from '../data/facility';
import { clubLoopOn } from './clubLoop';
import { sponsorPerkOn } from './sponsors';

/** The slice of the career the price reads; every part optional so a bare test state still prices. */
export interface BuildPriceState {
  season?: number | undefined;
  clubLoop?: GameState['clubLoop'] | undefined;
  competitions?: GameState['competitions'] | undefined;
  cardWeek?: GameState['cardWeek'] | undefined;
  facilities?: readonly { defId: string; level?: number }[] | undefined;
}

/** The percent off buildings and upgrades: Bolts & All's, in the club loop while its perk is on; else 0. */
export function buildDiscountPercent(state: BuildPriceState): number {
  if (!state.clubLoop || !state.facilities || !clubLoopOn({ competitions: state.competitions, cardWeek: state.cardWeek } as Pick<GameState, 'competitions' | 'cardWeek'>)) return 0;
  const perk = SPONSORS.boltsAndAll.perk;
  if (perk.kind !== 'buildDiscount') return 0;
  return sponsorPerkOn({ season: state.season, clubLoop: state.clubLoop, facilities: state.facilities as GameState['facilities'] }, 'boltsAndAll') ? perk.percent : 0;
}

/** The usual price into `level`, less the discount, rounded to the nearest $100 when there is one. */
export function buildPrice(state: BuildPriceState, def: FacilityDef, level: 1 | 2 | 3 = 1): number {
  const usual = upgradeCost(def, level);
  const percent = buildDiscountPercent(state);
  return percent > 0 ? Math.round((usual * (100 - percent)) / 10000) * 100 : usual;
}

/** The price with the usual one beside it, for the screens that strike the old one through: `was` is null with no discount. */
export function buildPriceView(state: BuildPriceState, def: FacilityDef, level: 1 | 2 | 3 = 1): { price: number; was: number | null } {
  const price = buildPrice(state, def, level);
  const usual = upgradeCost(def, level);
  return { price, was: price < usual ? usual : null };
}
