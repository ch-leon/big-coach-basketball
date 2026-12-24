// #1356. One calculation backs the preview and the fresh candidate on confirm.
import { elapsedInterval } from '../../core/season';
import type { GameState } from '../../core/state';
import { cardById } from '../../data/events';
import { canonicalLeagueJson } from '../../data/leagueCareer';
import { MINI_MISSIONS, type MiniMissionTerms } from '../../data/miniMissions';
import { overallRating } from '../../data/player';
import { commitment, publishedCap } from '../cap';
import { applyEffects, bookDecision, consumeDecision, eventAvailable, resolveEvent, type Applied } from '../events';
import { signingFee } from '../freeagency';
import { transferCommitments } from '../playerTransfers';
import { wornGear } from '../gear';
import { effectiveRating, LINEUP_SLOTS, placeAt, resolveLineup } from '../lineup';
import { lessonPrice } from '../training';
import { awayPlayerIds } from '../playerAvailability';
import { miniMissionSelection } from './offers';
import { conditioningPrice } from './conditioning';
import { curfewCover } from './curfew';
import { miniMissionBenchSwap, miniMissionSelectionView, projectedMissionPlayers, type MiniMissionSelection } from './selection';
import { closeMiniMission, miniMissionRoster } from './participants';
import { COACH_ENDED, COACH_ENDED_ABSENT } from './progress';
import { miniMissionOpportunities } from './settle';
import { validMiniMissions } from './validation';
import { miniMissionVariant, type MiniMissionVariant } from './variants';

export type MiniMissionRefusal = { ok: false; reason: 'closed' | 'not-offered' | 'unavailable' | 'held' | 'storage' | 'stale'; message: string };
const refuse = (reason: MiniMissionRefusal['reason'], message: string): MiniMissionRefusal => ({ ok: false, reason, message });

function open(s: GameState): boolean {
  return !s.sacked && s.competitions?.leagueCareer?.phase === 'active' && s.competitions.calendar?.status === 'active';
}

/** These three replies own their existing fee, trait or suspension. Replacement
 * offers never run a paid ordinary choice as well as their own immediate effects. */
function acceptDecision(s: GameState, t: MiniMissionTerms, variant: MiniMissionVariant): Applied | null {
  const now = elapsedInterval(s);
  if (t.kind === 'rivalUnsettled' || t.kind === 'specialistCoach' || t.kind === 'missedCurfew')
    return resolveEvent(s, t.eventId, t.kind === 'missedCurfew' ? 1 : 0, now);
  const effects = variant.immediate?.(s, t) ?? [];
  const card = cardById(t.kind)!;
  const applied = applyEffects(consumeDecision(s, t.eventId), effects, {
    cardId: t.kind, eventId: t.eventId, now, reason: `event: ${card.title}`,
    subjectId: card.subject ? t.people[0]?.id : undefined,
  });
  if (t.cost) applied.money.push({ amount: -t.cost, reason: `event: ${card.title}` });
  return applied;
}

// Compare the suggested saved-seat edit against the actual paid kick-off
// forecast. A substitute already pulled into the nine needs a different cover.
function benchCover(s: GameState, side: MiniMissionSelection, id: string) {
  if (side.bench.includes(id)) return 'Already on the bench. Nobody moves.';
  const swap = miniMissionBenchSwap(s,side,id);
  const selected = 'cover' in swap ? swap.cover.id : id;
  const lineup = placeAt(s.lineup,swap.spot,selected,side.absences);
  const after = resolveLineup(lineup,side.squad,side.absences);
  const slot = side.starters.indexOf(id);
  const starter = after.starters[slot];
  if (starter && starter.id !== id) return `${starter.name} covers ${LINEUP_SLOTS[slot]}.`;
  const out = side.squad.find(p => side.bench.includes(p.id) && !after.bench.some(b => b.id === p.id));
  if (out) return `${out.name} gives up his bench place.`;
  return side.blocked ?? 'A bench place is open.';
}

export function quoteMiniMission(s: GameState, eventId: string, choice: number | MiniMissionTerms = 0) {
  if (!open(s)) return refuse('closed', 'The season is closed.');
  const invitation = s.miniMissions.invitation;
  const event = s.eventDeck.pending.find(p => p.id === eventId);
  if (!invitation || invitation.terms.eventId !== eventId || !event || !eventAvailable(s, event)
    || event.expiresAt < elapsedInterval(s) || !validMiniMissions(s)) return refuse('not-offered', 'This invitation has closed.');
  let options = [invitation.terms, ...(invitation.alternatives ?? [])];
  const t = invitation.terms;
  // Rival training or a new Scout Office can change a price while the card
  // waits. Reprice only this quote, leaving the two ordinary replies alone.
  if (t.kind === 'rivalUnsettled') {
    const recruit = miniMissionRoster(s,t,0)!.find(p => p.id === t.people[0].id)!;
    const cost = signingFee(s,recruit);
    if (cost !== event.fee) {
      options = options.map(o => ({...o,cost}));
      const pending = s.eventDeck.pending.map(e => e === event ? {...e,fee:cost} : e);
      s = {...s,eventDeck:{...s.eventDeck,pending}};
    }
    if (typeof choice !== 'number') choice = {...choice,cost};
  }
  // A departure can remove an earlier option. Confirm follows the frozen
  // people and terms even when somebody else now occupies the old index.
  const key = typeof choice === 'number' ? null : canonicalLeagueJson(choice);
  const option = typeof choice === 'number' ? choice : options.findIndex(t => canonicalLeagueJson(t) === key);
  const terms = options[option];
  const variant = miniMissionVariant(invitation.terms.kind);
  if (!terms || !variant) return refuse('unavailable', 'This choice is unavailable.');
  const selection = miniMissionSelection(s, terms, variant, s.week);
  if (typeof selection === 'string') return refuse('unavailable', selection);
  const applied = acceptDecision(s, terms, variant);
  if (!applied || applied.failed) return refuse('unavailable', applied?.failed ?? 'The decision has changed.');
  const booked = bookDecision(applied);
  const after = booked.state;
  if (s.money - after.money !== terms.cost) return refuse('unavailable', 'The price has changed.');
  const paidSide = terms.kind === 'specialistCoach' ? miniMissionSelectionView(after,selection.run) : undefined;
  const {away,squad} = paidSide ? {away:paidSide.absences,squad:paidSide.squad}
    : terms.kind === 'missedCurfew' ? projectedMissionPlayers(s,'league') : {away:awayPlayerIds(s),squad:s.squad};
  const lineup = resolveLineup(s.lineup,squad,away);
  const cover = terms.kind === 'missedCurfew'
    ? curfewCover(squad.find(p => p.id === terms.people[0].id)!,lineup,
      resolveLineup(s.lineup,squad,new Set([...away,terms.people[0].id]))) : undefined;
  if (cover) {
    if (!applied.mouthguardUsed && applied.banned?.weeks !== 1) return refuse('unavailable', 'The stand-down has changed.');
    selection.run.curfew = {incidentId:eventId,ruling:applied.mouthguardUsed ? 'mouthguard' : 'ban',slot:cover.slot};
  }
  booked.state = { ...after, miniMissions: { ...after.miniMissions, active: selection.run } };
  const people = terms.people.map((p, i) => {
    const before = miniMissionRoster(s, terms, i)!.find(player => player.id === p.id)!;
    const joined = after.squad.find(player => player.id === p.id)!;
    return { before, after: joined, rating: overallRating(before), gear: wornGear(s, p.id),
      ratings: LINEUP_SLOTS.map(position => effectiveRating(before, position)) };
  });
  const preview = structuredClone({
    ...(cover ? {cover,curfew:selection.run.curfew} : {}),
    ...(terms.kind === 'rivalUnsettled' ? { transfer:transferCommitments(s,s.clubId,people[0].before)
      .map(row => ({...row,before:commitment(s.squad,row.season)})) } : {}),
    ...(paidSide ? {conditioning:{...conditioningPrice(s,people[0].before,people[0].after),
      cover:benchCover(after,paidSide,people[0].after.id)}} : {}),
    ...(terms.kind === 'veteranMentor' ? { lesson:lessonPrice(s,people[1].before) } : {}),
    action: 'start' as const, eventId, option, options, terms, people, dates: selection.dates,
    starters: lineup.starters, bench: lineup.bench, cost: terms.cost, balanceAfter: after.money,
    cap: publishedCap(after.capAccount), committed: commitment(after.squad, s.season), immediate: applied.news,
  });
  booked.news = [...booked.news, { text: `${MINI_MISSIONS[terms.kind].title} started.`, kind: 'info', miniMissionKey: terms.runKey }];
  return { ok: true as const, preview, booked };
}

export function previewMiniMission(s: GameState, eventId: string, option = 0) {
  const result = quoteMiniMission(s, eventId, option);
  return result.ok ? { ok: true as const, preview: result.preview } : result;
}

export function quoteMiniMissionAbandon(s: GameState, runKey: string) {
  if (!open(s)) return refuse('closed', 'The season is closed.');
  const run = s.miniMissions.active;
  if (!run || run.terms.runKey !== runKey) return refuse('not-offered', 'This mission has already ended.');
  const reason = run.terms.kind === 'unhappyTalk'
    && miniMissionOpportunities(s, run) < MINI_MISSIONS[run.terms.kind].goals.length - run.won ? COACH_ENDED_ABSENT : COACH_ENDED;
  const state = closeMiniMission(s, run, reason);
  const preview = { action: 'abandon' as const, run: structuredClone(run) };
  const booked = bookDecision({ state, money: [], news: [{ text: reason, kind: 'info', miniMissionKey: runKey }] });
  return { ok: true as const, preview, booked };
}

export type MiniMissionPreview = Extract<ReturnType<typeof quoteMiniMission>, { ok: true }>['preview'];
export type MiniMissionAbandonPreview = Extract<ReturnType<typeof quoteMiniMissionAbandon>, { ok: true }>['preview'];
