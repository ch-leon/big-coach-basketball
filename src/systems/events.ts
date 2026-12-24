import { awaitingCampReplay } from './parkedLeagueFixture';
// src/systems/events.ts — the random events deck (GitHub #75). Draws at most one
// card a week from data/events.ts, resolves the player's choice (or the card's
// default once ANSWER_WEEKS pass) and runs the temporary modifiers choices leave
// behind. Pure functions plus one tick hook and chooseEvent() for the UI.
//
// Randomness comes from the deck's own seeded stream (state.eventDeck.rng), so
// drawing cards never moves the main rngSeed and never reshuffles a match.
// The store commits the outcome, cash and books together. News follows the commit.
import { getState, setState, type ActiveModifier, type EventDeckState, type GameState, type PendingEvent, type Player, type RivalClub } from '../core/state';
import { bus, type NoticeSubject } from '../core/events';
import { miniMissionSheetsForDraw, recordLeagueMiniMissionDraw, registerLeagueRolloverHook, registerSeasonHook, registerTickHook, TICK_ORDER, weekHeld } from '../core/time';
import { overallRating } from '../data/player';
import type { MiniMissionDraw } from '../data/miniMissions';
import { lessonConflict } from './miniMissions/mentoring';
import { curfewTraitConflict } from './miniMissions/curfew';
import { chooseMiniMission, miniMissionCandidates } from './miniMissions/offers';
import { SPONSORS } from '../data/sponsors';
import { ROMAN, TRAITS, traitLevel, withTrait, type TraitLevel } from '../data/traits';
import {
  cardById, closedGatesFlag, EVENT_CARDS, STORY_CARDS, WEEKLY_CARDS, type EventCardDef, type EventEffect, type SubjectRule,
} from '../data/events';
import { BOARD, EVENTS, ON_FIELD, SQUAD_CAP, WEEKS_PER_SEASON, WILDCARDS } from '../config';
import { transferBetweenClubs } from './playerTransfers';
import { bookPlayerMovement } from './playerCareer';
import { stampMovement } from './economy';
import { sponsorPerkOn } from './sponsors';
import { applyAssignmentAward } from './assignmentTraining';
import { levelPointSpendMode, spendsPointsMyself, traitMult } from './training';
import { signingFee } from './freeagency';
import { hasStaff, WELFARE_CARDS } from './staff';
import { isFieldable, isSelectable } from './lineup';
import { awayPlayerIds } from './playerAssignments';
import { clubReservations, scheduledClubFixtures } from './playerAvailability';
import { endCurfewBan, reviewSuspension, suspensionAfterGear, withSuspension } from './suspension';
import { makeRng, type Rng } from '../utils/rng';
import { fmtMoney } from '../utils/money';
import { supporterChangeText } from './supporters';
import { clubLoopOn } from './clubLoop';
import { clampMorale } from './morale';
import { getCurrentFixture, PLAYER_ID } from './fixtures';
import { elapsedInterval } from '../core/season';
import { fixtureBridge, hasStructuralCalendar } from './competitionCalendar';

/** Tick order: after morale (55) so a card's morale change isn't drifted the same week, before free agency (60). */
export const EVENTS_TICK_ORDER = 58;

/** Weeks since the start of season 1 (season 1 week 1 = 1). Cooldowns and expiry use it. */
export function absWeek(season: number, week: number): number {
  return (season - 1) * WEEKS_PER_SEASON + week;
}

// ── Text ─────────────────────────────────────────────────────────────────────

/** Fill {player} and {club} in a card's text. */
export function fillText(
  text: string,
  ctx: { subjectName?: string | undefined; clubName: string; vars?: Record<string, string> | undefined },
): string {
  let out = text.replace(/\{player\}/g, ctx.subjectName ?? 'A player').replace(/\{club\}/g, ctx.clubName);
  for (const [k, v] of Object.entries(ctx.vars ?? {})) out = out.split(`{${k}}`).join(v);
  return out;
}

const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);
const dollars = (n: number): string => `${n < 0 ? '−' : '+'}${fmtMoney(Math.abs(n))}`;

/** A risky chance after the Welfare Manager, who halves it (#324, #325). */
export function effectiveChance(p: number, risk: boolean | undefined, welfare: boolean): number {
  return risk && welfare ? p * WILDCARDS.WELFARE_CHANCE : p;
}

const formatPct = (p: number): string => {
  const n = Math.round(p * 1000) / 10;
  return Number.isInteger(n) ? `${n.toFixed(0)}%` : `${n}%`;
};

const banPhrase = (weeks: number | readonly [number, number]): string =>
  (typeof weeks === 'number' ? `a ${weeks}-week ban` : `a ${weeks[0]}-${weeks[1]} week ban`);

interface EffectDescription {
  welfare?: boolean;
  cashBadge?: boolean;
  subject?: Player | undefined;
  state?: GameState;
}

/** Short summary of what effects do, for choice buttons and news lines. */
export function describeEffects(effects: readonly EventEffect[], opts?: EffectDescription): string {
  const parts = effectParts(effects, opts);
  return parts.length > 0 ? parts.join(' · ') : 'no effect';
}

/** A chance as one line: "25% risk: a 2-3 week ban, −$2,500, −60 supporters" (#346). */
function chanceLine(e: Extract<EventEffect, { kind: 'chance' }>, opts?: EffectDescription): string {
  const p = effectiveChance(e.p, e.risk, opts?.welfare === true);
  const hit = effectParts(e.hit, opts);
  return `${formatPct(p)} ${e.risk ? 'risk' : 'chance'}: ${hit.length > 0 ? hit.join(', ') : 'no effect'}`;
}

/**
 * A choice for its card (#346): what is certain, and each chance on a line of its
 * own, so a risk never reads like a cost that always comes. `sure` is '' when the
 * choice has only chances.
 */
export function describeChoice(
  effects: readonly EventEffect[],
  opts?: EffectDescription,
): { sure: string; risks: string[]; cash?: number; cashRate?: { amount: number; rate: 'week' | 'win' } } {
  const certain = effects.filter((e) => e.kind !== 'chance');
  const sure = effectParts(certain.filter((e) => !opts?.cashBadge || e.kind !== 'money'), opts);
  const risks = effects.flatMap((e) => (e.kind === 'chance' ? [chanceLine(e, opts)] : []));
  const cash = opts?.cashBadge ? certain.flatMap((e) => e.kind === 'money' ? [e.amount] : []) : [];
  // Keep the duration and trigger in the choice text for payments that arrive later.
  const rates = opts?.cashBadge ? certain.flatMap((e) => {
    if (e.kind !== 'modifier' || e.trigger === 'loss') return [];
    const rate = e.trigger === 'weekly' ? 'week' as const : 'win' as const;
    return e.effects.flatMap((effect) => effect.kind === 'money' ? [{ amount: effect.amount, rate }] : []);
  }) : [];
  return {
    sure: sure.length > 0 ? sure.join(' · ') : risks.length > 0 || cash.length > 0 ? '' : 'no effect',
    risks,
    ...(cash.length ? { cash: cash.reduce((total, amount) => total + amount, 0) } : {}),
    ...(rates.length === 1 ? { cashRate: rates[0]! } : {}),
  };
}

function effectParts(effects: readonly EventEffect[], opts?: EffectDescription): string[] {
  return effects.flatMap((e): string[] => {
    switch (e.kind) {
      case 'money': return [dollars(e.amount)];
      case 'reputation': return [supporterChangeText(e.amount)];
      case 'squadMorale': return [`${e.exceptSubject ? 'rest of squad' : 'squad'} morale ${signed(e.amount)}`];
      case 'playerMorale': return [`morale ${signed(e.amount)}`];
      case 'playerWage': return [`wage ${signed(Math.round(e.pct * 100))}%`];
      case 'trainingXp': return [`${signed(e.amount)} base XP for fit players${e.group === 'under21' ? ' aged 21 or under' : ''}`];
      case 'playerTrait': {
        const name = TRAITS[e.trait].name;
        const subject = opts?.subject;
        if (!subject) return [`${name} trait`];
        const before = traitLevel(subject.traits, e.trait);
        if (before === 3) return [`${name} III`];
        const next = (before + 1) as TraitLevel;
        const level = before ? `${name} ${ROMAN[before]} → ${ROMAN[next]}` : `Gain ${name} I`;
        if (e.trait !== 'workhorse') return [level];
        const gained = { traits: withTrait(subject.traits, e.trait, next) };
        const increase = Math.round(100 * (traitMult(gained) / traitMult(subject) - 1));
        return [`${level} · +${increase}% XP`];
      }
      case 'signSubject': return ['sign them for the fee'];
      case 'suspend': {
        if (opts?.state && opts.subject && typeof e.weeks === 'number') {
          const ruling = suspensionAfterGear(opts.state,{playerId:opts.subject.id,weeks:e.weeks});
          if (ruling.mouthguard) return [`${ruling.mouthguard} · ${ruling.weeks ? banPhrase(ruling.weeks) : 'no ban'}`];
        }
        return [banPhrase(e.weeks)];
      }
      case 'boardPatience': return [`board patience ${signed(e.amount)}`];
      case 'flag': return [];
      case 'sponsorFollowUp': return [];
      case 'closeGates': return ['gates closed'];
      case 'chance': return [chanceLine(e, opts)];
      case 'modifier': {
        const what = describeEffects(e.effects, opts);
        const payout = e.effects.length === 1 && e.effects[0]?.kind === 'money' ? e.effects[0].amount : 0;
        if (e.trigger === 'weekly') {
          const total = opts?.cashBadge && payout > 0 ? ` · ${fmtMoney(payout * e.weeks)} total` : '';
          return [`${what} a week for ${e.weeks} weeks${total}`];
        }
        if (e.weeks === 1) return [`${what} if you ${e.trigger === 'win' ? 'win' : 'lose'} next match`];
        const maximum = opts?.cashBadge && payout > 0 ? ` · up to ${fmtMoney(payout * e.weeks)}` : '';
        return [`${what} a ${e.trigger} over ${e.weeks} fixture weeks${maximum}`];
      }
    }
  });
}

// ── Drawing ──────────────────────────────────────────────────────────────────

/** The player's fit, signed squad members (juniors are not first-graders yet).
 *  A player booked for Skills Camp or Big Mick's, or already away, is not a card's subject. */
function fitSquad(state: GameState): Player[] {
  const reserved = reservedIds(state);
  return state.squad.filter(p => isSelectable(p, reserved) && !p.junior);
}

/**
 * How likely a squad trip incident is to land on this player (#325). A hothead
 * and a low-morale player weigh more. A star is not singled out, and can still
 * be the one.
 */
export function incidentWeight(p: Player): number {
  return 1 + traitLevel(p.traits, 'hothead') * 2 + (p.morale < 45 ? 2 : 0);
}

/** Who an incident can land on: fit seniors, or any senior if the whole squad is out.
 *  A player away at Skills Camp or booked for one is not in the pool. */
function incidentPool(state: GameState): Player[] {
  const reserved = reservedIds(state);
  const seniors = state.squad.filter(p => !p.junior && !reserved.has(p.id));
  const fit = seniors.filter((p) => isFieldable(p));
  return [...(fit.length > 0 ? fit : seniors)].sort((a, b) => a.id.localeCompare(b.id));
}

function pickWeightedPlayer(players: readonly Player[], rng: Rng, weight: (p: Player) => number): Player | null {
  const total = players.reduce((t, p) => t + weight(p), 0);
  if (total <= 0 || players.length === 0) return null;
  let roll = rng.next() * total;
  for (const p of players) {
    roll -= weight(p);
    if (roll < 0) return p;
  }
  return players[players.length - 1] ?? null;
}

/** Candidate players for a subject rule, best candidate first. Empty = card can't be drawn. */
export function subjectCandidates(state: GameState, rule: SubjectRule): Player[] {
  const fit = fitSquad(state);
  const byId = (a: Player, b: Player): number => a.id.localeCompare(b.id);
  switch (rule) {
    case 'star': return [...fit].sort((a, b) => overallRating(b) - overallRating(a) || byId(a, b)).slice(0, 1);
    case 'youngster':
    case 'workhorseTrainee': return fit.filter(p => p.age <= 21 && (rule === 'youngster' || traitLevel(p.traits, 'workhorse') < 3))
      .sort((a, b) => a.age - b.age || byId(a, b)).slice(0, 1);
    case 'veteran': return fit.filter((p) => p.age >= 30).sort((a, b) => b.age - a.age || byId(a, b)).slice(0, 1);
    case 'unhappy': return fit.filter((p) => p.morale < 45).sort((a, b) => a.morale - b.morale || byId(a, b)).slice(0, 1);
    case 'any': return fit;
    case 'rivalStar': return rivalStars(state).map((r) => r.player);
  }
}

/**
 * Each rival's best fit player who would walk into the player's starting side
 * (beats its ON_FIELD-th best), and whom the club could afford and fit (#74).
 * The fee is the Recruit screen's signingFee (by rating and age, less the Scout
 * Office discount; N12), so the card is never a cheaper way to the same star:
 * four weeks' wages made an 85 about $13k.
 */
export function rivalStars(state: GameState): { club: RivalClub; player: Player; fee: number }[] {
  return state.league.clubs.flatMap(club => {
    const star = rivalStar(state,club);
    return star ? [{club,player:star.player,fee:star.fee}] : [];
  });
}

/** A held offer can recheck just its seller. Keep the projected rosters for
 * the mission schedule in case taking him leaves the rival a player short. */
export function rivalStar(state: GameState, club: RivalClub | undefined) {
  if (state.squad.length >= SQUAD_CAP || !club?.squad || club.id === PLAYER_ID) return;
  const own = state.squad.map(overallRating).sort((a, b) => b - a);
  const cut = own[Math.min(ON_FIELD, own.length) - 1] ?? 0;
  const player = club.squad.filter((p) => p.injuredWeeks <= 0)
    .sort((a, b) => overallRating(b) - overallRating(a) || a.id.localeCompare(b.id))[0];
  if (!player || overallRating(player) <= cut) return;
  const fee = signingFee(state,player);
  const sale = transferBetweenClubs(state,club.id,state.clubId,player.id,fee);
  return sale.ok ? {club,player,fee,after:sale.state} : undefined;
}

/** League career runs the deck. A structural prototype still only expires old cards. */
function leagueCareerEvents(state: Pick<GameState, 'competitions'>): boolean {
  return !!state.competitions?.leagueCareer && hasStructuralCalendar(state);
}

/**
 * A closed League season waiting for next season's league. Its review (board,
 * reputation and books) is frozen, so the deck waits too (#837): a card offered
 * or still open at the close is answered, or takes its default, once the new
 * season has started, and its effects land in that season.
 */
export function deckWaitsForLeagueChoice(state: Pick<GameState, 'competitions'>): boolean {
  return state.competitions?.leagueCareer?.phase === 'next-season-choice';
}

/**
 * Classic week windows, read on a League career year. A 25-week year maps onto
 * the 27-week Classic scale, so weeks 1–4 stay the pre-season block and the
 * finals sit past a [1, 24] window. Equal lengths stay as written.
 */
function deckWeek(state: GameState): number {
  const slots = leagueCareerEvents(state) ? state.competitions!.calendar!.slots.length : 0;
  if (!slots || slots === WEEKS_PER_SEASON) return state.week;
  return 1 + Math.floor((state.week - 1) * WEEKS_PER_SEASON / slots);
}

/** Players committed to Skills Camp or an individual event, booked or already away. */
function reservedIds(state: GameState): ReadonlySet<string> {
  return new Set(clubReservations(state).map((r) => r.playerId));
}

/** The club's fixture in the current slot, including one already played this week. */
function clubFixtureThisWeek(state: GameState): ReturnType<typeof getCurrentFixture> {
  if (!leagueCareerEvents(state)) return getCurrentFixture(state, state.clubId);
  const club = state.clubId;
  let open: ReturnType<typeof getCurrentFixture> = undefined;
  for (const instance of state.competitions!.instances) {
    if (instance.season !== state.season || !['scheduled', 'active', 'completed'].includes(instance.status)) continue;
    for (const fixture of instance.fixtures) {
      if (fixture.slot !== state.week || fixture.status === 'cancelled' || fixture.status === 'pending') continue;
      if (fixture.homeId !== club && fixture.awayId !== club) continue;
      const bridge = fixtureBridge({ instance, fixture });
      if (bridge.result) return bridge;
      open = bridge;
    }
  }
  return open;
}

interface EventMatch { homeId: string; awayId: string; slot: number; id?: string }

function scheduledClubMatches(state: GameState): EventMatch[] {
  const club = state.clubId;
  if (!leagueCareerEvents(state)) {
    return state.league.fixtures.filter(f => f.round >= state.week && !f.result && !f.unplayed && (f.homeId === club || f.awayId === club))
      .map(f => ({ homeId: f.homeId, awayId: f.awayId, slot: f.round }));
  }
  return scheduledClubFixtures(state, state.week).map(({ homeId, awayId, slot, id }) => ({ homeId, awayId, slot, id }));
}

/** The club's next real fixture after the drawing tick. */
function nextMatchFixture(state: GameState): EventMatch | undefined {
  const structural = leagueCareerEvents(state);
  if (structural && state.competitions!.calendar!.slots[state.week - 1]?.kind === 'rest') return;
  return scheduledClubMatches(state).filter(f => structural ? f.slot > state.week : f.slot === state.week + 1)
    .sort((a, b) => a.slot - b.slot)[0];
}

/** The exact storm fixture while it can still be played behind closed gates. */
export function stormMatch(state: GameState, event: PendingEvent): EventMatch | undefined {
  if (event.cardId !== 'matchDayStorm' || event.season !== state.season) return;
  const slot = Number(event.vars?.matchSlot ?? event.week + 1);
  const id = event.vars?.fixtureId;
  return scheduledClubMatches(state).find(match => match.slot === slot && (id === undefined || match.id === id));
}

function eventSponsor(state: GameState, id?: string) {
  if (!clubLoopOn(state)) return;
  return state.clubLoop.sponsors.signed.find(sponsor => (id === undefined || sponsor === id) && sponsorPerkOn(state, sponsor));
}

/** Pending stories can expire early when the incident's sponsor or fixture goes away. */
export function eventAvailable(state: GameState, event: PendingEvent): boolean {
  const card = cardById(event.cardId);
  if (!card) return false;
  if (event.cardId === 'matchDayStorm') return !!stormMatch(state, event);
  if (card.when?.offer === 'followUp') {
    const { sponsorId, incident } = event.vars ?? {};
    return event.season === state.season && elapsedInterval(state) <= event.expiresAt
      && !!incident && !!sponsorId && !!eventSponsor(state, sponsorId);
  }
  return true;
}

export function eventTextVars(state: GameState, event: PendingEvent): Record<string, string> | undefined {
  const vars = event.vars;
  const match = stormMatch(state, event);
  if (match) {
    const rivalId = match.homeId === state.clubId ? match.awayId : match.homeId;
    const opponent = state.league.clubs.find(club => club.id === rivalId)?.name ?? 'the opposition';
    return { ...vars, fixture: `Week ${match.slot} v ${opponent}` };
  }
  const sponsor = vars?.sponsorId && eventSponsor(state, vars.sponsorId);
  return sponsor ? { ...vars, sponsor: SPONSORS[sponsor].name } : vars;
}

/** Is `card` allowed this week? `now` is the absolute week of the tick drawing it.
 *  Pass `{ rollover: true }` from the season hook; the weekly draw leaves it off,
 *  so a trip card is never drawn mid-season. */
export function isEligible(card: EventCardDef, state: GameState, now: number, opts?: { rollover?: boolean }): boolean {
  return cardWindow(card, state, now, opts) && (!card.subject || subjectCandidates(state, card.subject).length > 0);
}

function cardWindow(card: EventCardDef, state: GameState, now: number, opts?: { rollover?: boolean }): boolean {
  const deck = state.eventDeck;
  // Booked as an outreach day in the club loop instead (#988): never drawn there.
  if (card.bookedAsOutreach && clubLoopOn(state)) return false;
  // Signed as a named sponsor in the club loop instead (#1024): never drawn there.
  if (card.signedAsSponsor && clubLoopOn(state)) return false;
  if (card.when?.offer === 'followUp') return false;
  if ((card.when?.offer === 'rollover') !== (opts?.rollover === true)) return false;
  if ((deck.cooldowns[card.id] ?? 0) > now) return false;
  if (deck.pending.some((p) => p.cardId === card.id)) return false;
  const w = card.when;
  const week = deckWeek(state);
  if (w?.weeks && (week < w.weeks[0] || week > w.weeks[1])) return false;
  if (w?.reputation && (state.reputation < w.reputation[0] || state.reputation > w.reputation[1])) return false;
  if (w?.minMoney !== undefined && state.money < w.minMoney) return false;
  if (w?.minFacilities !== undefined && state.facilities.length < w.minFacilities) return false;
  if (w?.nextMatch) {
    const next = nextMatchFixture(state);
    if (!next) return false;
    if (w.nextMatch === 'home' && next.homeId !== state.clubId) return false;
    if (w.nextMatch === 'away' && next.awayId !== state.clubId) return false;
  }
  return true;
}

/** A card's weight this week: a Welfare Manager (N14.5) halves the players' grievance cards. */
export function cardWeight(card: EventCardDef, state: Pick<GameState, 'staff'>): number {
  return WELFARE_CARDS.has(card.id) && hasStaff(state, 'welfare') ? card.weight / 2 : card.weight;
}

/** Weighted pick; null when nothing is eligible. */
function pickWeighted(cards: readonly EventCardDef[], rng: Rng, weight: (c: EventCardDef) => number): EventCardDef | null {
  const total = cards.reduce((t, c) => t + weight(c), 0);
  if (total <= 0) return null;
  let roll = rng.next() * total;
  for (const c of cards) {
    roll -= weight(c);
    if (roll < 0) return c;
  }
  return cards[cards.length - 1] ?? null;
}

/**
 * Maybe draw this week's card. Nothing is drawn while MAX_PENDING cards wait,
 * within MIN_GAP_WEEKS of the last card, or when the weekly roll misses.
 */
/** Pending cards that count towards the weekly cap. A season-end trip does not. */
function weeklyPending(pending: readonly PendingEvent[]): PendingEvent[] {
  return pending.filter((p) => cardById(p.cardId)?.when?.offer !== 'rollover');
}

/**
 * The cards to draw from (#1646): those not drawn in the last EVENTS.FRESH_SEASONS
 * seasons, so the same story and copy don't come back a season later about someone
 * else. When every eligible card is that recent, all of them: the deck never goes
 * quiet for it. One weighted roll either way, so the stream is spent as before.
 */
export function freshCards<C extends { id: string }>(cards: readonly C[], deck: Pick<EventDeckState, 'drawnSeason'>, season: number): readonly C[] {
  const seen = deck.drawnSeason;
  if (!seen) return cards;
  const fresh = cards.filter(c => seen[c.id] === undefined || season - seen[c.id]! >= EVENTS.FRESH_SEASONS);
  return fresh.length ? fresh : cards;
}

export function drawEvent(state: GameState, now: number, rng: Rng): PendingEvent | null {
  return drawDecision(state, now, rng)?.drawn ?? null;
}

function drawDecision(state: GameState, now: number, rng: Rng, sheets = state.miniMissions?.sheets):
  { drawn: PendingEvent; miniMissionDraw?: MiniMissionDraw } | null {
  const deck = state.eventDeck;
  if (weeklyPending(deck.pending).length >= EVENTS.MAX_PENDING) return null;
  if (deck.lastDrawn > 0 && now - deck.lastDrawn < EVENTS.MIN_GAP_WEEKS) return null;
  if (rng.next() >= EVENTS.WEEKLY_CHANCE) return null;
  // A story card is dealt only when it carries a mini mission; the draw itself is the basketball deck.
  const stories = STORY_CARDS.filter(c => cardWindow(c, state, now));
  const options = miniMissionCandidates({ ...state, miniMissions: { ...state.miniMissions, sheets } }, now, stories);
  const cards = WEEKLY_CARDS.filter(c => cardWindow(c, state, now));
  const ordinary = pickWeighted(freshCards(cards.filter(c => !c.subject || subjectCandidates(state, c.subject).length), deck, state.season), rng, c => cardWeight(c, state));
  if (!ordinary) return null;
  // Spend exactly the original subject roll on the deck stream, even if the separate preference wins.
  const rival = ordinary.subject === 'rivalStar' ? rng.pick(rivalStars(state)) : undefined;
  const subject = ordinary.subject && !rival ? rng.pick(subjectCandidates(state, ordinary.subject)) : undefined;
  const draw = chooseMiniMission(state, now, options);
  const terms = draw?.invitation?.terms;
  const card = terms ? cardById(terms.kind)! : ordinary;
  const ev: PendingEvent = {
    id: `${card.id}-s${state.season}w${state.week}`,
    cardId: card.id,
    season: state.season,
    week: state.week,
    expiresAt: now + EVENTS.ANSWER_WEEKS,
  };
  if (card.subject === 'rivalStar') {
    const pick = terms?.kind === 'rivalUnsettled' ? rivalStar(state,state.league.clubs.find(c => c.id === terms.rivalId))! : rival!;
    ev.subjectId = pick.player.id;
    ev.subjectName = pick.player.name;
    ev.rivalId = pick.club.id;
    ev.fee = pick.fee;
    ev.vars = {
      rival: pick.club.name, ovr: String(Math.round(overallRating(pick.player))), position: pick.player.position,
      fee: fmtMoney(pick.fee),
    };
  } else if (card.subject) {
    const who = terms ? terms.people[0]! : subject!;
    ev.subjectId = who.id;
    ev.subjectName = who.name;
  }
  const upcoming = card.when?.nextMatch ? nextMatchFixture(state) : undefined;
  if (upcoming) ev.vars = { ...ev.vars, matchSlot: String(upcoming.slot), ...(upcoming.id ? { fixtureId: upcoming.id } : {}) };
  return { drawn: ev, ...(draw ? { miniMissionDraw: draw } : {}) };
}

// ── Effects ──────────────────────────────────────────────────────────────────

/** Transfer cash is already booked with ownership. Other money is deferred for the caller to book. */
export interface Applied {
  state: GameState;
  money: { amount: number; reason: string; booked?: boolean }[];
  news: { text: string; kind: 'info' | 'success' | 'danger'; from?: 'coach'; miniMissionKey?: string; id?: string; about?: NoticeSubject }[];
  /** Why the choice couldn't go ahead (replaces its outcome line), e.g. a signing that fell through. */
  failed?: string;
  /** A ban this call actually wrote, so a chance can name the weeks. */
  banned?: { name: string; weeks: number; playerId: string };
  /** A direct ban changed by gear, so the choice summary uses the actual ruling. */
  mouthguardUsed?: true;
  /** Each chance's roll in order, true for a hit, so the outcome says only what happened (#346). */
  rolls?: boolean[];
}

interface EffectCtx {
  cardId: string;
  eventId?: string;
  match?: { season: number; round: number; id?: string };
  reason: string; // ledger reason for money
  subjectId?: string | undefined;
  subjectName?: string | undefined;
  rivalId?: string | undefined;
  fee?: number | undefined;
  now: number;
  clubName?: string | undefined;
  vars?: Record<string, string> | undefined;
}

const clampRep = (n: number): number => Math.max(1, Math.min(100, n));
const clampPatience = (n: number): number => Math.max(0, Math.min(BOARD.MAX_PATIENCE, n));

const textCtx = (ctx: EffectCtx, subjectName?: string): { subjectName?: string | undefined; clubName: string; vars?: Record<string, string> | undefined } => ({
  subjectName: subjectName ?? ctx.subjectName,
  clubName: ctx.clubName ?? '',
  ...(ctx.vars ? { vars: ctx.vars } : {}),
});

function trainingAttendees(state: GameState, group: 'squad' | 'under21'): Player[] {
  return fitSquad(state).filter(player => group === 'squad' || player.age <= 21);
}

// Choice quotes and settlement train exactly the same eligible players.
function trainingSession(s: GameState, effect: Extract<EventEffect,{kind:'trainingXp'}>) {
  const attendees = new Set(trainingAttendees(s,effect.group).map(p => p.id));
  const options = { clubFocus:s.training.focus, mode:levelPointSpendMode(spendsPointsMyself(s)) };
  return (p: Player) => attendees.has(p.id) ? applyAssignmentAward(p,effect.amount,options).player : p;
}

export function trainingFromChoice(s: GameState, player: Player, effects: readonly EventEffect[]) {
  return effects.reduce((p,e) => e.kind === 'trainingXp' ? trainingSession(s,e)(p) : p,player);
}

// The normal events hook runs after recovery, match XP and served suspensions.
// Project only certain training awards due now. Never resolve a card or roll.
export function trainingFromDefaults(s: GameState, player: Player) {
  const now = elapsedInterval(s);
  const due = s.eventDeck.pending.flatMap(event => {
    if (event.expiresAt > now || !eventAvailable(s,event)) return [];
    const card = cardById(event.cardId);
    const effects = card?.choices[card.defaultChoice]?.effects;
    return effects?.some(e => e.kind === 'trainingXp') ? [{event,effects}] : [];
  });
  if (!due.length) return player;
  const projected = tickSuspensions({...s,squad:s.squad.map(p => p.id === player.id ? player : p)});
  return due.reduce((p,{event,effects}) => eventChoiceProblem(projected,event,effects)
    ? p : trainingFromChoice(projected,p,effects),player);
}

/** Conditions can change between the draw and an answer. Check before any effects or rolls. */
export function eventChoiceProblem(state: GameState, event: PendingEvent, effects: readonly EventEffect[]): string | undefined {
  if (effects.some(effect => effect.kind === 'signSubject')) {
    if (event.fee === undefined) return 'The offer has no quoted transfer fee.';
    const candidate = signRivalPlayer(state, event.rivalId, event.subjectId, event.fee);
    if (typeof candidate === 'string') return candidate;
  }
  const cost = effects.reduce((total, effect) => effect.kind === 'money' ? total + Math.max(0, -effect.amount) : total, 0);
  if (cost > 0 && state.money < cost) return `The club needs ${fmtMoney(cost)} available.`;
  const player = state.squad.find(p => p.id === event.subjectId);
  const upgrades = effects.filter(effect => effect.kind === 'playerTrait');
  if (upgrades.length) {
    if (!player || !isSelectable(player, reservedIds(state))) return 'The player is unavailable for the session.';
    for (const upgrade of upgrades) {
      const conflict = lessonConflict(state,player.id,upgrade.trait) ?? curfewTraitConflict(state,player.id,upgrade.trait);
      if (conflict) return conflict;
    }
    const capped = upgrades.find(effect => traitLevel(player.traits, effect.trait) === 3);
    if (capped) return `${player.name} already has ${TRAITS[capped.trait].name} III.`;
  }
  if (cost > 0 && cardById(event.cardId)?.subject && (!player || awayPlayerIds(state).has(player.id))) {
    return 'The player is unavailable.';
  }
  const emptySession = effects.some(effect => effect.kind === 'trainingXp' && trainingAttendees(state, effect.group).length === 0);
  if (emptySession && cost > 0) return 'Nobody is available for the session.';
  const standDown = effects.some(effect => effect.kind === 'suspend' || (effect.kind === 'chance'
    && effect.pick !== 'incident' && effect.hit.some(hit => hit.kind === 'suspend')));
  if (standDown && (!player || reservedIds(state).has(player.id))) return 'The player is unavailable.';
  return undefined;
}

/**
 * Apply effects to state (pure). Effects on a subject who has left the squad do
 * nothing. A chance rolls `rng` (the deck's stream): the incident roll, then
 * the weighted player, then a ban's length, then which story line. Passing no
 * rng is only safe for effects that do not roll.
 */
export function applyEffects(state: GameState, effects: readonly EventEffect[], ctx: EffectCtx, rng: Rng = makeRng(0)): Applied {
  let s = state;
  const money: Applied['money'] = [];
  const news: Applied['news'] = [];
  let failed: string | undefined;
  let banned: Applied['banned'];
  let mouthguardUsed = false;
  const rolls: boolean[] = [];
  const updateSubject = (fn: (p: Player) => Player): void => {
    if (!ctx.subjectId || awayPlayerIds(s).has(ctx.subjectId)) return;
    s = { ...s, squad: s.squad.map((p) => (p.id === ctx.subjectId ? fn(p) : p)) };
  };
  effects.forEach((e, i) => {
    switch (e.kind) {
      case 'money': money.push({ amount: e.amount, reason: ctx.reason }); break;
      case 'reputation': s = { ...s, reputation: clampRep(s.reputation + e.amount) }; break;
      case 'squadMorale':
        s = { ...s, squad: s.squad.map(p => e.exceptSubject && p.id === ctx.subjectId
          ? p : { ...p, morale: clampMorale(p.morale + e.amount) }) };
        break;
      case 'playerMorale': updateSubject((p) => ({ ...p, morale: clampMorale(p.morale + e.amount) })); break;
      case 'playerWage': updateSubject((p) => ({ ...p, wage: Math.round(p.wage * (1 + e.pct)) })); break;
      case 'trainingXp': s = { ...s, squad:s.squad.map(trainingSession(s,e)) }; break;
      case 'playerTrait': {
        // Only this trait's own conflict skips it; an earlier failure in the choice does not.
        const conflict = lessonConflict(s,ctx.subjectId,e.trait) ?? curfewTraitConflict(s,ctx.subjectId,e.trait);
        if (conflict) { failed ??= conflict; break; }
        updateSubject((p) => ({
          ...p, traits: withTrait(p.traits, e.trait, Math.min(3, traitLevel(p.traits, e.trait) + 1) as TraitLevel),
        }));
        break;
      }
      case 'signSubject': {
        if (ctx.fee === undefined) { failed = 'the offer has no quoted transfer fee'; break; }
        const r = signRivalPlayer(s, ctx.rivalId, ctx.subjectId, ctx.fee);
        if (typeof r === 'string') failed = r;
        else {
          s = r;
          if (ctx.fee) money.push({ amount: -ctx.fee, reason: `sign:${ctx.subjectId}`, booked: true });
        }
        break;
      }
      case 'suspend': {
        // A ban is never added on top of Skills Camp or another assignment.
        if (ctx.subjectId && reservedIds(s).has(ctx.subjectId)) break;
        const rolled = typeof e.weeks === 'number' ? e.weeks : rng.int(e.weeks[0], e.weeks[1]);
        const granted = reviewSuspension(s, { weeks: rolled, playerId: ctx.subjectId, source: e.source, cause: ctx.reason }, rng);
        const put = withSuspension(s, ctx.subjectId, granted.weeks);
        s = put.state;
        if (granted.mouthguard && put.name) {
          mouthguardUsed = true;
          const result = granted.weeks === 0 ? 'The charge didn’t stick.' : 'One week off the new ban.';
          news.push({ text: `${granted.mouthguard} did ${put.name} a favour. ${result}`, kind: 'info', from: 'coach' });
        }
        if (put.applied && put.name && ctx.subjectId) banned = { name: put.name, weeks: put.standing, playerId: ctx.subjectId };
        break;
      }
      case 'boardPatience': s = { ...s, boardPatience: clampPatience(s.boardPatience + e.amount) }; break;
      case 'closeGates': {
        const match = ctx.match ?? { season: s.season, round: s.week + 1 };
        const flag = closedGatesFlag(match.season, match.round, match.id);
        if (!s.eventDeck.flags.includes(flag)) s = { ...s, eventDeck: { ...s.eventDeck, flags: [...s.eventDeck.flags, flag] } };
        break;
      }
      case 'flag': {
        const flags = s.eventDeck.flags ?? [];
        if (!flags.includes(e.id)) s = { ...s, eventDeck: { ...s.eventDeck, flags: [...flags, e.id] } };
        break;
      }
      case 'sponsorFollowUp': {
        const sponsorId = eventSponsor(s);
        if (!ctx.eventId || !sponsorId) break;
        const id = `${ctx.eventId}-${e.cardId}`;
        if (s.eventDeck.pending.some(event => event.id === id)) break;
        const event: PendingEvent = { id, cardId: e.cardId, season: s.season, week: s.week, expiresAt: ctx.now + 1,
          vars: { sponsorId, incident: fillText(e.incident, textCtx(ctx)) } };
        s = { ...s, eventDeck: { ...s.eventDeck, pending: [...s.eventDeck.pending, event] } };
        news.push({ text: `${SPONSORS[sponsorId].name} wants a word. Open Decisions to answer.`, kind: 'info' });
        break;
      }
      case 'chance': {
        const p = effectiveChance(e.p, e.risk, hasStaff(s, 'welfare'));
        if (rng.next() >= p) {
          rolls.push(false);
          if (e.missNews) news.push({ text: fillText(e.missNews, textCtx(ctx)), kind: 'info' });
          break;
        }
        rolls.push(true);
        let subjectId = ctx.subjectId;
        let subjectName = ctx.subjectName;
        if (e.pick === 'incident') {
          const who = pickWeightedPlayer(incidentPool(s), rng, incidentWeight);
          if (who) { subjectId = who.id; subjectName = who.name; }
        }
        const inner = applyEffects(s, e.hit, { ...ctx, subjectId, subjectName }, rng);
        s = inner.state;
        money.push(...inner.money);
        news.push(...inner.news);
        if (inner.banned) banned = inner.banned;
        const story = e.hitNews.length > 0 ? fillText(rng.pick([...e.hitNews]), textCtx(ctx, subjectName)) : '';
        // The hit's other costs, now that they have happened (the card only said they might).
        const costs = effectParts(e.hit.filter((h) => h.kind !== 'suspend'), { welfare: false });
        const also = costs.length > 0 ? ` Also: ${costs.join(', ')}.` : '';
        if (inner.banned) {
          const { weeks } = inner.banned;
          news.push({ text: `${story}${story ? ' ' : ''}Out ${weeks} ${weeks === 1 ? 'week' : 'weeks'}.${also}`.trim(), kind: 'danger', about: { ban: inner.banned.playerId } });
        } else if (e.hit.some((h) => h.kind === 'suspend')) {
          news.push({ text: `${subjectName ?? 'A player'} was in the news, but the charge didn't stick.${also}`, kind: 'info' });
        } else if (story || also) {
          news.push({ text: `${story}${also}`.trim(), kind: 'info' });
        }
        break;
      }
      case 'modifier': {
        const mod: ActiveModifier = {
          id: `${ctx.cardId}-${ctx.now}-${i}`, cardId: ctx.cardId, label: e.label,
          trigger: e.trigger, weeksLeft: e.weeks, effects: e.effects,
          ...(ctx.subjectId ? { subjectId: ctx.subjectId } : {}),
          ...(ctx.subjectName ? { subjectName: ctx.subjectName } : {}),
        };
        s = { ...s, eventDeck: { ...s.eventDeck, modifiers: [...s.eventDeck.modifiers, mod] } };
        break;
      }
    }
  });
  return { state: s, money, news, ...(failed ? { failed } : {}), ...(banned ? { banned } : {}), ...(mouthguardUsed ? { mouthguardUsed: true } : {}), ...(rolls.length ? { rolls } : {}) };
}

/**
 * Move a rival's player into the squad with his existing contract (pure). Returns the new
 * state, or why it fell through: the player has gone, the squad is full, or the
 * club can't pay the fee.
 */
export function signRivalPlayer(state: GameState, rivalId: string | undefined, playerId: string | undefined, fee: number): GameState | string {
  if (!rivalId || !playerId) return 'the player is no longer available';
  const result = transferBetweenClubs(state, rivalId, state.clubId, playerId, fee);
  if (result.ok) return result.state;
  if (result.reason === 'not-found') return 'the player is no longer available';
  if (result.reason === 'insufficient-funds') return "the club couldn't afford the fee";
  return result.message;
}

/** A consumed decision takes its invitation with it, whatever the reply. */
export function consumeDecision(s: GameState, eventId: string): GameState {
  const m = s.miniMissions;
  return { ...s, eventDeck: { ...s.eventDeck, pending: s.eventDeck.pending.filter(p => p.id !== eventId) },
    miniMissions: m.invitation?.terms.eventId === eventId ? { ...m, invitation: null } : m };
}

/**
 * Resolve a pending card with choice `index` (pure). The card leaves `pending`
 * before its effects apply, so a card can never pay out twice. `auto` marks the
 * default taken for an unanswered card. Returns null for an unknown id/choice.
 */
export function resolveEvent(state: GameState, eventId: string, index: number, now: number, auto = false): Applied | null {
  const ev = state.eventDeck.pending.find((p) => p.id === eventId);
  if (!ev) return null;
  const card = cardById(ev.cardId);
  const without = consumeDecision(state, eventId);
  // A card dropped from the deck since the save was made just disappears.
  if (!card) return { state: without, money: [], news: [] };
  if (!eventAvailable(state, ev)) {
    const failed = ev.cardId === 'matchDayStorm' ? 'The match is past the point for a refund.' : 'The sponsor story has passed.';
    return { state: without, money: [], news: auto ? [] : [{ text: failed, kind: 'info' }], failed };
  }
  const choice = card.choices[index];
  if (!choice) return null;
  const failed = eventChoiceProblem(state, ev, choice.effects);
  if (failed) return { state: auto ? without : state, money: [], news: [{ text: failed, kind: 'info' }], failed };
  const rng = makeRng(without.eventDeck.rng);
  const match = stormMatch(state, ev);
  const vars = eventTextVars(state, ev);
  const applied = applyEffects(without, choice.effects, {
    cardId: card.id, eventId: ev.id, ...(match ? { match: { season: ev.season, round: match.slot, ...(match.id ? { id: match.id } : {}) } } : {}),
    reason: `event: ${card.title}`, subjectId: ev.subjectId, subjectName: ev.subjectName,
    rivalId: ev.rivalId, fee: ev.fee, now, clubName: state.clubName, vars,
  }, rng);
  applied.state = { ...applied.state, eventDeck: { ...applied.state.eventDeck, rng: rng.state() } };
  const ctx = { subjectName: ev.subjectName, clubName: state.clubName, vars };
  if (applied.failed) {
    applied.news.push({ text: `${card.title}: no deal, ${applied.failed}.`, kind: 'info' });
    return applied;
  }
  const text = applied.mouthguardUsed ? `${card.title}.` : fillText(choice.outcome, ctx);
  const describedEffects = applied.mouthguardUsed ? choice.effects.filter(e => e.kind !== 'suspend') : choice.effects;
  const fee = ev.fee && choice.effects.some((e) => e.kind === 'signSubject') ? ` (−${fmtMoney(ev.fee)})` : '';
  applied.news.unshift({
    text: `${auto ? 'No answer, so: ' : ''}${text}${fee || outcomeTail(describedEffects, applied.rolls)}`,
    kind: 'info',
    // One toast per answer, and a ban's ("will sit out a week") goes unseen once it is served (#1645).
    id: `event:${ev.id}`,
    // The man actually banned: a chance hit can pick someone other than the card's subject.
    ...(applied.banned ? { about: { ban: applied.banned.playerId } } : {}),
  });
  return applied;
}

/**
 * What a choice did, after its rolls (#346): the sure effects only. A risk that
 * did not come off says so ("No incident: squad morale +6."); one that did posts
 * its own line with its costs, so they are never listed here as if certain.
 */
export function outcomeTail(effects: readonly EventEffect[], rolls: readonly boolean[] = []): string {
  if (effects.length === 0) return '';
  const { sure } = describeChoice(effects);
  const chances = effects.some((e) => e.kind === 'chance');
  if (chances && rolls.length > 0 && rolls.every((hit) => !hit)) return ` No incident${sure ? `: ${sure}` : ''}.`;
  return sure ? ` (${sure})` : '';
}

/** "win" / "loss" / "draw" for the player's fixture this week, or null (bye / unplayed). */
export function weekResult(state: GameState): 'win' | 'loss' | 'draw' | null {
  const fx = clubFixtureThisWeek(state);
  if (!fx?.result) return null;
  const us = fx.homeId === PLAYER_ID ? fx.result.homeScore : fx.result.awayScore;
  const them = fx.homeId === PLAYER_ID ? fx.result.awayScore : fx.result.homeScore;
  return us > them ? 'win' : us < them ? 'loss' : 'draw';
}

/** Fire this week's modifiers and count them down (pure). */
export function tickModifiers(state: GameState, now: number): Applied {
  const result = weekResult(state);
  // A "win next week" waits for the next real fixture, not a rest or bye week.
  const fixtureWeek = !leagueCareerEvents(state) || !!clubFixtureThisWeek(state);
  let s: GameState = state;
  const money: Applied['money'] = [];
  const news: Applied['news'] = [];
  const kept: ActiveModifier[] = [];
  for (const m of state.eventDeck.modifiers) {
    if (m.trigger === 'weekly' || m.trigger === result) {
      const a = applyEffects(s, m.effects, {
        cardId: m.cardId, reason: m.label, subjectId: m.subjectId, subjectName: m.subjectName, now,
      });
      s = a.state;
      money.push(...a.money);
      // Steady weekly money shows in the ledger; only news-worthy firings are announced.
      if (m.trigger !== 'weekly' || m.effects.some((e) => e.kind !== 'money')) {
        news.push({ text: `${m.label}: ${describeEffects(m.effects)}.`, kind: m.trigger === 'loss' ? 'info' : 'success' });
      }
    }
    const hold = !fixtureWeek && m.trigger !== 'weekly';
    if (hold || m.weeksLeft > 1) kept.push({ ...m, weeksLeft: hold ? m.weeksLeft : m.weeksLeft - 1 });
  }
  s = { ...s, eventDeck: { ...s.eventDeck, modifiers: kept } };
  return { state: s, money, news };
}

/** Everything the weekly tick did, for the hook to commit. */
export interface EventsTick extends Applied {
  drawn: PendingEvent | null;
  miniMissionDraw?: MiniMissionDraw;
}

/**
 * The weekly events tick (pure): fire modifiers, take the default on cards whose
 * time ran out, then maybe draw a new card.
 */
/** Count a ban down by one week. The medics do not hurry it (#324). */
function tickSuspensions(state: GameState): GameState {
  if (!state.squad.some((p) => (p.suspendedWeeks ?? 0) > 0)) return state;
  // In a League career a ban is served on real fixtures, so a rest week does not count.
  if (leagueCareerEvents(state) && !clubFixtureThisWeek(state)) return state;
  const t = state.miniMissions?.active?.terms;
  if (t?.kind === 'missedCurfew' && state.squad.find(p => p.id === t.people[0].id)?.suspendedWeeks === 1)
    state = endCurfewBan(state,t.people[0].id,elapsedInterval(state));
  return {
    ...state,
    squad: state.squad.map((p) => {
      const weeks = p.suspendedWeeks ?? 0;
      return weeks > 0 ? { ...p, suspendedWeeks: weeks - 1 } : p;
    }),
  };
}

export function eventsTick(state: GameState, sheets = state.miniMissions?.sheets): EventsTick {
  if (hasStructuralCalendar(state) && !state.competitions?.leagueCareer) {
    // Time still expires old cards/modifiers; prototype events never apply effects.
    const now = elapsedInterval(state);
    const next = tickSuspensions(state);
    return { state: { ...next, eventDeck: { ...next.eventDeck,
      pending: next.eventDeck.pending.filter(event => event.expiresAt > now),
      modifiers: next.eventDeck.modifiers.filter(modifier => modifier.weeksLeft > 1).map(modifier => ({ ...modifier, weeksLeft: modifier.weeksLeft - 1 })),
    } }, money: [], news: [], drawn: null };
  }
  const now = elapsedInterval(state);
  const mods = tickModifiers(tickSuspensions(state), now);
  let s = mods.state;
  const money = [...mods.money];
  const news = [...mods.news];

  for (const ev of [...s.eventDeck.pending]) {
    if (ev.expiresAt > now && eventAvailable(s, ev)) continue;
    const card = cardById(ev.cardId);
    const r = resolveEvent(s, ev.id, card?.defaultChoice ?? 0, now, true);
    if (!r) continue;
    s = r.state;
    money.push(...r.money);
    news.push(...r.news);
  }

  const rng = makeRng(s.eventDeck.rng);
  const decision = drawDecision(s, now, rng, sheets);
  const drawn = decision?.drawn ?? null;
  let deck = { ...s.eventDeck, rng: rng.state() };
  if (drawn) {
    const card = cardById(drawn.cardId)!;
    deck = {
      ...deck,
      pending: [...deck.pending, drawn],
      lastDrawn: now,
      cooldowns: { ...deck.cooldowns, [card.id]: now + card.cooldown },
      drawnSeason: { ...deck.drawnSeason, [card.id]: s.season },
    };
    news.push({ text: `Decision needed: ${card.title}. Open the ✉ inbox to choose.`, kind: 'info', id: `decision:${drawn.id}`, about: { decision: drawn.id } });
  }
  return { state: { ...s, eventDeck: deck }, money, news, drawn,
    ...(decision?.miniMissionDraw ? { miniMissionDraw: decision.miniMissionDraw } : {}) };
}

// ── Store glue ───────────────────────────────────────────────────────────────

/** Share the ordinary ledger and the already-booked transfer with binding replies. */
export function bookDecision(a: Applied) {
  const movements = a.money.map(m => ({ ...m, stamp: stampMovement(a.state, m.reason) }));
  const state = movements.reduce((s, m) => m.booked ? s : bookPlayerMovement(s, m.amount, m.stamp.line, m.stamp), a.state);
  return { state, movements, news: a.news };
}

export function publishDecision({ state, movements, news }: ReturnType<typeof bookDecision>): void {
  for (const { amount, reason, stamp } of movements) bus.emit('money:changed', {
    delta: amount, reason, balance: state.money, booked: true, stamp: { season: stamp.season, week: stamp.week },
  });
  for (const n of news) bus.emit('ui:notify', n);
}

/** Commit the decision, cash and season books before notifying listeners. */
function commit(a: Applied): void {
  const booked = bookDecision(a);
  const { state } = booked;
  setState({
    squad: state.squad, reputation: state.reputation, boardPatience: state.boardPatience,
    eventDeck: state.eventDeck, league: state.league, money: state.money, finance: state.finance,
    capAccount: state.capAccount, lineup: state.lineup, miniMissions: state.miniMissions,
  });
  publishDecision(booked);
}

/** The player picked choice `index` on a pending card. Returns false if it no longer exists,
 *  or while a closed League season waits for next season's league. */
export function chooseEvent(eventId: string, index: number): boolean {
  const s = getState();
  if (awaitingCampReplay(s) || weekHeld()) return false;
  if (hasStructuralCalendar(s) && !s.competitions?.leagueCareer) return false;
  if (deckWaitsForLeagueChoice(s)) return false;
  const r = resolveEvent(s, eventId, index, elapsedInterval(s));
  if (!r) return false;
  commit(r);
  return !r.failed;
}

/**
 * Offer season-end cards (the season-end trip) once the new season's week 1 has
 * begun. An unanswered trip expires the same week, and the pre-match hook
 * takes its default before that match.
 */
export function applySeasonEvents(state: GameState): GameState {
  if (state.sacked || (hasStructuralCalendar(state) && !state.competitions?.leagueCareer)) return state;
  const now = elapsedInterval(state);
  const pending = [...state.eventDeck.pending];
  const cooldowns = { ...state.eventDeck.cooldowns };
  let added = false;
  for (const card of EVENT_CARDS) {
    const probe: GameState = { ...state, eventDeck: { ...state.eventDeck, pending, cooldowns } };
    if (!isEligible(card, probe, now, { rollover: true })) continue;
    pending.push({
      id: `${card.id}-s${state.season}w${state.week}`,
      cardId: card.id,
      season: state.season,
      week: state.week,
      expiresAt: now,
    });
    // A League year is shorter than the Classic cooldown, and the trip is still once a year.
    const span = leagueCareerEvents(state) ? Math.min(card.cooldown, state.competitions!.calendar!.slots.length) : card.cooldown;
    cooldowns[card.id] = now + span;
    added = true;
  }
  if (!added) return state;
  return { ...state, eventDeck: { ...state.eventDeck, pending, cooldowns } };
}

/** Take defaults due before a match, including that fixture's storm and the season-end trip. */
export function resolveDueRollovers(state: GameState, now: number): Applied {
  let s = state;
  const money: Applied['money'] = [];
  const news: Applied['news'] = [];
  for (const ev of [...s.eventDeck.pending]) {
    const card = cardById(ev.cardId);
    const stormDue = stormMatch(s, ev)?.slot === s.week;
    if (!card || !(stormDue || (card.when?.offer === 'rollover' && ev.expiresAt <= now))) continue;
    const r = resolveEvent(s, ev.id, card.defaultChoice, now, true);
    if (!r) continue;
    s = r.state;
    money.push(...r.money);
    news.push(...r.news);
  }
  if (s === state) return { state, money, news };
  return { state: s, money, news };
}

/**
 * Put one card in front of the player. The e2e hook uses it to open a choice.
 * Its subject is filled the way drawEvent fills it, with the first candidate in
 * place of the dice (#424): a rival's star brings his club, rating and fee. A
 * card with a subject and nobody to fill it is not planted (false), as the
 * draw's eligibility check would not draw it.
 */
export function plantPending(cardId: string): boolean {
  if (awaitingCampReplay(getState())) return false;
  const card = cardById(cardId);
  if (!card) return false;
  const s = getState();
  const now = elapsedInterval(s);
  const ev: PendingEvent = {
    id: `${cardId}-show`,
    cardId,
    season: s.season,
    week: s.week,
    expiresAt: now + (card.when?.offer === 'rollover' ? 0 : EVENTS.ANSWER_WEEKS),
  };
  if (card.id === 'matchDayStorm') {
    const match = scheduledClubMatches(s).sort((a, b) => a.slot - b.slot)[0];
    if (!match) return false;
    ev.vars = { matchSlot: String(match.slot), ...(match.id ? { fixtureId: match.id } : {}) };
  }
  if (card.when?.offer === 'followUp') return false;
  if (card.subject === 'rivalStar') {
    const pick = rivalStars(s)[0];
    if (!pick) return false;
    ev.subjectId = pick.player.id;
    ev.subjectName = pick.player.name;
    ev.rivalId = pick.club.id;
    ev.fee = pick.fee;
    ev.vars = {
      rival: pick.club.name, ovr: String(Math.round(overallRating(pick.player))), position: pick.player.position,
      fee: fmtMoney(pick.fee),
    };
  } else if (card.subject) {
    const who = subjectCandidates(s, card.subject)[0];
    if (!who) return false;
    ev.subjectId = who.id;
    ev.subjectName = who.name;
  }
  setState({
    eventDeck: { ...s.eventDeck, pending: [ev, ...s.eventDeck.pending.filter((p) => p.cardId !== cardId)] },
  });
  return true;
}

/** Install the weekly events hook, pre-match defaults, and the season offer. */
export function registerEventsSystem(): void {
  registerTickHook('events-rollover', TICK_ORDER.match - 5, () => {
    const s = getState();
    if (s.sacked || (hasStructuralCalendar(s) && !s.competitions?.leagueCareer) || deckWaitsForLeagueChoice(s)) return;
    const due = resolveDueRollovers(s, elapsedInterval(s));
    if (due.state !== s) commit(due);
  });
  registerTickHook('events', EVENTS_TICK_ORDER, () => {
    const s = getState();
    // Time cannot pass at the league choice; if it ever did, no card or modifier would touch the closed season.
    if (s.sacked || deckWaitsForLeagueChoice(s)) return;
    const tick = eventsTick(s, [...miniMissionSheetsForDraw(s)]);
    if (tick.miniMissionDraw) recordLeagueMiniMissionDraw(tick.state, tick.miniMissionDraw);
    commit(tick);
  });
  registerSeasonHook('events-season', 25, () => {
    const s = getState();
    if (hasStructuralCalendar(s)) return;
    offerSeasonCards(s);
  });
  registerLeagueRolloverHook('events-league-season', 25, () => {
    const s = getState();
    if (s.sacked || !s.competitions?.leagueCareer) return;
    offerSeasonCards(s);
  });
}

/** Put season-end cards (the Bali trip) in front of the player and say so. */
function offerSeasonCards(s: GameState): void {
  const next = applySeasonEvents(s);
  if (next === s) return;
  setState({ eventDeck: next.eventDeck });
  for (const ev of next.eventDeck.pending) {
    if (s.eventDeck.pending.some((p) => p.id === ev.id)) continue;
    const card = cardById(ev.cardId);
    if (!card) continue;
    const text = deckWaitsForLeagueChoice(next)
      ? `Decision waiting: ${card.title}. Answer it once next season's league is confirmed.`
      : `Decision needed: ${card.title}. Open the ✉ inbox to choose.`;
    bus.emit('ui:notify', { text, kind: 'info', id: `decision:${ev.id}`, about: { decision: ev.id } });
  }
}
