// #1356. One calculation backs the preview and the fresh candidate on confirm.
import { elapsedInterval } from '../../core/season';
import type { GameState } from '../../core/state';
import { cardById } from '../../data/events';
import { canonicalLeagueJson } from '../../data/leagueCareer';
import { MINI_MISSIONS, type MiniMissionTerms } from '../../data/miniMissions';
import { overallRating } from '../../data/player';
import { commitment, publishedCap } from '../cap';
import { applyEffects, bookDecision, consumeDecision, eventAvailable, resolveEvent, type Applied } from '../events';
import { wornGear } from '../gear';
import { effectiveRating, LINEUP_SLOTS, resolveLineup } from '../lineup';
import { awayPlayerIds } from '../playerAvailability';
import { miniMissionSelection } from './offers';
import { closeMiniMission, miniMissionRoster } from './participants';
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

export function quoteMiniMission(s: GameState, eventId: string, choice: number | MiniMissionTerms = 0) {
  if (!open(s)) return refuse('closed', 'The season is closed.');
  const invitation = s.miniMissions.invitation;
  const event = s.eventDeck.pending.find(p => p.id === eventId);
  if (!invitation || invitation.terms.eventId !== eventId || !event || !eventAvailable(s, event)
    || event.expiresAt < elapsedInterval(s) || !validMiniMissions(s)) return refuse('not-offered', 'This invitation has closed.');
  const options = [invitation.terms, ...(invitation.alternatives ?? [])];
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
  booked.state = { ...after, miniMissions: { ...after.miniMissions, active: selection.run } };
  const lineup = resolveLineup(s.lineup, s.squad, awayPlayerIds(s));
  const people = terms.people.map((p, i) => {
    const before = miniMissionRoster(s, terms, i)!.find(player => player.id === p.id)!;
    const joined = after.squad.find(player => player.id === p.id)!;
    return { before, after: joined, rating: overallRating(before), gear: wornGear(s, p.id),
      ratings: LINEUP_SLOTS.map(position => effectiveRating(before, position)) };
  });
  const preview = structuredClone({
    action: 'start' as const, eventId, option, options, terms, people, dates: selection.dates,
    starters: lineup.starters, bench: lineup.bench, cost: terms.cost, balanceAfter: after.money,
    cap: publishedCap(after.capAccount), committed: commitment(after.squad, s.season), immediate: applied.news,
  });
  booked.news = [...booked.news, { text: `${MINI_MISSIONS[terms.kind].title} started.`, kind: 'info' }];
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
  const reason = 'The coach ended the mission.';
  const state = closeMiniMission(s, run, reason);
  const preview = { action: 'abandon' as const, run: structuredClone(run) };
  const booked = bookDecision({ state, money: [], news: [{ text: reason, kind: 'info' }] });
  return { ok: true as const, preview, booked };
}

export type MiniMissionPreview = Extract<ReturnType<typeof quoteMiniMission>, { ok: true }>['preview'];
export type MiniMissionAbandonPreview = Extract<ReturnType<typeof quoteMiniMissionAbandon>, { ok: true }>['preview'];
