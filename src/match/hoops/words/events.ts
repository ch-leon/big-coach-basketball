// src/match/hoops/words/events.ts — the basketball weekly event cards (#38), written and
// not switched on: nothing imports this deck into the club game yet. The cards have the
// shape the club game's deck uses (src/data/events.ts), so switching them on is a matter of
// handing them to it. Only types come from there. Pure data: no Phaser, no store, no dice.
//
// How they are written and what the test holds them to: docs/specs/basketball-event-cards.md.
import type { EventCardDef } from '../../../data/events';
import { PLAYER_EVENTS } from './eventsPlayers';
import { STADIUM_EVENTS } from './eventsStadium';
import { TOWN_EVENTS } from './eventsTown';

/** Every basketball card. Ids start with "hoops" so none can meet a club card's id in a save. */
export const HOOPS_EVENT_CARDS: readonly EventCardDef[] = [...STADIUM_EVENTS, ...PLAYER_EVENTS, ...TOWN_EVENTS];
