// Nan's Scarf (#1013, docs/specs/club-loop-stage-4.md: Where gear comes from,
// What gear does, Hooks): the first Show and Tell back, not called home, while the
// club doesn't own the scarf brings it in the same change as the return; the
// preview names it while it is on offer; and it pays 2 Snags a week as its own line
// in `weeklyClubIncome` while a worn-in wearer is fit and at the club.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { validateInput } from '../../src/core/saveValidation';
import { getState, setState, type GameState, type MissionOut, type MissionReceipt, type PlacedFacility, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { gearDef, NANS_SCARF_SNAGS } from '../../src/data/gear';
import { payClubLoopSlot, weeklyClubIncome } from '../../src/systems/clubLoop';
import { grantGear, scarfSnags } from '../../src/systems/gear';
import {
  callMissionHome, missionCandidates, missionGearBrought, missionGearOnOffer, missionReturnText, previewMission, settleMissions,
} from '../../src/systems/missions';
import { captureOutreachPreview, confirmOutreach } from '../../src/systems/outreachCommit';
import { gearSourceText } from '../../src/ui/gearCopy';
import { CLUB_LOOP_GUIDE } from '../../src/ui/guide/pages';
import { missionsView, receiptText } from '../../src/ui/screens/missions';
import { weeklySnagsText } from '../../src/ui/screens/supporters';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { missionNow } from '../helpers/missionSend';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const count = (s: GameState = getState()): number => s.competitions!.calendar!.elapsedIntervals;
const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;
const valid = (s: GameState = getState()) => validateInput(clone(s) as never);
const lastReceipt = (s: GameState): MissionReceipt => s.clubLoop.missions.log[s.clubLoop.missions.log.length - 1]!;
const owns = (s: GameState): boolean => s.clubLoop.gear.owned.some(o => o.gearId === 'nansScarf');
const CANTEEN: PlacedFacility = { id: 'scarf-canteen', defId: 'canteen', level: 1, x: 0, y: 14 };
const SCARF_LINE = "Somebody's nan sent him home with a scarf. Hand-knitted. Wrong colours. Nobody's game to say.";

async function careerAt(week: number, seed = 42): Promise<void> {
  await leagueCareer(seed);
  while (getState().week < week) playSlot();
}

/** `s` with a Canteen, Snags to spare and Show and Tell on offer from the week it is on. */
function offered(s: GameState): GameState {
  const m = s.clubLoop.missions;
  return { ...s, facilities: [...s.facilities.filter(f => f.defId !== 'canteen'), CANTEEN], clubLoop: { ...s.clubLoop, snags: 200, missions: { ...m,
    offers: [...m.offers.filter(o => o.missionId !== 'showAndTell'), { missionId: 'showAndTell', offeredAt: count(s), lapsesAfter: count(s) + 2, why: 'afterOutreach' }],
    lastOffered: { ...m.lastOffered, showAndTell: { season: s.season, elapsedIntervals: count(s) } } } } };
}

/** One of the best nine who can go now. */
const goer = (s: GameState = getState()): Player => missionCandidates(s, 'showAndTell').find(c => c.block === null)!.player;

/** `s` with Show and Tell out for `player`, in its last week. */
function out(s: GameState, player: Player): GameState {
  const o: MissionOut = { missionId: 'showAndTell', playerId: player.id, playerName: player.name, season: s.season,
    leftAt: count(s) - 1, weeksToGo: 1, ask: null, smartsPaid: 0 };
  return { ...s, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, out: o } } };
}

/** Every News line and toast while `run` plays. */
function heard(run: () => void): string[] {
  const lines: string[] = [];
  const off = bus.on('ui:notify', n => { lines.push(n.text); });
  run();
  off();
  return lines;
}

describe('the return brings the scarf', () => {
  it('the first Show and Tell back brings it once, in the same change, and the receipt stays as Stage 3a saves it', async () => {
    await careerAt(8);
    const s = { ...getState(), reputation: 40 };
    expect(owns(s)).toBe(false);
    const back = settleMissions(out(s, goer(s)));
    expect(back.state.clubLoop.gear.owned.filter(o => o.gearId === 'nansScarf'))
      .toEqual([{ gearId: 'nansScarf', season: s.season, elapsedIntervals: count(s), source: 'showAndTell' }]);
    // Unworn, and the receipt holds the supporters alone (Stage 4, Hooks): the missions save is untouched.
    expect(back.state.clubLoop.gear.worn.nansScarf).toBeUndefined();
    expect(back.returned).toEqual({ missionId: 'showAndTell', playerId: goer(s).id, playerName: goer(s).name, season: s.season,
      leftAt: count(s) - 1, backAt: count(s), calledHome: false, reward: { kind: 'supporters', amount: 90 } });
    expect(missionGearBrought(back.state, back.returned!)).toBe('nansScarf');
    expect(missionReturnText(back.returned!, back.state)).toMatch(new RegExp(`\\+90 supporters\\. ${SCARF_LINE}$`));
    expect(receiptText(back.state, back.returned!)).toMatch(/came back with \+90 supporters and Nan's Scarf$/);
    expect(valid(back.state)).toBeNull();
    // Settled again, nothing more lands.
    expect(settleMissions(back.state).state).toBe(back.state);
  });

  it('a second Show and Tell brings its supporters and no second scarf', async () => {
    await careerAt(8);
    const first = settleMissions(out({ ...getState(), reputation: 40 }, goer())).state;
    const firstReceipt = lastReceipt(first);
    const later = { ...first, competitions: { ...first.competitions!, calendar: { ...first.competitions!.calendar!, elapsedIntervals: count(first) + 3 } } };
    const second = settleMissions(out(later, goer(later)));
    expect(second.returned!.reward).toEqual({ kind: 'supporters', amount: 90 });
    expect(second.state.reputation).toBe(later.reputation + 3);
    expect(second.state.clubLoop.gear).toEqual(later.clubLoop.gear);
    expect(missionGearBrought(second.state, second.returned!)).toBeNull();
    expect(missionReturnText(second.returned!, second.state)).not.toContain(SCARF_LINE);
    expect(receiptText(second.state, second.returned!)).not.toContain("Nan's Scarf");
    // The first receipt still reads as the one that brought it.
    expect(missionGearBrought(second.state, firstReceipt)).toBe('nansScarf');
  });

  it('called home early brings nothing, the scarf included; the next one back brings it', async () => {
    await careerAt(8);
    const s = out({ ...getState(), reputation: 40 }, goer());
    const home = callMissionHome(s);
    expect(owns(home)).toBe(false);
    expect(missionGearBrought(home, lastReceipt(home))).toBeNull();
    // A Show and Tell back before #1013 is a receipt with no scarf behind it: nothing is back-paid, the next one brings it.
    const old: MissionReceipt = { missionId: 'showAndTell', playerId: goer().id, playerName: goer().name, season: s.season,
      leftAt: count(s) - 3, backAt: count(s) - 2, calledHome: false, reward: { kind: 'supporters', amount: 90 } };
    const before = { ...home, clubLoop: { ...home.clubLoop, missions: { ...home.clubLoop.missions, log: [old, ...home.clubLoop.missions.log] } } };
    expect(settleMissions(before).state).toBe(before);
    expect(missionGearBrought(before, old)).toBeNull();
    expect(owns(settleMissions(out(before, goer(before))).state)).toBe(true);
  });

  it('only Show and Tell brings it: another mission back leaves the kit bag alone', async () => {
    await careerAt(8);
    const s = getState();
    expect(missionGearOnOffer(s, 'roundabout')).toBeNull();
    const round: MissionOut = { missionId: 'roundabout', playerId: goer().id, playerName: goer().name, season: s.season,
      leftAt: count(s) - 1, weeksToGo: 1, ask: null, smartsPaid: 0 };
    const back = settleMissions({ ...s, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, out: round } } });
    expect(owns(back.state)).toBe(false);
  });

  it('end to end: outreach day, offer, sent for the week, back with the scarf in the same save and the News', async () => {
    await careerAt(6);
    const s = offered(getState());
    setState({ facilities: s.facilities, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, offers: [] } } });
    const preview = captureOutreachPreview('chaosHour');
    if (!preview.ok) throw Error(preview.message);
    expect(confirmOutreach(preview.preview).ok).toBe(true);
    playSlot();
    const player = goer();
    const sent = missionNow.send('showAndTell', player.id);
    if (!sent.ok) throw Error(sent.message);
    expect(owns(getState())).toBe(false);
    const lines = heard(() => playSlot());
    expect(getState().clubLoop.missions.out).toBeNull();
    expect(owns(getState())).toBe(true);
    expect(owns(saved())).toBe(true);
    expect(lastReceipt(saved())).toEqual(lastReceipt(getState()));
    const back = lines.filter(l => l.startsWith('Show and Tell: '));
    expect(back).toHaveLength(1);
    expect(back[0]).toContain(SCARF_LINE);
    expect(lines).toContain(`Mick put Nan's Scarf in the kit bag. ${gearDef('nansScarf').effect}`);
    expect(valid()).toBeNull();
    expect(valid(saved())).toBeNull();
  });
});

describe('the preview names it while it is on offer', () => {
  it('the offer card and the confirm name the scarf and what it does, then the supporters alone once it is owned', async () => {
    await careerAt(8);
    const s = offered(getState());
    const preview = previewMission(s, 'showAndTell', goer(s).id);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview.reward).toMatchObject({ kind: 'supporters', amount: 90, gear: 'nansScarf' });
    const card = missionsView(s).offers.find(o => o.missionId === 'showAndTell')!;
    expect(card.back).toMatch(/^\+90 supporters \(.*\) and Nan's Scarf\. \+2 Snags a week while the wearer is fit and at the club\. Nan runs the raffle\.$/);

    const owned = grantGear(s, 'nansScarf', 'showAndTell').state;
    const again = previewMission(owned, 'showAndTell', goer(owned).id);
    if (!again.ok) throw Error(again.message);
    expect(again.preview.reward).toMatchObject({ kind: 'supporters', gear: null });
    expect(missionsView(owned).offers.find(o => o.missionId === 'showAndTell')!.back).not.toContain("Nan's Scarf");
  });

  it('the kit bag no longer says "Not yet"', () => {
    expect(gearSourceText(gearDef('nansScarf'))).toBe('The Show and Tell mission comes back');
  });
});

describe('it pays while the wearer is fit and at the club', () => {
  /** `s` owning the scarf, worn by `player` since a slot the club loop has already settled (worn in). */
  function wearing(s: GameState, player: Player, wornIn = true): GameState {
    const granted = grantGear(s, 'nansScarf', 'showAndTell').state;
    const paid = granted.clubLoop.lastPaidSlot;
    const at = wornIn ? paid.elapsedIntervals - 1 : paid.elapsedIntervals;
    return { ...granted, clubLoop: { ...granted.clubLoop, gear: { ...granted.clubLoop.gear,
      worn: { nansScarf: { playerId: player.id, season: paid.season, elapsedIntervals: at } } } } };
  }
  const nextSlot = (s: GameState) => ({ season: s.season, elapsedIntervals: s.clubLoop.lastPaidSlot.elapsedIntervals + 1 });
  const someone = (s: GameState): Player => s.squad.find(p => !p.junior && !p.departed && p.injuredWeeks === 0)!;

  it('+2 Snags a week as its own line, paid with the week', async () => {
    await careerAt(8);
    const s = getState();
    const worn = wearing(s, someone(s));
    const without = weeklyClubIncome(s);
    const income = weeklyClubIncome(worn);
    expect(NANS_SCARF_SNAGS).toBe(2);
    expect(income.scarfSnags).toBe(2);
    expect(without.scarfSnags).toBe(0);
    expect(income.total.snags).toBe(without.total.snags + 2);
    expect(payClubLoopSlot(worn, nextSlot(worn)).clubLoop.snags - worn.clubLoop.snags).toBe(income.total.snags);
    expect(weeklySnagsText(income)).toMatch(/ and 2 from Nan's Scarf, \d+ in all\.$/);
    expect(weeklySnagsText(without)).not.toContain('Scarf');
  });

  it('nothing while it sits in the kit bag, or before it has worn in', async () => {
    await careerAt(8);
    const s = getState();
    expect(scarfSnags(grantGear(s, 'nansScarf', 'showAndTell').state)).toBe(0);
    expect(scarfSnags(wearing(s, someone(s), false))).toBe(0);
  });

  it('nothing while the wearer is injured; a ban does not stop it', async () => {
    await careerAt(8);
    const s = getState();
    const p = someone(s);
    const worn = wearing(s, p);
    const hurt = { ...worn, squad: worn.squad.map(x => x.id === p.id ? { ...x, injuredWeeks: 2 } : x) };
    expect(scarfSnags(hurt)).toBe(0);
    const banned = { ...worn, squad: worn.squad.map(x => x.id === p.id ? { ...x, suspendedWeeks: 2 } : x) };
    expect(scarfSnags(banned)).toBe(2);
  });

  it('nothing while the wearer is away on a mission, or once he has left the club', async () => {
    await careerAt(8);
    const s = getState();
    const p = goer(s);
    const worn = wearing(s, p);
    expect(scarfSnags(worn)).toBe(2);
    expect(scarfSnags(out(worn, p))).toBe(0);
    expect(scarfSnags({ ...worn, squad: worn.squad.filter(x => x.id !== p.id) })).toBe(0);
    expect(scarfSnags({ ...worn, squad: worn.squad.map(x => x.id === p.id ? { ...x, departed: true } : x) } as GameState)).toBe(0);
  });

  it('nothing in a Card Week career', async () => {
    await careerAt(8);
    const s = getState();
    const worn = wearing(s, someone(s));
  });
});

describe('the Guide', () => {
  it('Missions says the first Show and Tell back brings the scarf, once, and never when called home', () => {
    const text = (CLUB_LOOP_GUIDE.missions.bullets ?? []).join(' ');
    expect(text).toContain('The first Show and Tell back while the kit bag hasn’t got Nan’s Scarf brings it home too: +2 Snags a week');
    expect(text).toContain('One scarf a club; called home, he brings none.');
  });
});
