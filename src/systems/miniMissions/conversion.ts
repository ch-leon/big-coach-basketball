// Make me a centre (#1360). The decision owns the transfer. Only the second
// settled start at centre changes the player, using the room he still has then.
import type { GameState, Player, Position } from '../../core/state';
import { canonicalLeagueJson } from '../../data/leagueCareer';
import type { ConversionTerms, MiniMissionDraw, MiniMissionResult, MiniMissionRun, MiniMissionSheet } from '../../data/miniMissions';
import { positionWord } from '../../data/player';
import { fmtMoney } from '../../utils/money';
import type { SignedTerm } from '../cap';
import { rivalStar, rivalStars } from '../events';
import { effectiveRating, isFieldable, LINEUP_SLOTS, resolveLineup } from '../lineup';
import { awayPlayerIds } from '../playerAvailability';
import { regularMiniMissionGames } from './facts';
import { availableGain } from './headroom';
import { miniMissionBars } from './participants';
import type { MiniMissionVariant } from './variants';

const person = ({id,name}: Player) => ({id,name});
export const CENTRE_GAINS = {strength:4,hoopsIQ:4} as const;

export function centreUpgrade(p: Pick<Player,'stats' | 'ceilings' | 'position'>) {
  const strength = availableGain(p,'strength',CENTRE_GAINS.strength);
  const hoopsIQ = availableGain(p,'hoopsIQ',CENTRE_GAINS.hoopsIQ);
  const stats = {...p.stats,strength:p.stats.strength + strength,hoopsIQ:p.stats.hoopsIQ + hoopsIQ};
  // What the Squad shows once centre is a full fit: his own rating, with nothing taken off.
  const rating = effectiveRating({position:p.position,stats},p.position);
  return {stats,strength,hoopsIQ,rating};
}

export function canLearnCentre(p: Player): p is Player & Pick<ConversionTerms,'position' | 'deal'> {
  if (p.learnedCentre || p.position !== 'PF' || !p.deal) return false;
  const gain = centreUpgrade(p);
  return gain.strength >= CENTRE_GAINS.strength && gain.hoopsIQ >= CENTRE_GAINS.hoopsIQ;
}

// A player can carry extra contract metadata. Only the signed amounts
// and dates belong to the mission quote, including a queued term.
export function conversionAgreement(deal: ConversionTerms['deal']) {
  const term = ({salary,startSeason,endSeason}: SignedTerm) => ({salary,startSeason,endSeason});
  return {...term(deal),...(deal.renewal ? {renewal:term(deal.renewal)} : {})};
}

/** A rival can train again before the player answers the decision. */
export function conversionAvailable(s: GameState, t: ConversionTerms) {
  const recruit = s.league.clubs.find(c => c.id === t.rivalId)?.squad?.find(p => p.id === t.people[0].id);
  return !!recruit && recruit.position === t.position && canLearnCentre(recruit)
    && canonicalLeagueJson(conversionAgreement(recruit.deal)) === canonicalLeagueJson(t.deal);
}

/** A power forward or a centre knows the job well enough to teach it. */
export const teachesCentre = (position: Position) => position === 'PF' || position === 'C';

function teachers(s: GameState) {
  const side = resolveLineup(s.lineup,s.squad,awayPlayerIds(s));
  const centre = side.starters[LINEUP_SLOTS.indexOf('C')];
  return side.starters.filter((p): p is Player => !!p && !p.departed && !p.junior
    && teachesCentre(p.position) && isFieldable(p))
    .sort((a,b) => Number(b === centre) - Number(a === centre));
}

export function centreGainText(player: Pick<Player,'stats' | 'ceilings' | 'position'>) {
  const gain = centreUpgrade(player);
  return `+${+gain.strength.toFixed(2)} Strength · +${+gain.hoopsIQ.toFixed(2)} Hoops IQ`;
}

export const conversion: MiniMissionVariant = {
  statGains:CENTRE_GAINS,
  options(s,base) {
    const choices: ConversionTerms[] = [];
    const starters = teachers(s);
    for (const {player,club,fee} of rivalStars(s)) {
      if (!isFieldable(player) || !canLearnCentre(player)) continue;
      for (const teacher of starters) choices.push({...base,kind:'rivalUnsettled',people:[person(player),person(teacher)],
        rivalId:club.id, cost:fee, position:player.position, deal:conversionAgreement(player.deal)});
    }
    return choices;
  },
  problem(s,t) {
    if ((t.kind !== 'rivalUnsettled')) return 'This signing is no longer available.';
    const recruit = s.league.clubs.find(c => c.id === t.rivalId)?.squad?.find(p => p.id === t.people[0].id);
    if (!recruit || recruit.position !== t.position || !canLearnCentre(recruit)) return 'The recruit no longer has room for both gains.';
    if (canonicalLeagueJson(conversionAgreement(recruit.deal)) !== canonicalLeagueJson(t.deal)) return 'The player’s agreement has changed.';
    return teachers(s).some(p => p.id === t.people[1].id) ? null : 'Choose a fit big man in your starting five.';
  },
  reward(s,t) {
    if (t.kind !== 'rivalUnsettled') return '';
    const p = s.squad.find(p => p.id === t.people[0].id)
      ?? s.league.clubs.find(c => c.id === t.rivalId)?.squad?.find(p => p.id === t.people[0].id);
    return p ? `Full fit at centre · ${centreGainText(p)}. At today’s ratings, centre ${effectiveRating(p,'C')} → ${centreUpgrade(p).rating}. Still a ${positionWord(p.position)}.` : '';
  },
};

/** The draw precedes rival development. Check the same man on the finished
 * shortlist before publishing the price. Never substitute another subject,
 * spend a draw on an invisible offer, or reprice a published ordinary reply. */
export function publishConversion(s: GameState, draw: MiniMissionDraw) {
  const invitation = draw.invitation;
  const t = invitation?.terms;
  if (!invitation || t?.kind !== 'rivalUnsettled') return {state:s,draw};
  const star = rivalStar(s,s.league.clubs.find(c => c.id === t.rivalId));
  if (!star || star.player.id !== t.people[0].id || !conversionAvailable(s,t) || !isFieldable(star.player)) return {state:s,draw:undefined};
  const cost = star.fee;
  const pending = s.eventDeck.pending.map(e => e.id !== t.eventId ? e : {...e,fee:cost,
    vars:{...e.vars,fee:fmtMoney(cost),ovr:String(effectiveRating(star.player,t.position))}});
  const state = {...s,eventDeck:{...s.eventDeck,pending}};
  const alternatives = invitation.alternatives?.map(option => ({...option,cost}));
  return {state,draw:{...draw,invitation:{...invitation,terms:{...t,cost},...(alternatives ? {alternatives} : {})}}};
}

export function learnCentre(s: GameState, result: MiniMissionResult): GameState {
  const t = result.terms;
  if (result.phase !== 'complete' || t.kind !== 'rivalUnsettled') return s;
  const p = s.squad.find(player => player.id === t.people[0].id);
  if (!p || p.learnedCentre) return s;
  const {stats,rating} = centreUpgrade(p);
  const before = miniMissionBars(p);
  const learnedCentre = {runKey:t.runKey,season:s.season,week:s.week,teacher:t.people[1],rivalId:t.rivalId,before};
  const reason = `${t.people[0].name} learned centre from ${t.people[1].name}. Full fit · ${effectiveRating(p,'C')} → ${rating} · ${centreGainText(p)}.`;
  return {...s,squad:s.squad.map(player => player === p ? {...player,stats,learnedCentre} : player),
    miniMissions:{...s.miniMissions,results:s.miniMissions.results.map(r => r === result ? {...r,reason} : r)}};
}

/** Only a newly settled, played League fixture can leave this note. Stop
 * following the player at the end of the signing spell or an abandoned run. */
export function markFormerClubStart(s: GameState, sheet: MiniMissionSheet) {
  const m = s.miniMissions;
  if (![m.active,...m.results].some(r => r?.terms.kind === 'rivalUnsettled' && !r.firstAgainst && r.phase !== 'ended')) return m;
  const {competitionId,fixtureId} = sheet;
  const game = regularMiniMissionGames(s).find(f => f.id === fixtureId && f.competitionId === competitionId);
  if (!game) return m;
  const rivalId = game.homeId === s.clubId ? game.awayId : game.homeId;
  function mark<T extends MiniMissionRun | MiniMissionResult>(story: T): T {
    const t = story.terms;
    if (story.phase === 'ended' || story.firstAgainst || t.kind !== 'rivalUnsettled'
      || t.rivalId !== rivalId || !sheet.starters.includes(t.people[0].id)) return story;
    const start = t.season === s.season ? s.competitions!.leagueCareer!.accepted!.startInterval
      : s.history.find(h => h.season === t.season)?.league?.startInterval;
    const spell = s.squad.find(p => p.id === t.people[0].id)?.clubHistory?.spells.slice(-1)[0];
    if (!spell || spell.end || start === undefined || spell.start.season !== t.season
      || spell.start.week !== story.acceptedAt - start + 1 || spell.arrival !== 'transfer') return story;
    return {...story,firstAgainst:{season:s.season,week:s.week,fixtureId,competitionId}};
  }
  return {...m,active:m.active && mark(m.active),results:m.results.map(mark)};
}

export function formerClubStart(s: GameState, story: MiniMissionRun | MiniMissionResult) {
  const {firstAgainst,terms} = story;
  if (!firstAgainst || terms.kind !== 'rivalUnsettled') return;
  const club = s.league.clubs.find(c => c.id === terms.rivalId)?.name;
  return `First League start against his old club · ${club} · S${firstAgainst.season} Week ${firstAgainst.week}`;
}
