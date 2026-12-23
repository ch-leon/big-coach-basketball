import { expect, it } from 'vitest';
import { importSave } from '../../src/core/save';
import type { GameState, OfferedCard } from '../../src/core/state';
import { CARD_WEEK } from '../../src/data/cards';
import { PLAY_IDS, PLAYS_BY_ID } from '../../src/data/plays';
import { deckCards, deckVersion, drawWeights } from '../../src/data/rogueliteDeck';
import { PLAYS } from '../../src/match/league/plays';
import { cardOfferView, drawOffer, drawRogueliteOpening, plantCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { advanceStaffCardCadence, coachedPlayCandidates, supplyStaffPick } from '../../src/systems/cardWeekStaff';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { attackCoach, attackCoachWage, STAFF_APPOINTMENT_PRICES } from '../../src/systems/staff';
import { faceLines } from '../../src/ui/cardWeekPresentation';

function ok<T>(out: T | string): T {
  if (typeof out === 'string') throw new Error(out);
  return out;
}

const setup = { seed: 1191, clubName: 'Possums', roguelite: true };
async function fresh(): Promise<GameState> {
  const state = await prepareLeagueCareer(setup);
  return { ...state, reputation: PLAYS.razzleRep };
}

const specialities = ['width', 'kicking', 'razzle'] as const;
const id = (name: string) => name + 'AttackCoach';

it.each(specialities)('hires a %s coach and teaches only a legal, unclaimed play on match three', async role => {
  const state = await fresh();
  const offered = ok(plantCard(state, id(role)));
  const face = cardOfferView(offered).cards[0]!;
  const family = PLAY_IDS.filter(p => PLAYS_BY_ID[p].family === role);
  const fee = STAFF_APPOINTMENT_PRICES[role];
  const wage = attackCoachWage(state, role);
  expect(face.staff).toMatchObject({ wage, feeSaved: fee, plays: family.map(p => PLAYS_BY_ID[p].name) });
  expect(faceLines(face).some(line => line.text.includes('equip it in Lineup'))).toBe(true);
  const hire = ok(playPickCard(offered, 0)).state;
  expect(hire.money).toBe(state.money);
  expect(hire.playbook).toEqual(state.playbook);
  expect(attackCoach(hire)).toMatchObject({ speciality: role, wage });
  const save = importSave(JSON.stringify(hire));
  if (!save.ok) throw new Error(save.message);
  expect(attackCoach(save.state)).toEqual(attackCoach(hire));
  expect(importSave(JSON.stringify({ ...hire, roguelite: { ...hire.roguelite, deckVersion: 4 } })).ok).toBe(false);
  for (const other of specialities.filter(s => s !== role)) expect(typeof plantCard(hire, id(other))).toBe('string');
  const up = ok(playPickCard(ok(plantCard(save.state, id(role))), 0)).state;
  expect(attackCoach(up)).toMatchObject({ speciality: role, wage: Math.round(wage * CARD_WEEK.STAFF_WAGE_FACTOR[2]) });
  expect(up.staff).toHaveLength(1);
  const coach = attackCoach(up)!;
  const due = advanceStaffCardCadence(advanceStaffCardCadence(advanceStaffCardCadence(up.staff)));
  const ordinary: OfferedCard[] = [{ kind: 'cash', cardId: 'cashInjection' }];
  const delivered = supplyStaffPick(due, ordinary, 33, (_, m) => coachedPlayCandidates(up, m));
  const gift = delivered.cards[0]!;
  if (gift.kind !== 'setPlay') throw new Error('No coached play supplied');
  expect(family).toContain(gift.playId);
  expect(gift.staffSource).toBe('attackCoach');
  expect(delivered.staff[0]?.cardSupplyMatches).toBe(0);
  const pinned = structuredClone(up);
  pinned.cardWeek!.hand.push({ cardId: 'setPlay', level: 1, gotSeason: 1, gotWeek: 1,
    offered: { kind: 'setPlay', cardId: 'setPlay', playId: gift.playId } });
  expect(coachedPlayCandidates(pinned, coach)).toHaveLength(family.length - 1);
  const learned = { ...up, playbook: { owned: family } };
  const none = supplyStaffPick(due, ordinary, 33, (_, m) => coachedPlayCandidates(learned, m));
  expect(none.cards).toEqual(ordinary);
  expect(none.staff).toBe(due);
  expect(none.rng).toBe(33);
});

it('keeps Razzle out of founding, library and low-reputation weekly draws', async () => {
  const state = await fresh();
  const early = { ...state, reputation: PLAYS.razzleRep - 1 };
  const blocked = id('razzle');
  expect(typeof plantCard(early, blocked)).toBe('string');
  const waiting = ok(plantCard(state, blocked));
  expect(typeof playPickCard({ ...waiting, reputation: early.reputation }, 0)).toBe('string');
  expect(typeof takeCard({ ...waiting, reputation: early.reputation }, 0)).toBe('string');
  const founding = drawRogueliteOpening(state, 23, specialities.map(id));
  const faces = [...founding.pack, ...founding.library].map(c => c.cardId);
  expect(faces).toEqual(expect.arrayContaining([id('width'), id('kicking')]));
  expect(faces).not.toContain(blocked);
  const set = deckCards(deckVersion(state), 'match').filter(c => c.kind === 'staff' && typeof c.role === 'object');
  const weights = drawWeights(deckVersion(state), set)!;
  expect(set).toHaveLength(4);
  expect(set.reduce((n, def) => n + weights.get(def)!, 0)).toBeCloseTo(4);
  const missing = new Set(specialities.map(id));
  for (let seed = 1; seed <= 1200 && missing.size; seed++) {
    const draw = drawOffer({ ...state, cardWeek: { ...state.cardWeek!, rng: Math.imul(seed, 0x9e3779b1) >>> 0 } });
    for (const card of draw.offer!.cards) missing.delete(card.cardId);
  }
  expect(missing.size).toBe(0);
  const regular = await prepareLeagueCareer({ ...setup, roguelite: false, cardWeek: true });
  for (const role of specialities) expect(typeof plantCard(regular, id(role))).toBe('string');
});

it('refuses a competing appointment that was waiting when a different coach signed', async () => {
  const state = await fresh();
  const waiting = ok(plantCard(state, id('width')));
  const hire = ok(playPickCard(ok(plantCard(state, id('kicking'))), 0)).state;
  const stale = { ...hire, cardWeek: { ...hire.cardWeek!, offers: waiting.cardWeek!.offers, owed: 1 } };
  expect(cardOfferView(stale).cards[0]!.takeRefusal).toContain('attack coach');
  expect(typeof playPickCard(stale, 0)).toBe('string');
  expect(typeof takeCard(stale, 0)).toBe('string');
  expect(attackCoach(stale)).toMatchObject({ speciality: 'kicking' });
});
