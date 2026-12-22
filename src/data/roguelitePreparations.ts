import type { PreparationCardDef } from './cards';

export const PREPARATION = {
  chaseSquad: { speed: 4, fatigue: 5 },
  heavyRotation: { bench: 3, prop: -2, minimum: 2 },
  safeHands: { handling: 5, speed: -3 },
  pinThemBack: { kicking: 5, handling: -2 },
  slideTogether: { footyIQ: 3, strength: -2 },
  shortSideSession: { footyIQ: 3, stamina: -2 },
} as const;

export type PreparationId = keyof typeof PREPARATION;

export interface Preparation {
  season: number;
  cardId: PreparationId;
  /** Names locked at staging. For Heavy Rotation the prop comes first. */
  playerIds: string[];
}

const preparation = { kind: 'preparation', type: 'Preparation', family: 'Matchday', tier: 'common', weight: 3 } as const;

export const PREPARATIONS = [
  { ...preparation, id: 'chaseSquad', title: 'Chase Squad',
    effect: 'Both starting wingers get +4 speed this game and 5 extra fatigue after starting.' },
  { ...preparation, id: 'heavyRotation', title: 'Heavy Rotation',
    effect: 'Named subs get +3 stamina on the bench. Starting prop loses 2 stamina. Needs two fit subs.' },
  { ...preparation, id: 'safeHands', title: 'Safe Hands',
    effect: 'Protect possession. Your starting fullback gets +5 handling and −3 speed.' },
  { ...preparation, id: 'pinThemBack', title: 'Pin Them Back',
    effect: 'Assign a starting goal-kicker for +5 kicking and −2 handling.' },
  { ...preparation, id: 'slideTogether', title: 'Slide Together',
    effect: 'Slide defence gives starting centres and wingers +3 Footy IQ and −2 strength.' },
  { ...preparation, id: 'shortSideSession', title: 'Short-Side Session',
    effect: 'Equip Short-side raid. Starting halfback and hooker get +3 Footy IQ and −2 stamina. You still have to pull it off.' },
] as const satisfies readonly PreparationCardDef[];

export function isPreparation(value: unknown): value is Preparation {
  if (!value || typeof value !== 'object') return false;
  const { cardId, season, playerIds } = value as Partial<Preparation>;
  if (!Number.isInteger(season) || !season || season < 1 || !Array.isArray(playerIds)
    || !playerIds.every(id => typeof id === 'string' && id.length) || new Set(playerIds).size !== playerIds.length) return false;
  switch (cardId) {
    case 'chaseSquad': case 'shortSideSession': return playerIds.length === 2;
    case 'heavyRotation': return playerIds.length >= 1 + PREPARATION.heavyRotation.minimum && playerIds.length <= 5;
    case 'safeHands': case 'pinThemBack': return playerIds.length === 1;
    case 'slideTogether': return playerIds.length === 3;
    default: return false;
  }
}

export function samePreparation(saved: Preparation, pending?: Preparation): boolean {
  return !!pending && pending.season === saved.season && pending.cardId === saved.cardId
    && saved.playerIds.length === pending.playerIds.length && saved.playerIds.every((id, i) => id === pending.playerIds[i]);
}
