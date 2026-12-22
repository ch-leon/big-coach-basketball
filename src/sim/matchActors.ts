import type { MatchEvent, RosterEntry, TeamSheet } from './events';

export type MatchSide = Pick<TeamSheet, 'clubId' | 'roster' | 'bench'>;
type NamedActor = { playerId?: string | undefined; player?: string | undefined };

/** Resolve legacy names on the frozen side, including the bench. An explicit ID is authoritative. */
export function matchActors(sheet: MatchSide): (event: NamedActor & Pick<MatchEvent, 'teamId'>) => RosterEntry | undefined {
  const byId = new Map<string, RosterEntry>();
  const byName = new Map<string, RosterEntry | undefined>();
  for (const player of [...(sheet.roster ?? []), ...(sheet.bench ?? [])]) {
    if (player.id !== undefined) byId.set(player.id, player);
    byName.set(player.name, byName.has(player.name) ? undefined : player);
  }
  return event => {
    if (event.teamId !== sheet.clubId) return undefined;
    if (event.playerId !== undefined) return byId.get(event.playerId);
    return event.player === undefined ? undefined : byName.get(event.player);
  };
}

/**
 * Display identity for match-local tallies. The sheet can join a unique legacy
 * name to an ID. Without a sheet, keep old name-only entries separate from IDs.
 */
export function matchActorIdentity<T extends NamedActor>(event: T, resolve?: (event: T) => RosterEntry | undefined) {
  const actor = (event.playerId === undefined || event.player === undefined) ? resolve?.(event) : undefined;
  const playerId = event.playerId ?? actor?.id;
  const player = event.player ?? actor?.name;
  if (playerId === undefined && (!player || (resolve && !actor))) return undefined;
  const key = playerId === undefined ? `name:${player}` : `id:${playerId}`;
  return { player, playerId, key };
}

/** An identity reader for sim events whose side is already known. */
export function matchSideActors(sheet?: MatchSide): (event: NamedActor) => ReturnType<typeof matchActorIdentity> {
  if (!sheet) return matchActorIdentity;
  const resolve = matchActors(sheet);
  const resolveOnSide = ({ player, playerId }: NamedActor) => resolve({ teamId: sheet.clubId, player, playerId });
  return event => matchActorIdentity(event, resolveOnSide);
}
