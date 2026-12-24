// src/systems/sponsors.ts — the club loop's named sponsors (Stage 3b,
// docs/specs/club-loop-stage-3b-sponsors.md). The read models, and the sit-down
// rules (#1019, Approaching a sponsor): no dice, no cash, and
// nothing the match engine reads. Preview and confirm share previewSitDown, so a
// confirmed sit-down applies exactly what was previewed; taking a sign down (#1062)
// works the same way with previewSignDown. sponsorCommit.ts saves both through the
// active slot.
import type { Events } from '../core/events';
import type { CalendarSlot, GameState } from '../core/state';
import { getState, hasCareer } from '../core/stateStore';
import { SPONSOR_RENEWAL_RATE } from '../data/economySinks';
import type { FinanceTier } from '../data/financeRules';
import { matchIncomeTier } from './matchIncomeTier';
import type { DrillId } from '../data/drills';
import type { ClubCurrency } from '../data/facility';
import { SIGN_DOWN_COPY, SPONSOR_SIGNED_LINES } from '../data/sponsorCopy';
import { COURTSIDE_SIGNS, LUNCH_SPONSOR_IDS, SIGN_SPACES, SPONSOR_IDS, SPONSORS, type SponsorDef, type SponsorId, type SponsorPerk, type SponsorQuestId } from '../data/sponsors';
import { gearDef, type GearId } from '../data/gear';
import { clubLoopOn, slotAfter } from './clubLoopRules';
import { gearRewardNotices, grantGear } from './gear';
import { sponsorQuestDone, sponsorQuestProgress, type SponsorQuestProgress } from './sponsorQuests';
import { fmtSupporters, supporterCount, supporterMilestoneReached } from './supporters';

/** The best Sponsor Board placed, as a level 1 to 3; 0 with none. */
export function sponsorBoardLevel(state: Pick<GameState, 'facilities'>): number {
  return state.facilities.reduce((m, f) => (f.defId === 'sponsorBoard' ? Math.max(m, f.level) : m), 0);
}

/** Is the sponsor signed? True from the moment it signs, whatever happens to the board, until the coach takes its sign down (#1062). */
export function sponsorSigned(state: Pick<GameState, 'clubLoop'>, id: SponsorId): boolean {
  return state.clubLoop.sponsors.signed.includes(id);
}

/**
 * Has the sponsor seen what it wanted (#1018)? Its supporter milestone is reached
 * or its quest is done; both stay so. Dazza's Discount Utes wants neither and is
 * always unlocked: needing a Sponsor Board is the sit-down's own check (#1019).
 */
export function sponsorUnlocked(state: Pick<GameState, 'clubLoop'>, id: SponsorId): boolean {
  const unlock = SPONSORS[id].unlock;
  return unlock.kind === 'board' || (unlock.kind === 'quest' ? sponsorQuestDone(state, unlock.quest)
    : supporterMilestoneReached(state, unlock.milestone));
}

/** How many signs the Sponsor Board holds: 0, 3, 5 or 8 by its level. */
export function signSpaces(state: Pick<GameState, 'facilities'>): number {
  return SIGN_SPACES[Math.min(sponsorBoardLevel(state), SIGN_SPACES.length - 1)] ?? 0;
}

function hasSignSpace(state: Pick<GameState, 'clubLoop' | 'facilities'>, id: SponsorId): boolean {
  const place = state.clubLoop.sponsors.signed.indexOf(id);
  return place >= 0 && place < signSpaces(state);
}

/** The signs that go up beside the court at a home game: each signed sponsor with a space on the board, in signing order. */
export function courtsideSigns(state: Pick<GameState, 'clubLoop' | 'facilities'>): string[] {
  return state.clubLoop.sponsors.signed.filter(id => hasSignSpace(state, id)).map(id => COURTSIDE_SIGNS[id]);
}

export function sponsorPerkOn(state: Pick<GameState, 'clubLoop' | 'facilities'> & { season?: number | undefined }, id: SponsorId): boolean {
  if (!hasSignSpace(state, id)) return false;
  // Build prices pass just the board and loop. Before the first payout of a new
  // season the paid slot still belongs to last year, so use the owning career.
  const season = state.season ?? (hasCareer() && getState().clubLoop === state.clubLoop
    ? getState().season : state.clubLoop.lastPaidSlot.season);
  return state.clubLoop.sponsors.renewed[id] === season;
}

export function renewalPrice(id: SponsorId, tier: FinanceTier): number {
  const { price, sitDowns } = SPONSORS[id];
  return 5 * Math.ceil(price * sitDowns * SPONSOR_RENEWAL_RATE[tier] / 5);
}

export function renewalsDue(state: GameState): SponsorId[] {
  const { signed, renewed } = state.clubLoop.sponsors;
  return signed.filter(id => renewed[id] !== state.season);
}

export interface RenewalPreview {
  at: CalendarSlot;
  target: SponsorId | 'all';
  ids: SponsorId[];
  price: number;
  snagsAfter: number;
}

export function previewRenewal(state: GameState, target: RenewalPreview['target']):
  { ok: true; preview: RenewalPreview } | { ok: false; message: string } {
  if (!clubLoopOn(state) || state.competitions?.leagueCareer?.phase !== 'active')
    return { ok: false, message: 'Choose your league before renewing sponsors.' };
  const ids = renewalsDue(state).filter(id => target === 'all' || id === target);
  if (!ids.length) return { ok: false, message: 'No renewal due.' };
  const tier = matchIncomeTier(state);
  const price = ids.reduce((sum, id) => sum + renewalPrice(id, tier), 0);
  const snagsAfter = state.clubLoop.snags - price;
  if (snagsAfter < 0) return { ok: false, message: `Need ${-snagsAfter} more Snags.` };
  return { ok: true, preview: { at: sponsorNow(state), target, ids, price, snagsAfter } };
}

export function applyRenewal(state: GameState, preview: RenewalPreview): GameState {
  const { sponsors } = state.clubLoop;
  const renewed = { ...sponsors.renewed };
  for (const id of preview.ids) renewed[id] = state.season;
  return { ...state, clubLoop: { ...state.clubLoop, snags: preview.snagsAfter, sponsors: { ...sponsors, renewed } } };
}

// ---- The perks (#1021) ----
// Each is read by the calculation its rule already uses: the drill price
// (drills.ts), the weekly income (clubLoop.ts), the outreach preview (outreach.ts)
// and the match's sponsor cash (matchIncome.ts). Prices and currency only: nothing
// here reaches a match, morale, stats or XP, and there are no dice.

/** The slice of the career a perk reads; every part optional so a bare test state reads as no perk. */
export interface SponsorPerkState {
  season?: number | undefined;
  clubLoop?: GameState['clubLoop'] | undefined;
  facilities?: GameState['facilities'] | undefined;
  competitions?: GameState['competitions'] | undefined;
}

/** The perks that apply now, in list order: a club loop career, each sponsor renewed and inside the sign spaces. */
function perksOn(state: SponsorPerkState): SponsorPerk[] {
  const { clubLoop, facilities } = state;
  if (!clubLoop?.sponsors || !facilities || !clubLoopOn({ competitions: state.competitions } as Pick<GameState, 'competitions'>)) return [];
  return SPONSOR_IDS.filter(id => sponsorPerkOn({ clubLoop, facilities, season: state.season }, id)).map(id => SPONSORS[id].perk);
}

/** The Protein a drill costs while a sponsor's perk sets its price: Chase the Ute for Dazza's, Ice baths for Crackin' Backs. */
export function sponsorDrillPrices(state: SponsorPerkState): Partial<Record<DrillId, number>> {
  const out: Partial<Record<DrillId, number>> = {};
  for (const perk of perksOn(state)) if (perk.kind === 'drillPrice') out[perk.drill] = perk.electrolytes;
  return out;
}

/** What the sponsors add to a week's club loop income: the Dim Sim's Snags and Big Reg's Electrolytes. */
export function sponsorWeekly(state: SponsorPerkState): Record<ClubCurrency, number> {
  const out: Record<ClubCurrency, number> = { electrolytes: 0, smarts: 0, snags: 0 };
  for (const perk of perksOn(state)) if (perk.kind === 'weekly') out[perk.currency] += perk.amount;
  return out;
}

/** The extra supporters every outreach day brings: Buzzer FM's 30. */
export function sponsorOutreachSupporters(state: SponsorPerkState): number {
  return perksOn(state).reduce((n, perk) => n + (perk.kind === 'outreachSupporters' ? perk.amount : 0), 0);
}

/**
 * The Protein that come with a match's sponsor payments: No-Look Pizza's
 * feed, on the matches its cash is paid. The sponsors paying are fixed at kick-off
 * and the pizza shop pays on a win only, so this needs no rule of its own.
 */
export function sponsorMatchElectrolytes(paid: readonly Pick<SponsorPayment, 'id'>[]): number {
  return paid.reduce((n, p) => { const perk = SPONSORS[p.id].perk; return n + (perk.kind === 'winElectrolytes' ? perk.amount : 0); }, 0);
}

/** One named sponsor's payment for one match, as kept on the match's receipt. */
export interface SponsorPayment { id: SponsorId; amount: number }

/** The sponsors that pay cash at a match kicked off now: signed, inside the sign spaces and with a cash rule, in signing order. */
export function payingSponsors(state: Pick<GameState, 'clubLoop' | 'facilities' | 'season'>): SponsorId[] {
  return state.clubLoop.sponsors.signed.filter(id => SPONSORS[id].pay !== null && sponsorPerkOn(state, id));
}

/**
 * What each of the paying sponsors pays for one played match: its percentage of
 * the match base, by its rule ("each match" always, "each home game" at the club's
 * own ground, "each win" on a win). Those that pay nothing are left out. Pure; the
 * caller decides whether the match counts at all (trials, byes, forfeits and
 * cancellations pay nothing).
 */
export function sponsorPayments(ids: readonly SponsorId[], matchBase: number,
  venue: 'home' | 'away' | 'neutral', result: 'win' | 'draw' | 'loss'): SponsorPayment[] {
  const out: SponsorPayment[] = [];
  for (const id of ids) {
    const pay = SPONSORS[id].pay;
    if (!pay || (pay.when === 'home' && venue !== 'home') || (pay.when === 'win' && result !== 'win')) continue;
    const amount = Math.round(matchBase * pay.percent / 100);
    if (amount > 0) out.push({ id, amount });
  }
  return out;
}

/** What a sponsor pays at one match on a match base, in whole dollars as `sponsorPayments` rounds it; null for no cash. */
export function sponsorPayAmount(def: Pick<SponsorDef, 'pay'>, matchBase: number): number | null {
  return def.pay ? Math.round(matchBase * def.pay.percent / 100) : null;
}

/** What the named sponsors have paid the club this season (#1023): the receipts of the season's matches, in all and by sponsor in list order. */
export function sponsorSeasonPaid(state: Pick<GameState, 'matchIncome' | 'season'>): { total: number; paid: SponsorPayment[] } {
  const by = new Map<SponsorId, number>();
  for (const r of state.matchIncome) {
    if (r.season !== state.season) continue;
    for (const p of r.receipt?.sponsors ?? []) by.set(p.id, (by.get(p.id) ?? 0) + p.amount);
  }
  const paid = SPONSOR_IDS.filter(id => by.has(id)).map(id => ({ id, amount: by.get(id)! }));
  return { total: paid.reduce((n, p) => n + p.amount, 0), paid };
}

// ---- News lines and toasts (#1023) ----

/** Sponsors `after` has unlocked that `before` had not, in list order: a milestone marked or a quest done. */
export function sponsorsNewlyUnlocked(before: Pick<GameState, 'clubLoop'>, after: Pick<GameState, 'clubLoop'>): SponsorDef[] {
  if (before.clubLoop.sponsors === after.clubLoop.sponsors && before.clubLoop.supporters === after.clubLoop.supporters) return [];
  return SPONSOR_IDS.filter(id => SPONSORS[id].unlock.kind !== 'board' && sponsorUnlocked(after, id) && !sponsorUnlocked(before, id)).map(id => SPONSORS[id]);
}

/** An unlock as News and the toast write it. */
export function sponsorUnlockText(def: Pick<SponsorDef, 'name'>): string {
  return `${def.name} will take a sit-down now, coach. Club ▸ Sponsors, and bring a tray of snags.`;
}

/** The News line and toast for each sponsor unlocked between two states. */
export function sponsorUnlockNotices(before: Pick<GameState, 'clubLoop'>, after: Pick<GameState, 'clubLoop'>): Events['ui:notify'][] {
  return sponsorsNewlyUnlocked(before, after).map(def => ({ text: sponsorUnlockText(def), kind: 'success' as const, from: 'coach' as const }));
}

/** A signing as News and the toast write it: "Dazza's Discount Utes signed. Dazza's sign is up on the hill. He's put the phone number on it twice." */
export function sponsorSignedText(id: SponsorId): string {
  return `${SPONSORS[id].name} signed. ${SPONSOR_SIGNED_LINES[id]}`;
}

export function sponsorSignedNotice(id: SponsorId): Events['ui:notify'] {
  return { text: sponsorSignedText(id), kind: 'success' };
}

/** Is `id` the id of one of the eight sponsors that pays cash? For save validation. */
export function isCashSponsorId(id: unknown): id is SponsorId {
  return typeof id === 'string' && (SPONSOR_IDS as readonly string[]).includes(id) && SPONSORS[id as SponsorId].pay !== null;
}

// ---- Gear (Stage 4, #1014) ----
// Dunks & Duds Sports hands over Sports Store Specials and Crackin' Backs Physio
// hands over Industrial Strapping Tape, each when it signs. The item is the club's
// from then on: it does not need a sign space, and nothing takes it back.

/** The gear this sponsor would hand over on signing: its item while the club doesn't own it, else null. */
export function sponsorGearOnSigning(state: Pick<GameState, 'clubLoop'>, id: SponsorId): GearId | null {
  const gear = SPONSORS[id].gear;
  return gear && !state.clubLoop.gear.owned.some(o => o.gearId === gear) ? gear : null;
}

/** Put a sponsor's item in the kit bag. Owning it is the receipt, so a second call adds nothing. */
function withSponsorGear(state: GameState, id: SponsorId): GameState {
  const gear = SPONSORS[id].gear;
  return gear ? grantGear(state, gear, gearDef(gear).source).state : state;
}

/**
 * A signed sponsor is a standing fact, not a past event: a career that signed a
 * gear sponsor before #1014 gets the item when it is opened, with the kit bag's
 * usual News line. A career with nothing owed comes back as it was, with no lines.
 */
export function handOverSignedSponsorGear(state: GameState): { state: GameState; notices: Events['ui:notify'][] } {
  if (!clubLoopOn(state)) return { state, notices: [] };
  const next = state.clubLoop.sponsors.signed.reduce(withSponsorGear, state);
  return { state: next, notices: next === state ? [] : gearRewardNotices(state, next) };
}

// ---- The sit-down (#1019) ----

/** What a locked sponsor still wants: supporters to go to its milestone, or its quest's count. */
export type SponsorMissing =
  | { kind: 'supporters'; supporters: number; need: number }
  | { kind: 'quest'; quest: SponsorQuestId; progress: SponsorQuestProgress };

/** Why a sponsor can't be approached now. */
export type SponsorBlock =
  | { reason: 'signed' }
  | { reason: 'no-board' }
  | { reason: 'locked'; missing: SponsorMissing }
  /** The club's player is at lunch with this sponsor (#1002). */
  | { reason: 'at-lunch' }
  /** The Sponsor Board level that adds a free space, or null when no level does. */
  | { reason: 'no-space'; boardLevel: number | null }
  | { reason: 'too-soon' }
  | { reason: 'short'; need: number };

export interface SponsorOption {
  sponsor: SponsorDef;
  signed: boolean;
  unlocked: boolean;
  /** Steps of its bar filled: 0 before the first sit-down, its full bar once signed. */
  steps: number;
  block: SponsorBlock | null;
  /** What it still wants before it unlocks, whatever else blocks it: with no board the list still says how to unlock each one (#1023). */
  missing: SponsorMissing | null;
}

export interface SitDownPreview {
  sponsorId: SponsorId;
  /** The slot the sit-down runs in: the week's marker. */
  at: CalendarSlot;
  price: number;
  snagsBefore: number;
  snagsAfter: number;
  /** The bar before and after, out of `sitDowns`. */
  stepsBefore: number;
  stepsAfter: number;
  sitDowns: number;
  /** This step signs the sponsor, with what it then pays (null for no cash) and gives, and the gear it hands over (null for none). */
  signs: { pay: SponsorDef['pay']; perk: SponsorPerk; gear: GearId | null } | null;
}

export type SitDownRefusalReason = 'off' | 'unknown' | SponsorBlock['reason'];
export interface SitDownRefusal { ok: false; reason: SitDownRefusalReason; message: string; block?: SponsorBlock }

/** The slot the career is on, as `lastSitDown` keeps it. */
export function sponsorNow(state: Pick<GameState, 'season' | 'competitions'>): CalendarSlot {
  return { season: state.season, elapsedIntervals: state.competitions?.calendar?.elapsedIntervals ?? 0 };
}

/** Steps of the sponsor's bar filled: its full bar once signed. */
export function sponsorSteps(state: Pick<GameState, 'clubLoop'>, id: SponsorId): number {
  return sponsorSigned(state, id) ? SPONSORS[id].sitDowns : state.clubLoop.sponsors.steps[id] ?? 0;
}

/** A sign space is free for one more sponsor. */
export function signSpaceFree(state: Pick<GameState, 'clubLoop' | 'facilities'>): boolean {
  return state.clubLoop.sponsors.signed.length < signSpaces(state);
}

/** This week's sit-down has run: no League slot has settled since the last one (decision 3). */
export function sitDownUsed(state: Pick<GameState, 'clubLoop' | 'season' | 'competitions'>): boolean {
  const last = state.clubLoop.sponsors.lastSitDown;
  return last !== undefined && !slotAfter(sponsorNow(state), last);
}

/**
 * The sponsor the club's player is at lunch with (#1002), or null: while a Long
 * Lunch is out, the last id in `sponsors.lunched`. Nothing else is saved about it.
 */
export function sponsorAtLunch(state: Pick<GameState, 'clubLoop'>): SponsorId | null {
  const loop = state.clubLoop;
  return loop.missions?.out?.missionId === 'longLunch' ? loop.sponsors.lunched[loop.sponsors.lunched.length - 1] ?? null : null;
}

function sponsorMissing(state: GameState, def: SponsorDef): SponsorMissing | null {
  const unlock = def.unlock;
  if (unlock.kind === 'board' || sponsorUnlocked(state, def.id)) return null;
  if (unlock.kind === 'quest') return { kind: 'quest', quest: unlock.quest, progress: sponsorQuestProgress(state, unlock.quest) };
  // A count past the milestone waits for the slot that marks it: nothing to go.
  return { kind: 'supporters', supporters: unlock.supporters, need: Math.max(0, unlock.supporters - supporterCount(state.reputation)) };
}

/** Why this sponsor can't be approached now, or null when it can. Checked in this order. */
export function sponsorBlock(state: GameState, id: SponsorId): SponsorBlock | null {
  const def = SPONSORS[id];
  if (sponsorSigned(state, id)) return { reason: 'signed' };
  const level = sponsorBoardLevel(state);
  if (level === 0) return { reason: 'no-board' };
  const missing = sponsorMissing(state, def);
  if (missing) return { reason: 'locked', missing };
  if (sponsorAtLunch(state) === id) return { reason: 'at-lunch' };
  if (!signSpaceFree(state)) {
    const next = SIGN_SPACES.findIndex((spaces, l) => l > level && spaces > state.clubLoop.sponsors.signed.length);
    return { reason: 'no-space', boardLevel: next < 0 ? null : next };
  }
  if (sitDownUsed(state)) return { reason: 'too-soon' };
  if (state.clubLoop.snags < def.price) return { reason: 'short', need: def.price - state.clubLoop.snags };
  return null;
}

/** Every sponsor, in the list's order, with its state and why it can't be approached (or null). */
export function sponsorOptions(state: GameState): SponsorOption[] {
  return SPONSOR_IDS.map(id => ({ sponsor: SPONSORS[id], signed: sponsorSigned(state, id), unlocked: sponsorUnlocked(state, id),
    steps: sponsorSteps(state, id), block: sponsorBlock(state, id), missing: sponsorMissing(state, SPONSORS[id]) }));
}

/** The cheapest sponsor a sit-down can run with now (ties in the list's order), or null: who the QA coaches sit down with (#1025). */
export function cheapestSitDown(state: GameState): SponsorDef | null {
  return sponsorOptions(state).filter(o => o.block === null).map(o => o.sponsor)
    .reduce<SponsorDef | null>((best, d) => (best === null || d.price < best.price ? d : best), null);
}

/** A block as the coach reads it. */
export function sponsorBlockText(block: SponsorBlock): string {
  switch (block.reason) {
    case 'signed': return 'Signed';
    case 'no-board': return 'Needs a Sponsor Board';
    case 'locked': {
      const m = block.missing;
      if (m.kind === 'quest') return `${m.progress.name} (${m.progress.count} of ${m.progress.target})`;
      // A count already past the milestone waits for the slot that marks it.
      return m.need > 0 ? `Needs ${fmtSupporters(m.supporters)} supporters, ${fmtSupporters(m.need)} to go`
        : `${fmtSupporters(m.supporters)} supporters reached. Opens when the week settles`;
    }
    case 'at-lunch': return 'He\'s at lunch with them now';
    case 'no-space': return block.boardLevel === null ? 'The board is full'
      : `The board is full. A level ${block.boardLevel} board holds ${SIGN_SPACES[block.boardLevel]} signs`;
    case 'too-soon': return 'One sit-down a week. Next one once this week settles';
    case 'short': return `Need ${block.need} more Snags`;
  }
}

/**
 * The one calculation behind preview and confirm: the price, the Snags left, the
 * bar before and after, and whether this step signs the sponsor. Refuses outside
 * the club loop or when the sponsor can't be approached, and changes nothing.
 */
export function previewSitDown(state: GameState, id: SponsorId): { ok: true; preview: SitDownPreview } | SitDownRefusal {
  if (!clubLoopOn(state)) return { ok: false, reason: 'off', message: 'Sponsors sign in League careers.' };
  const def = Object.prototype.hasOwnProperty.call(SPONSORS, id) ? SPONSORS[id] : undefined;
  if (!def) return { ok: false, reason: 'unknown', message: 'That sponsor does not exist.' };
  const block = sponsorBlock(state, id);
  if (block) return { ok: false, reason: block.reason, message: `${def.name}: ${sponsorBlockText(block)}.`, block };
  const stepsBefore = sponsorSteps(state, id);
  const stepsAfter = stepsBefore + 1;
  const snagsBefore = state.clubLoop.snags;
  return { ok: true, preview: {
    sponsorId: id, at: sponsorNow(state), price: def.price, snagsBefore, snagsAfter: snagsBefore - def.price,
    stepsBefore, stepsAfter, sitDowns: def.sitDowns,
    signs: stepsAfter >= def.sitDowns ? { pay: def.pay, perk: def.perk, gear: sponsorGearOnSigning(state, id) } : null,
  } };
}

/** Two previews promise the same sit-down: same price, balance, bar, signing and week. */
export function sameSitDownPreview(a: SitDownPreview, b: SitDownPreview): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The bar at `steps`: part-filled, or signed (last in the signing order) when `sign`.
 * A signing puts the sponsor's gear in the kit bag in the same change (#1014).
 */
function withSponsorSteps(state: GameState, id: SponsorId, steps: number, sign: boolean): GameState {
  const sponsors = state.clubLoop.sponsors;
  const others = { ...sponsors.steps };
  delete others[id];
  if (!sign) return { ...state, clubLoop: { ...state.clubLoop, sponsors: { ...sponsors, steps: { ...others, [id]: steps } } } };
  return withSponsorGear({ ...state, clubLoop: { ...state.clubLoop, sponsors: { ...sponsors, steps: others,
    renewed: { ...sponsors.renewed, [id]: state.season }, signed: [...sponsors.signed, id] } } }, id);
}

/** Apply a preview taken from this same career: the Snags, the step, the signing and the week's marker, together. */
export function applySitDown(state: GameState, preview: SitDownPreview): GameState {
  const next = withSponsorSteps(state, preview.sponsorId, preview.stepsAfter, preview.signs !== null);
  return { ...next, clubLoop: { ...next.clubLoop, snags: preview.snagsAfter,
    sponsors: { ...next.clubLoop.sponsors, lastSitDown: { ...preview.at } } } };
}

/**
 * Fill steps of a sponsor's bar without Snags and without using the week's
 * sit-down: what The Long Lunch does when the player returns (#1002). It signs the
 * sponsor if it finishes the bar and a sign space is free; with no space the bar
 * stops one step short and waits. Steps past the end of the bar are lost. A signed
 * sponsor, a career without the club loop and a step count below one change nothing.
 */
export function addSponsorSteps(state: GameState, id: SponsorId, steps: number): GameState {
  if (!clubLoopOn(state) || sponsorSigned(state, id) || !(steps >= 1)) return state;
  const total = SPONSORS[id].sitDowns;
  const before = sponsorSteps(state, id);
  const filled = Math.min(total, before + Math.floor(steps));
  const sign = filled >= total && signSpaceFree(state);
  const after = sign ? total : Math.min(filled, total - 1);
  return sign || after !== before ? withSponsorSteps(state, id, after, sign) : state;
}

/** What `steps` more would do to a sponsor's bar now (`addSponsorSteps`, the one rule): the bar before and after, and whether it signs. */
export function sponsorStepsPreview(state: GameState, id: SponsorId, steps: number): { stepsBefore: number; stepsAfter: number; sitDowns: number; signs: boolean } {
  const after = addSponsorSteps(state, id, steps);
  return { stepsBefore: sponsorSteps(state, id), stepsAfter: sponsorSteps(after, id), sitDowns: SPONSORS[id].sitDowns,
    signs: !sponsorSigned(state, id) && sponsorSigned(after, id) };
}

// ---- Taking a sign down (#1062) ----
// A signed sponsor leaves the signing order and its bar starts again at 0. It is
// free and has no cooldown. Everything else stays: gear already handed over, the
// unlock (milestone or quest), a Long Lunch already used, the week's sit-down and
// what it has paid this season. Who holds a sign space follows from the signing
// order, so a sponsor that was waiting past the last space goes up in its place.

export interface SignDownPreview {
  sponsorId: SponsorId;
  /** The signing order and sign spaces it was previewed on: a preview from another board or order is stale. */
  signed: SponsorId[];
  spaces: number;
  /** It held a sign space, even if lapsed. */
  hadSpace: boolean;
  /** The signed sponsor that was waiting past the last space and goes up in its place, or null. */
  slidesIn: SponsorId | null;
  /** After it comes down a sign space is free for a new sponsor. */
  freesSpace: boolean;
  /** Its gear the club owns, which stays in the kit bag; null for none. */
  gearKept: GearId | null;
}

export type SignDownRefusalReason = 'off' | 'unknown' | 'not-signed';
export interface SignDownRefusal { ok: false; reason: SignDownRefusalReason; message: string }

/** What taking this sponsor's sign down would do now. Refuses outside the club loop, or for a sponsor not signed. */
export function previewSignDown(state: GameState, id: SponsorId): { ok: true; preview: SignDownPreview } | SignDownRefusal {
  if (!clubLoopOn(state)) return { ok: false, reason: 'off', message: 'Sponsors sign in League careers.' };
  const def = Object.prototype.hasOwnProperty.call(SPONSORS, id) ? SPONSORS[id] : undefined;
  if (!def) return { ok: false, reason: 'unknown', message: 'That sponsor does not exist.' };
  if (!sponsorSigned(state, id)) return { ok: false, reason: 'not-signed', message: `${def.name} isn't signed, so there's no sign to take down.` };
  const after = dropSponsor(state, id);
  const signed = [...state.clubLoop.sponsors.signed];
  const hadSpace = hasSignSpace(state, id);
  return { ok: true, preview: {
    sponsorId: id, signed, spaces: signSpaces(state), hadSpace,
    slidesIn: signed.find(other => other !== id && !hasSignSpace(state, other) && hasSignSpace(after, other)) ?? null,
    freesSpace: signSpaceFree(after),
    gearKept: def.gear && state.clubLoop.gear.owned.some(o => o.gearId === def.gear) ? def.gear : null,
  } };
}

/** Two previews promise the same sign coming down: same sponsor, order, spaces and outcome. */
export function sameSignDownPreview(a: SignDownPreview, b: SignDownPreview): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Take a signed sponsor's sign down: out of the signing order (the rest keep theirs)
 * and its bar back to 0. Nothing else moves. An unsigned sponsor or a career
 * without the club loop changes nothing.
 */
export function dropSponsor(state: GameState, id: SponsorId): GameState {
  if (!clubLoopOn(state) || !sponsorSigned(state, id)) return state;
  const sponsors = state.clubLoop.sponsors;
  const steps = { ...sponsors.steps };
  const renewed = { ...sponsors.renewed };
  delete renewed[id];
  delete steps[id];
  return { ...state, clubLoop: { ...state.clubLoop, sponsors: { ...sponsors, signed: sponsors.signed.filter(s => s !== id), steps, renewed } } };
}

/** The News line and toast when a sign comes down, with the space it frees or who goes up in its place. */
export function sponsorSignDownText(preview: Pick<SignDownPreview, 'sponsorId' | 'slidesIn' | 'freesSpace'>): string {
  const tail = preview.slidesIn ? ` ${SPONSORS[preview.slidesIn].name} goes up in its place.`
    : preview.freesSpace ? ' A space is free on the board.' : '';
  return `${SIGN_DOWN_COPY.down(SPONSORS[preview.sponsorId].name)}${tail}`;
}

export function sponsorSignDownNotice(preview: Pick<SignDownPreview, 'sponsorId' | 'slidesIn' | 'freesSpace'>): Events['ui:notify'] {
  return { text: sponsorSignDownText(preview), kind: 'info' };
}

/**
 * The sponsor a Long Lunch would be offered for (#1002), or null. A sponsor is
 * ready when it is unlocked, not signed, has not had a lunch, a sign space is free,
 * and its bar is at least half full with two or more steps still to go: the four
 * longer bars only. The largest share of its bar filled wins; a tie goes to the one
 * earlier in the list. When an offer may be posted is #1002's.
 */
export function sponsorReadyForLunch(state: GameState): SponsorId | null {
  if (!clubLoopOn(state) || !signSpaceFree(state)) return null;
  let best: SponsorId | null = null;
  let bestShare = 0;
  for (const id of LUNCH_SPONSOR_IDS) {
    const total = SPONSORS[id].sitDowns;
    const steps = sponsorSteps(state, id);
    if (sponsorSigned(state, id) || state.clubLoop.sponsors.lunched.includes(id) || !sponsorUnlocked(state, id)
      || steps * 2 < total || total - steps < 2) continue;
    if (steps / total > bestShare) { best = id; bestShare = steps / total; }
  }
  return best;
}
