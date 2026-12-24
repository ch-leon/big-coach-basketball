import { awayPlayerIds } from '../../systems/playerAvailability';
import { kickoffSquad } from '../../systems/kickoffFitness';
import { discoveredFreeAgents } from '../../systems/playerCareer';
// QA only. Decisions call the same system operations as the club screens and soak manager.
import { getState, setState, type Fixture, type GameState, type Player, type PlayerStats } from '../../core/state';
import { ON_FIELD, SQUAD_CAP } from '../../config';
import { makeRng } from '../../utils/rng';
import { overallRating, POSITION_GROUPS, shownStats, type PositionGroup } from '../../data/player';
import { cardById, type EventEffect } from '../../data/events';
import { FACILITY_CATALOG, type FacilityDefId } from '../../data/facility';
import { buildPrice } from '../../systems/buildPrice';
import { upgradeFacility } from '../../world/placement';
import { isFacilityOpen } from '../../systems/unlocks';
import { homeGate } from '../../systems/economy';
import { PLAY_LIST, PLAYS_BY_ID, type Play } from '../../data/plays';
import { hasTrait } from '../../data/traits';
import { chooseEvent, eventAvailable, eventChoiceProblem } from '../../systems/events';
import { setTrainingFocus, spendByFocus, TRAINING_FOCI, weakestStat } from '../../systems/training';
import { releasePlayer, signPlayer, signingFee } from '../../systems/freeagency';
import { renewEarly } from '../../systems/contracts';
import { capRoomFor, contractActionView, salaryDemand } from '../../systems/cap';
import { attackCoach, ATTACK_SPECIALITIES, hasStaff, hireAttackCoach, hireStaff, razzleCoachOpen } from '../../systems/staff';
import { capUpgradePrice, STAFF_APPOINTMENT_PRICES } from '../../data/financeRules';
import { CAP_UPGRADE_TIERS } from '../../data/economySinks';
import { captureCapUpgradePreview, confirmCapUpgrade } from '../../systems/capUpgrade';
import { careerActionClock } from '../../core/season';
import { buyPlay, ownedPlays, takePlay } from '../../systems/playbook';
import { autoPick, autoPickKeepingPlan, commitLineup, effectiveRating, isFieldable, isSelectable, LINEUP_SLOTS, setTactics } from '../../systems/lineup';
import { rivalMatchSheet } from '../../systems/matchday';
import { kickoffRoster, playerRivalContext } from '../../systems/rivalRound';
import { styleFit } from '../../match/league/fit';
import { COUNTER_MATRIX } from '../../match/league/counterMatrix';
import { ATTACK_PRESETS, DEFENCE_PRESETS, DEFAULT_TACTICS, type TeamTactics } from '../../match/league/presets';
import { playFit, playOdds, PLAYS } from '../../match/league/plays';
import { emptyWeekLog, type PersonaConfig, type SigningTally, type SkippedSpend, type SpendingWeek, type SpendKind, type WeekLog } from './types';
import { clubLoopOn } from '../../systems/clubLoop';
import { cheapestOutreach } from '../../systems/outreach';
import { captureOutreachPreview, confirmOutreach } from '../../systems/outreachCommit';
import type { OutreachDayId } from '../../data/outreach';
import type { SponsorId } from '../../data/sponsors';
import { cheapestSitDown } from '../../systems/sponsors';
import { captureSitDownPreview, confirmSitDown } from '../../systems/sponsorCommit';
import { fmtMoney } from '../../utils/money';

export interface SoakOperations {
  buildFirstFree(id: FacilityDefId): boolean;
  weeklyNet(s: GameState): number;
  /** Structural League has no Classic fixture array. Supply the real calendar reader. */
  nextMatch?(s: GameState, homeOnly?: boolean): Fixture | undefined;
}
/** Transparent utility estimate for visible card effects; no future deck or RNG peeking. */
export function effectValue(e: EventEffect): number {
  switch (e.kind) {
    case 'chance': return e.p * e.hit.reduce((n, x) => n + effectValue(x), 0);
    case 'modifier': return e.weeks * (e.trigger === 'weekly' ? 1 : 0.5) * e.effects.reduce((n, x) => n + effectValue(x), 0);
    case 'money': return e.amount;
    case 'reputation': return e.amount * 1000;
    case 'squadMorale': return e.amount * 500;
    case 'playerMorale': return e.amount * 100;
    case 'playerWage': return -e.pct * 20_000;
    case 'boardPatience': return e.amount * 1000;
    case 'suspend': return -1000 * (typeof e.weeks === 'number' ? e.weeks : (e.weeks[0] + e.weeks[1]) / 2);
    case 'closeGates':
    case 'sponsorFollowUp': return 0;
    case 'playerTrait': return 1500;
    case 'trainingXp': return e.amount * (e.group === 'squad' ? 125 : 60);
    case 'signSubject': return 2_000;
    case 'flag': return 0;
    default: return 0;
  }
}

/** Position weights for a min-maxer's point. Offload King also leans on strength and handling. */
const POINT_WEIGHT: Readonly<Record<PositionGroup, Partial<Record<keyof PlayerStats, number>>>> = {
  'outside-backs': { speed: 4, handling: 3, footyIQ: 2, strength: 1 },
  halves: { handling: 4, kicking: 4, footyIQ: 3, speed: 2 },
  hooker: { handling: 4, footyIQ: 3, stamina: 2, strength: 2 },
  forwards: { strength: 4, stamina: 3, speed: 2, footyIQ: 2 },
};

function spendOptimal(player: Player): Player {
  const stats = { ...player.stats };
  let points = player.unspentPoints ?? 0;
  const keys = shownStats(player.position);
  const weights = { ...POINT_WEIGHT[POSITION_GROUPS[player.position]] };
  if (hasTrait(player.traits, 'offloadKing')) {
    weights.strength = (weights.strength ?? 0) + 1;
    weights.handling = (weights.handling ?? 0) + 1;
  }
  const room = (key: keyof PlayerStats): number => Math.max(0, (player.ceilings[key] ?? stats[key]) - stats[key]);
  while (points > 0) {
    const open = keys.filter(k => room(k) >= 1);
    if (!open.length) break;
    open.sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0) || stats[a] - stats[b] || a.localeCompare(b));
    const target = open[0]!;
    stats[target] = Math.min(player.ceilings[target]!, stats[target] + 1);
    points--;
  }
  return { ...player, stats, unspentPoints: points };
}

function spendPartial(player: Player, focus: GameState['training']['focus']): Player {
  const total = player.unspentPoints ?? 0;
  const toSpend = Math.floor(total / 2);
  if (toSpend <= 0) return player;
  const spent = spendByFocus({ ...player, unspentPoints: toSpend }, focus);
  return { ...spent, unspentPoints: (spent.unspentPoints ?? 0) + (total - toSpend) };
}

function spendRandom(player: Player, hold: number, rng: { next: () => number; int: (a: number, b: number) => number }): Player {
  if ((player.unspentPoints ?? 0) <= 0) return player;
  if (rng.next() < hold) return player;
  const stats = { ...player.stats };
  let points = player.unspentPoints ?? 0;
  const keys = shownStats(player.position);
  const room = (key: keyof PlayerStats): number => Math.max(0, (player.ceilings[key] ?? stats[key]) - stats[key]);
  while (points > 0) {
    const open = keys.filter(k => room(k) >= 1);
    if (!open.length) break;
    const target = open[rng.int(0, open.length - 1)]!;
    stats[target] = Math.min(player.ceilings[target]!, stats[target] + 1);
    points--;
  }
  return { ...player, stats, unspentPoints: points };
}

/**
 * Book the cheapest outreach day that can run now, in a club loop career (#989).
 * The day booked, null when none can run (or not a club loop career), or a refusal
 * when the preview or confirm turned down a day the rules said could run: the
 * League run reports that as a problem.
 */
export function bookCheapestOutreach(): { booked: OutreachDayId } | { refused: string } | null {
  const s = getState();
  if (!clubLoopOn(s)) return null;
  const day = cheapestOutreach(s);
  if (!day) return null;
  const captured = captureOutreachPreview(day.id);
  if (!captured.ok) return { refused: `${day.id} preview: ${captured.message}` };
  const done = confirmOutreach(captured.preview);
  return done.ok ? { booked: day.id } : { refused: `${day.id} confirm: ${done.message}` };
}

/**
 * Have a sit-down with the cheapest sponsor one can run with now, in a club loop
 * career (#1025). The sponsor and whether that step signed it, null when none can
 * run (or not a club loop career), or a refusal when the preview or confirm turned
 * down a sit-down the rules said could run: the League run reports that as a problem.
 */
export function sitDownWithCheapest(): { sponsor: SponsorId; signed: boolean } | { refused: string } | null {
  const s = getState();
  if (!clubLoopOn(s)) return null;
  const sponsor = cheapestSitDown(s);
  if (!sponsor) return null;
  const captured = captureSitDownPreview(sponsor.id);
  if (!captured.ok) return { refused: `${sponsor.id} preview: ${captured.message}` };
  const done = confirmSitDown(captured.preview);
  return done.ok ? { sponsor: sponsor.id, signed: captured.preview.signs !== null } : { refused: `${sponsor.id} confirm: ${done.message}` };
}

/** Rating points a signing must add to the whole nine before he is worth a fee. */
const MIN_GAIN = 2;

/** A private decision RNG. Never consumes or replaces the game's random stream. */
export function createPersonaManager(config: PersonaConfig, seed: number, ops: SoakOperations) {
  const rng = makeRng(seed ^ 0x534a1);
  /** The nine and a full bench of four. */
  const MATCH_DAY = 13;
  const decisions = { considered: 0, mistakes: 0 };
  let log = emptyWeekLog();
  let callThisWeek = false;
  /** The spending diary for the week. Written as decisions are made, never read by one. */
  let spending: SpendingWeek = { week: 0, cashBefore: 0, cashAfter: 0, bought: [], skipped: [] };
  const bought = (kind: SpendKind, name: string, cost: number): void => { spending.bought.push({ kind, name, cost }); };
  const skipped = (kind: SpendKind, reason: SkippedSpend['reason'], target?: string, price?: number): void => {
    spending.skipped.push({ kind, reason, ...(target === undefined ? {} : { target }), ...(price === undefined ? {} : { price }) });
  };
  const slip = (): boolean => {
    decisions.considered++;
    const bad = rng.next() < config.mistakeRate;
    if (bad) decisions.mistakes++;
    return bad;
  };
  const byRating = (a: Player, b: Player): number => overallRating(b) - overallRating(a) || a.id.localeCompare(b.id);
  const opposition = (): TeamTactics | undefined => {
    const s = getState();
    const f = ops.nextMatch ? ops.nextMatch(s) : s.league.fixtures.find(f => !f.result && (f.homeId === s.clubId || f.awayId === s.clubId));
    const club = s.league.clubs.find(c => c.id === (f?.homeId === s.clubId ? f.awayId : f?.homeId));
    return club ? rivalMatchSheet(club, playerRivalContext(s)).tactics : undefined;
  };
  const fitScore = (p: Play): number => {
    const nine = kickoffRoster(getState()).map(p => ({ name: p.name, footyIQ: p.stats?.footyIQ ?? 50 }));
    const odds = playOdds(p, playFit(p, nine).shortfall, getState().lineup.tactics.attack, opposition()?.defence ?? 'slide');
    // Strong means executable with useful contact bonuses; price only breaks close ties.
    return (1 - odds.fail) * (1 + Object.values(p.mods).reduce((a, b) => a + Math.abs(b), 0)) - p.price / 1_000_000;
  };
  const rankPlays = (plays: readonly Play[], poor = false): Play[] => [...plays].sort((a, b) =>
    (poor ? 1 : -1) * (fitScore(a) - fitScore(b)) || a.id.localeCompare(b.id));

  /** Over the cash in hand, or only over what the coach is willing to spend. */
  const shortOf = (price: number): SkippedSpend['reason'] => (price > getState().money ? 'cannot afford' : 'saving');

  /** The next cap upgrade's price, or why none is on sale. */
  function capOffer(): number | 'locked' | 'nothing left' {
    const s = getState();
    const { tier, purchasedLevel, lastPurchaseSeason } = s.capAccount;
    if (!CAP_UPGRADE_TIERS.includes(tier)) return 'locked';
    if (lastPurchaseSeason === careerActionClock(s).season) return 'nothing left';
    // Card Week's held cap cards count towards the limit of three, as they do on the game's own offer.
    if (purchasedLevel + (s.cardWeek?.hand.filter(c => c.offered.kind === 'capBoost').length ?? 0) >= 3) return 'nothing left';
    return capUpgradePrice(tier, purchasedLevel) ?? 'nothing left';
  }
  /** Cash a cap-first coach keeps back from signings and buildings while an upgrade is on sale. Staff and plays can still spend it. */
  const heldForCap = (): number => {
    const price = config.capUpgrade?.policy === 'first' ? capOffer() : 0;
    return typeof price === 'number' ? price : 0;
  };
  function upgradeCap(): void {
    if (!config.capUpgrade) return;
    const price = capOffer();
    const target = 'cap upgrade';
    if (typeof price !== 'number') return skipped('cap', price, target);
    const before = getState().money;
    if (before - price < config.capUpgrade.reserve) return skipped('cap', shortOf(price), target, price);
    const quote = captureCapUpgradePreview();
    if (!quote.ok || !confirmCapUpgrade(quote.preview).ok) return skipped('cap', 'refused', target, price);
    bought('cap', `${target} L${getState().capAccount.purchasedLevel}`, before - getState().money);
  }

  /** Build or upgrade the first thing on the coach's list that is open, wanted and within the reserve. */
  function build(missed: boolean): void {
    // Neglect deliberately leaves facilities as they are; the API has no upkeep toggle.
    if (config.facilities.policy === 'none' || config.facilities.policy === 'neglect') return skipped('building', 'never buys');
    if (missed) return skipped('building', 'missed');
    // Cash explains a week with nothing built whenever something open was in reach of more of it;
    // locked, no room and hill not full only when nothing else was left to buy.
    let held: Omit<SkippedSpend, 'kind'> | null = null;
    let short: Omit<SkippedSpend, 'kind'> | null = null;
    // One of everything first, then the lowest level up; the list's order settles ties.
    const levelOf = (id: FacilityDefId): number => getState().facilities.find(f => f.defId === id)?.level ?? 0;
    const targets = [...config.facilities.builds].sort((a, b) => levelOf(a) - levelOf(b));
    for (const id of targets) {
      const s = getState();
      const def = FACILITY_CATALOG[id];
      const built = s.facilities.find(f => f.defId === id);
      if (built && (config.facilities.policy !== 'invest' || built.level >= 3)) continue;
      const level = built ? (built.level + 1) as 2 | 3 : 1;
      const target = built ? `${def.name} L${level}` : def.name;
      if (!built && !isFacilityOpen(s, id)) { held ??= { reason: 'locked', target }; continue; }
      if (id === 'grandstand') {
        // Same sold-out gate trigger as the existing soak manager, supplied in the weekly net budget.
        const home = ops.nextMatch ? ops.nextMatch(s, true) : s.league.fixtures.find(f => f.homeId === s.clubId && !f.result);
        if (!home || !homeGate(s, home).soldOut) { held ??= { reason: 'hill not full', target }; continue; }
      }
      const price = buildPrice(s, def, level);
      if (s.money - price < config.facilities.reserve + heldForCap()) { short ??= { reason: shortOf(price), target, price }; continue; }
      if (!(built ? upgradeFacility(built.id) : ops.buildFirstFree(id))) { held ??= { reason: built ? 'refused' : 'no room', target }; continue; }
      log.facilities.push(built ? `upgraded ${def.name} to L${level}` : `built ${def.name}`);
      return bought('building', target, s.money - getState().money);
    }
    const why = short ?? held ?? { reason: 'nothing left' as const };
    skipped('building', why.reason, why.target, why.price);
  }

  /** Effective rating the club's best nine would gain, each man in his slot, with everyone fit. */
  function gainToNine(squad: readonly Player[]): (p: Player) => number {
    const fit = (p: Player): Player => ({ ...p, injuredWeeks: 0, suspendedWeeks: 0 });
    const strength = (men: readonly Player[]): number => {
      const byId = new Map(men.map(p => [p.id, p]));
      return autoPick(men).starters.reduce((n, id, slot) => n + (id ? effectiveRating(byId.get(id)!, LINEUP_SLOTS[slot]!) : 0), 0);
    };
    const club = squad.map(fit);
    const now = strength(club);
    return p => strength([...club, fit(p)]) - now;
  }

  function recruit(missed: boolean): SigningTally {
    const out: SigningTally = { count: 0, fees: 0, overall: 0 };
    if (missed) { skipped('signing', 'missed'); return out; }
    if (config.recruits.renewStars) {
      for (const p of [...getState().squad].sort(byRating).slice(0, ON_FIELD)) {
        const s = getState();
        const view = contractActionView(s, p);
        if (view.contractWeeks <= 4 && !view.deal?.renewal) renewEarly(s, p.id);
      }
    }
    let held: Omit<SkippedSpend, 'kind'> | null = null;
    // One star a week, or enough affordable players to reach the shallow squad floor.
    for (let n = 0; n < SQUAD_CAP; n++) {
      const s = getState();
      if (s.squad.length >= SQUAD_CAP) { held = { reason: 'squad full' }; break; }
      const cover = s.squad.filter(isFieldable).length < MATCH_DAY;
      const short = s.squad.length < config.recruits.floor || cover;
      const reserve = cover ? config.recruits.coverReserve ?? config.recruits.reserve + heldForCap() : config.recruits.reserve + heldForCap();
      if (!short && !['improve', 'stars'].includes(config.recruits.policy)) { held = { reason: 'enough players' }; break; }
      const pool = discoveredFreeAgents(s).filter(p => !p.junior && isFieldable(p));
      let wanted = pool.sort(config.recruits.policy === 'minimum' ? (a, b) => a.wage - b.wage || byRating(a, b) : byRating);
      if (config.recruits.policy === 'improve') {
        // The man who lifts the nine most, in his position. Short of numbers, then the cheapest cover.
        const gain = gainToNine(s.squad);
        const worth = new Map(pool.map(p => [p.id, gain(p)]));
        const starts = (p: Player): number => (worth.get(p.id)! >= MIN_GAIN ? worth.get(p.id)! : 0);
        wanted = pool.filter(p => short || starts(p) > 0)
          .sort((a, b) => starts(b) - starts(a) || signingFee(s, a) - signingFee(s, b) || byRating(a, b));
      }
      const underCap = wanted.filter(p => capRoomFor(s.squad, s.capAccount, s.season, salaryDemand(p)));
      const p = underCap.find(p => s.money - signingFee(s, p) >= reserve);
      if (!p) {
        const first = underCap[0] ?? wanted[0];
        held = !first ? { reason: 'no better player' }
          : { reason: underCap.length ? shortOf(signingFee(s, first)) : 'over the cap', target: first.name, price: signingFee(s, first) };
        break;
      }
      const before = s.money;
      if (!signPlayer(s, p.id).ok) { held = { reason: 'refused', target: p.name }; break; }
      const fee = before - getState().money;
      out.count++; out.fees += fee; out.overall += overallRating(p);
      log.signings.push(`${p.name} ${Math.round(overallRating(p))} ${fmtMoney(fee)}`);
      bought('signing', p.name, fee);
      if (!short || config.recruits.policy === 'stars') break;
    }
    if (!out.count && held) skipped('signing', held.reason, held.target, held.price);
    return out;
  }

  function weekly(): SigningTally {
    log = emptyWeekLog();
    callThisWeek = false;
    spending = { week: getState().week, cashBefore: getState().money, cashAfter: 0, bought: [], skipped: [] };
    for (const ev of [...getState().eventDeck.pending]) {
      const state = getState();
      const card = cardById(ev.cardId);
      if (!card || !eventAvailable(state, ev)) continue;
      const available = card.choices.map((c, i) => ({ c, i })).filter(({ c }) => !eventChoiceProblem(state, ev, c.effects));
      if (available.length === 0) continue;
      const mistake = slip();
      if (mistake && config.events !== 'random') continue; // newcomer mistakes are inaction
      const choice = config.events === 'random' ? rng.pick(available).i
        : config.events === 'first' ? available[0]!.i : available.map(({ c, i }) => ({ i, value: c.effects.reduce((n, e) => n + effectValue(e), 0) }))
          .sort((a, b) => b.value - a.value || a.i - b.i)[0]!.i;
      if (chooseEvent(ev.id, choice)) log.events.push(`${card.id}: ${card.choices[choice]!.label}`);
    }
    if (!slip() || config.training === 'random') {
      const best = [...getState().squad].sort(byRating).slice(0, ON_FIELD);
      setTrainingFocus(config.training === 'weakest' ? weakestStat(best)
        : config.training === 'random' ? rng.pick(TRAINING_FOCI.filter(f => f !== 'balanced')) : 'balanced');
    }
    log.focus = getState().training?.focus ?? 'balanced';
    // Both slips roll before either job runs, in a fixed order, so the order of the jobs costs no dice.
    const buildMissed = slip();
    const signingMissed = slip() && config.recruits.policy !== 'stars';
    upgradeCap();
    // A coach out to improve the side, and short of a match-day squad, gets first use of the cash for players.
    const shortHanded = config.recruits.policy === 'improve' && getState().squad.filter(isFieldable).length < MATCH_DAY;
    if (!shortHanded) build(buildMissed);
    const out = recruit(signingMissed);
    if (shortHanded) build(buildMissed);
    if (config.releases === 'depth' && !slip()) {
      const s = getState();
      const depth = [...s.squad].sort(byRating).slice(13);
      const worst = depth[depth.length - 1];
      if (worst && s.squad.length > 16) {
        const rating = Math.round(overallRating(worst));
        if (releasePlayer(s, worst.id).ok) log.releases.push(`${worst.name} ${rating}`);
      }
    }
    const staffMissed = slip();
    // An attack coach is hired in match preparation, which settles that reason.
    const nobodyLeft = config.attackCoach !== 'none' && !attackCoach(getState()) ? 'waits for match day' : 'nothing left';
    if (!config.staff.roles.length) skipped('staff', config.attackCoach === 'none' ? 'never buys' : nobodyLeft);
    else if (staffMissed) skipped('staff', 'missed');
    else {
      let held: Omit<SkippedSpend, 'kind'> | null = null;
      let hired = false;
      for (const role of config.staff.roles) {
        const s = getState();
        if (hasStaff(s, role)) continue;
        if (s.season === 1 && s.week < config.staff.fromWeek) { held ??= { reason: 'too early', target: role }; continue; }
        const price = STAFF_APPOINTMENT_PRICES[role]; // The one charge a hire makes: no wage bill follows.
        if (s.money - price < config.staff.reserve) { held ??= { reason: shortOf(price), target: role, price }; continue; }
        if (!hireStaff(role)) { held ??= { reason: 'refused', target: role }; continue; }
        log.staff.push(role);
        bought('staff', role, s.money - getState().money);
        hired = true;
      }
      if (!hired) { const why = held ?? { reason: nobodyLeft as SkippedSpend['reason'] }; skipped('staff', why.reason, why.target, why.price); }
    }
    // Club loop careers: the week's sit-down first (#1025), with the cheapest sponsor one
    // can run with, then the cheapest outreach day that can run (#989) on the Snags left.
    // No dice, so every other decision's rolls are untouched.
    const sitDown = sitDownWithCheapest();
    if (sitDown && 'sponsor' in sitDown) {
      log.sitDown = sitDown.sponsor;
      if (sitDown.signed) log.sponsorSigned = sitDown.sponsor;
    }
    if (sitDown && 'refused' in sitDown) log.sitDownRefused = sitDown.refused;
    const outreach = bookCheapestOutreach();
    if (outreach && 'booked' in outreach) log.outreach = outreach.booked;
    if (outreach && 'refused' in outreach) log.outreachRefused = outreach.refused;
    return out;
  }
  function prepareMatch(): void {
    callThisWeek = false;
    const s = getState();
    const squad = kickoffSquad(s);
    const away = awayPlayerIds(s);
    if (squad.filter(p => isSelectable(p, away)).length < ON_FIELD) {
      log.tactics = 'no side';
      log.calling = 'none';
      return;
    }
    const badTactics = slip();
    if (config.tactics !== 'defaults') {
      const fit = styleFit(kickoffRoster(s));
      const other = opposition();
      const bad = config.tactics === 'mismatch' || badTactics;
      const attackScore = (a: TeamTactics['attack']) => (other ? COUNTER_MATRIX[a][other.defence] * 10 : 0) + fit[a];
      const defenceScore = (d: TeamTactics['defence']) => (other ? -COUNTER_MATRIX[other.attack][d] * 10 : 0) + fit[d];
      const order = bad ? 1 : -1;
      const attack = [...ATTACK_PRESETS].sort((a, b) => order * (attackScore(a) - attackScore(b)))[0]!;
      const defence = [...DEFENCE_PRESETS].sort((a, b) => order * (defenceScore(a) - defenceScore(b)))[0]!;
      commitLineup(setTactics(autoPickKeepingPlan(squad, s.lineup, away), { attack, defence }));
      log.tactics = `${attack}/${defence}`;
    } else if (!badTactics) {
      commitLineup(setTactics(getState().lineup, DEFAULT_TACTICS));
      log.tactics = `${DEFAULT_TACTICS.attack}/${DEFAULT_TACTICS.defence}`;
    } else log.tactics = 'unchanged';
    const coachMissed = slip();
    const waiting = spending.skipped.find(x => x.kind === 'staff' && x.reason === 'waits for match day');
    if (coachMissed && waiting) waiting.reason = 'missed';
    if (!coachMissed && config.attackCoach !== 'none' && !attackCoach(getState())) {
      const ranked = rankPlays(PLAY_LIST, config.attackCoach === 'mismatch');
      const family = ranked.find(p => ATTACK_SPECIALITIES.includes(p.family) && (p.family !== 'razzle' || razzleCoachOpen(getState())))?.family;
      const s = getState();
      if (family && s.money - STAFF_APPOINTMENT_PRICES[family] >= config.staff.reserve && hireAttackCoach(family)) {
        log.staff.push(`attack coach ${family}`);
        bought('staff', `attack coach ${family}`, s.money - getState().money);
      } else if (waiting && family) Object.assign(waiting, { reason: shortOf(STAFF_APPOINTMENT_PRICES[family]), target: `attack coach ${family}`, price: STAFF_APPOINTMENT_PRICES[family] });
    }
    if (!slip() && config.setPlays !== 'none') {
      const coach = attackCoach(getState());
      const poor = config.setPlays === 'poor-fit';
      const max = config.setPlays === 'one' ? 1 : PLAYS.takeMax;
      const offers = rankPlays(PLAY_LIST.filter(p => p.family === coach?.speciality), poor);
      for (const p of offers.slice(0, max)) {
        if (getState().money - p.price >= config.facilities.reserve && buyPlay(p.id)) bought('play', p.name, p.price);
      }
      if (!(config.setPlays === 'one' && getState().lineup.plays.length)) {
        const wanted = rankPlays(ownedPlays(getState()).map(id => PLAYS_BY_ID[id]), poor).slice(0, max).map(p => p.id);
        for (const id of [...getState().lineup.plays]) if (!wanted.includes(id)) takePlay(id);
        for (const id of wanted) if (!getState().lineup.plays.includes(id)) takePlay(id);
      }
    }
    log.setPlays = [...getState().lineup.plays];
    if (config.calling === 'ai' && !slip()) callThisWeek = true;
    log.calling = callThisWeek ? 'ai' : 'none';
  }
  /** Spend points the week just awarded. The week itself only banks them while spend mode is manual. */
  function spendPoints(): void {
    const focus = getState().training?.focus ?? 'balanced';
    const squad = getState().squad.map(p => {
      if ((p.unspentPoints ?? 0) <= 0) return p;
      if (config.points.policy === 'optimal') return spendOptimal(p);
      if (config.points.policy === 'partial') return spendPartial(p, focus);
      if (config.points.policy === 'random') return spendRandom(p, config.points.hold, rng);
      return spendByFocus(p, focus);
    });
    setState({ squad });
  }
  function takeLog(): WeekLog {
    const out: WeekLog = { ...log, signings: [...log.signings], releases: [...log.releases], facilities: [...log.facilities], staff: [...log.staff], events: [...log.events], setPlays: [...log.setPlays] };
    return out;
  }
  /** The week's spending diary, once any match preparation is done. */
  function takeSpending(): SpendingWeek {
    // A hire in match preparation answers the week's earlier reason for no hire.
    const hired = spending.bought.some(b => b.kind === 'staff');
    return structuredClone({ ...spending, cashAfter: getState().money, skipped: spending.skipped.filter(x => !(hired && x.kind === 'staff')) });
  }
  return { weekly, prepareMatch, spendPoints, takeLog, takeSpending, wantsLiveCalls: () => callThisWeek, decisions };
}
