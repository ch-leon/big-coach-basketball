// src/systems/promises.ts — promised minutes in play (docs/specs/basketball-club-features.md §3): what
// each league match adds to a man's record, and what the coach's minutes plan does to the promises
// made. The roles, their numbers and the judging are data/promises.ts. Pure, no dice.
import type { GameState, Lineup, Player } from '../core/state';
import type { MatchResult } from '../sim/events';
import { overallRating } from '../data/player';
import { planKeeps, PROMISES, promiseState, type Role } from '../data/promises';
import { HOOPS } from '../match/hoops/knobs';
import { matchSeconds, MINUTES, minutesToday, starterMinutes } from '../match/club/minutes';
import { coverSeats, isSelectable, type Resolved } from './lineup';

/**
 * The squad after a league match: each man who could have played it has his share of it written down.
 * A man out hurt, banned, away or hurt in the match is not judged on it, and one who fouled out is
 * counted as given what he was promised.
 */
export function afterMatchMinutes(squad: readonly Player[], sim: Pick<MatchResult, 'players' | 'injuries'>, clubId: string, away: ReadonlySet<string>): Player[] {
  const ours = new Map(sim.players.filter((b) => b.teamId === clubId && b.playerId).map((b) => [b.playerId!, b]));
  const length = sim.players.filter((b) => b.teamId === clubId).reduce((n, b) => n + b.seconds, 0) / 5;
  if (length <= 0) return [...squad];
  const hurt = new Set(sim.injuries.map((i) => i.playerId));
  return squad.map((p) => {
    if (!isSelectable(p, away) || hurt.has(p.id)) return p;
    const box = ours.get(p.id);
    const played = Math.round((box?.seconds ?? 0) / length * 100);
    const promised = PROMISES.share[p.deal?.promise ?? 'prospect'];
    const share = box && box.fouls >= HOOPS.foul.out ? Math.max(played, promised) : played;
    return { ...p, recentMinutes: [...(p.recentMinutes ?? []), Math.min(100, share)].slice(-PROMISES.window) };
  });
}

/** The seconds the plan gives each man in the side. Anyone else is given none. */
export function plannedSeconds(lineup: Lineup, today: Pick<Resolved, 'starters' | 'bench'>): Map<string, number> {
  const seats = coverSeats(today.bench, lineup.backups);
  const minutes = minutesToday(lineup, seats), whole = matchSeconds();
  const out = new Map<string, number>();
  today.starters.forEach((p, i) => { if (p) out.set(p.id, minutes[i]!); });
  seats.forEach((p, i) => { if (p) out.set(p.id, whole - minutes[i]!); });
  return out;
}

/** Those seconds as shares of the match, %. */
export const sharesOf = (seconds: ReadonlyMap<string, number>): Map<string, number> =>
  new Map([...seconds].map(([id, s]) => [id, Math.round(s / matchSeconds() * 100)]));

/** The share of the match, %, the plan gives each man in the side. Anyone else is given none. */
export const plannedShares = (lineup: Lineup, today: Pick<Resolved, 'starters' | 'bench'>): Map<string, number> => sharesOf(plannedSeconds(lineup, today));

export interface BrokenPlan { player: Player; promised: number; planned: number }

/** The promises a plan would break or is too close to for comfort, of the men who can play today. Worst first. */
export function plannedBreaks(squad: readonly Player[], shares: ReadonlyMap<string, number>, away?: ReadonlySet<string>): BrokenPlan[] {
  return squad.flatMap((player) => {
    const promise = promiseState(player), planned = shares.get(player.id) ?? 0;
    return promise && isSelectable(player, away) && !planKeeps(planned, promise.promised) ? [{ player, promised: promise.promised, planned }] : [];
  }).sort((a, b) => (b.promised - b.planned) - (a.promised - a.planned));
}

/**
 * The bench with promised men who missed the side given the seats of men promised nothing, the weakest
 * first. The starters stay as they are.
 */
export function benchWithPromised(squad: readonly Player[], lineup: Pick<Lineup, 'starters' | 'bench'>, away?: ReadonlySet<string>): string[] {
  const byId = new Map(squad.map((p) => [p.id, p]));
  const owed = (p: Player | undefined): number => (p && promiseState(p)?.promised) || 0;
  const rating = (p: Player | undefined): number => (p ? overallRating(p) : 0);
  const out = squad.filter((p) => owed(p) > 0 && isSelectable(p, away) && !lineup.starters.includes(p.id) && !lineup.bench.includes(p.id))
    .sort((a, b) => owed(b) - owed(a) || rating(b) - rating(a));
  const spare = lineup.bench.filter((id) => !owed(byId.get(id))).sort((a, b) => rating(byId.get(a)) - rating(byId.get(b)));
  const swaps = new Map(spare.slice(0, out.length).map((id, i) => [id, out[i]!.id]));
  return lineup.bench.map((id) => swaps.get(id) ?? id);
}

/** `seconds` for a pair's starter, moved as little as it takes to give both men what they were promised. The starter's comes first. */
export function keepingPromises(seconds: number, starter: Player | null | undefined, backup: Player | null | undefined): number {
  const least = (p: Player | null | undefined): number => {
    const promised = p && promiseState(p)?.promised;
    return promised ? Math.ceil((promised + PROMISES.margin) / 100 * matchSeconds() / MINUTES.step) * MINUTES.step : 0;
  };
  return Math.max(least(starter), Math.min(matchSeconds() - least(backup), seconds));
}

/** How many Starters and Rotation men the club has promised, next deals counted, `except` left out. */
export function promisedNow(squad: readonly Player[], except?: string): Record<'starter' | 'rotation', number> {
  const out = { starter: 0, rotation: 0 };
  for (const p of squad) {
    const role = p.id === except ? undefined : (p.deal?.renewal ?? p.deal)?.promise;
    if (role === 'starter' || role === 'rotation') out[role]++;
  }
  return out;
}

/** Whether the coach's present minutes have a place left for one more man in `role`. */
export function roleFits(s: Pick<GameState, 'squad' | 'lineup'>, role: Role, except?: string): boolean {
  if (!PROMISES.share[role]) return true;
  const whole = matchSeconds(), now = promisedNow(s.squad, except);
  const places = starterMinutes(s.lineup).flatMap((m) => [m, whole - m]).map((m) => Math.round(m / whole * 100));
  const room = (least: number): number => places.filter((share) => planKeeps(share, least)).length;
  // A Rotation man takes no Starter's place, however the Starters are doing.
  return (role !== 'starter' || now.starter < room(PROMISES.share.starter))
    && now.starter + now.rotation < room(PROMISES.share.rotation);
}
