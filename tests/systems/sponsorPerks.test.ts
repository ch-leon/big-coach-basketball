// Sponsor perks inside the club loop (#1021, docs/specs/club-loop-stage-3b-sponsors.md,
// Perks) on a saved week-6 League career: each perk is read by the calculation its rule
// already uses, so the preview, the confirm and the payout agree; a perk stops when its
// sponsor falls outside the sign spaces and comes back with space; a Card Week career and
// a career with no sponsors behave as before; and nothing the match engine reads moves.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState, newCardWeek, type GameState, type PlacedFacility } from '../../src/core/state';
import { clearHeldWeek, clearTickHooks } from '../../src/core/time';
import { DRILLS, drillDef } from '../../src/data/drills';
import { OUTREACH_DAYS, SUPPORTERS_TOP } from '../../src/data/outreach';
import { SPONSOR_IDS, type SponsorId } from '../../src/data/sponsors';
import { payClubLoopSlot, weeklyClubIncome } from '../../src/systems/clubLoop';
import { captureDrillPreview, confirmDrill } from '../../src/systems/drillCommit';
import { canAfford, drillCandidates, drillClub, drillCost, drillPriceView, previewDrill } from '../../src/systems/drills';
import { outreachGain, previewOutreach } from '../../src/systems/outreach';
import { captureOutreachPreview, confirmOutreach } from '../../src/systems/outreachCommit';
import { sponsorDrillPrices, sponsorOutreachSupporters, sponsorPerkOn, sponsorSigned, sponsorWeekly } from '../../src/systems/sponsors';
import { supporterCount } from '../../src/systems/supporters';

const fixture = readFileSync(new URL('../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');
const building = (defId: PlacedFacility['defId'], level: 1 | 2 | 3 = 1, i = 0): PlacedFacility => ({ id: `perk-${defId}`, defId, level, x: i * 4, y: 14 });
const board = (level: 1 | 2 | 3): PlacedFacility => building('sponsorBoard', level, 3);
/** Reputation for a head count: 300 + 30 a point. */
const repFor = (count: number): number => (count - 300) / 30;

interface Setup { signed?: SponsorId[]; boardLevel?: 0 | 1 | 2 | 3; extra?: (s: GameState) => Partial<GameState> }

/**
 * A saved week-6 League career (1,200 supporters) with a Paddock and a Physio Centre,
 * 20 of each currency, the sponsors signed and the Sponsor Board at the level given.
 */
function setup({ signed = [], boardLevel = 1, extra = () => ({}) }: Setup = {}): void {
  const bytes = new Map<string, string>();
  const store = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  const result = installImportedSave(fixture, 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const installed: GameState = {
    ...s,
    facilities: [building('trainingPaddock', 1, 0), building('physioCentre', 1, 1), building('canteen', 1, 2), ...(boardLevel ? [board(boardLevel)] : [])],
    clubLoop: { ...s.clubLoop, electrolytes: 20, smarts: 20, snags: 200, sponsors: { ...s.clubLoop.sponsors, signed, renewed: Object.fromEntries(signed.map(id => [id, s.season])) } },
  };
  const again = installImportedSave(JSON.stringify({ ...installed, ...extra(installed) }), 1);
  if (!again.ok) throw Error(again.message);
  reload();
}

function reload(): void {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
}

const withBoard = (s: GameState, level: 0 | 1 | 2 | 3): GameState =>
  ({ ...s, facilities: [...s.facilities.filter(f => f.defId !== 'sponsorBoard'), ...(level ? [board(level)] : [])] });
const cardWeekOn = (s: GameState): GameState => ({ ...s, cardWeek: newCardWeek(s.rngSeed) });
const fitThree = (): string[] => drillCandidates(drillClub(getState()), 'chaseTheUte').filter(c => c.block === null).slice(0, 3).map(c => c.player.id);
const ute = drillDef('chaseTheUte')!;
const iceBaths = drillDef('iceBaths')!;

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Dazza\'s Discount Utes: Chase the Ute costs 6 Protein', () => {
  it('previews, confirms and debits 6, and the reload finds 14 left', () => {
    setup({ signed: ['dazzasUtes'] });
    const ids = fitThree();
    const captured = captureDrillPreview('chaseTheUte', ids);
    if (!captured.ok) throw Error(captured.message);
    expect(captured.preview.cost).toEqual({ electrolytes: 6, smarts: 0, snags: 0 });
    expect(captured.preview.usualCost).toEqual({ electrolytes: 8, smarts: 0, snags: 0 });
    expect(captured.preview.balanceAfter.electrolytes).toBe(14);
    const done = confirmDrill(captured.preview);
    expect(done.ok).toBe(true);
    expect(getState().clubLoop.electrolytes).toBe(14);
    reload();
    expect(getState().clubLoop.electrolytes).toBe(14);
  });

  it('the price, the affordability check and the preview are one figure', () => {
    setup({ signed: ['dazzasUtes'], extra: s => ({ clubLoop: { ...s.clubLoop, electrolytes: 6 } }) });
    const club = drillClub(getState());
    expect(drillCost(ute, club).electrolytes).toBe(6);
    expect(drillPriceView(ute, club)).toEqual({ cost: { electrolytes: 6, smarts: 0, snags: 0 }, was: { electrolytes: 8, smarts: 0, snags: 0 } });
    expect(canAfford(club, ute)).toBe(true);
    const preview = previewDrill(club, 'chaseTheUte', fitThree());
    expect(preview.ok && preview.preview.balanceAfter.electrolytes).toBe(0);
    // Without Dazza's the same 6 Protein are 2 short.
    const plain = drillClub({ ...getState(), clubLoop: { ...getState().clubLoop, sponsors: { ...getState().clubLoop.sponsors, signed: [], renewed: {} } } });
    expect(canAfford(plain, ute)).toBe(false);
    expect(previewDrill(plain, 'chaseTheUte', fitThree())).toMatchObject({ ok: false, reason: 'funds' });
  });

  it('every other drill keeps its price, and so do the gains', () => {
    setup({ signed: ['dazzasUtes'] });
    const signed = drillClub(getState());
    for (const drill of DRILLS) if (drill.id !== 'chaseTheUte') expect(drillPriceView(drill, signed).was).toBeNull();
    const ids = fitThree();
    const withPerk = previewDrill(signed, 'chaseTheUte', ids);
    const { perkPrice: _perk, ...plain } = signed;
    const without = previewDrill(plain, 'chaseTheUte', ids);
    expect(withPerk.ok && without.ok && withPerk.preview.players).toEqual(without.ok && without.preview.players);
  });

  it('a preview taken before the sponsor lost its sign space is refused as changed, at the usual 8', () => {
    setup({ signed: ['dazzasUtes'] });
    const captured = captureDrillPreview('chaseTheUte', fitThree());
    if (!captured.ok) throw Error(captured.message);
    loadState(withBoard(getState(), 0));
    const result = confirmDrill(captured.preview);
    expect(result).toMatchObject({ ok: false, reason: 'changed' });
    expect(!result.ok && result.reason === 'changed' && result.preview.cost.electrolytes).toBe(8);
    expect(getState().clubLoop.electrolytes).toBe(20);
  });
});

describe('Crackin\' Backs Physio: Ice baths cost 4 Protein', () => {
  it('previews, confirms and debits 4 for an injured player', () => {
    setup({ signed: ['crackinBacks'], extra: s => ({ squad: s.squad.map((p, i) => (i === 0 ? { ...p, injuredWeeks: 3 } : p)) }) });
    const hurt = getState().squad[0]!;
    const captured = captureDrillPreview('iceBaths', [hurt.id]);
    if (!captured.ok) throw Error(captured.message);
    expect(captured.preview.cost.electrolytes).toBe(4);
    expect(captured.preview.usualCost?.electrolytes).toBe(8);
    expect(confirmDrill(captured.preview).ok).toBe(true);
    expect(getState().clubLoop.electrolytes).toBe(16);
    expect(getState().squad[0]!.injuredWeeks).toBe(2);
    // Chase the Ute is still 8: that one is Dazza's.
    expect(drillCost(ute, drillClub(getState())).electrolytes).toBe(8);
  });
});

describe('the weekly perks: +2 Snags and +3 Electrolytes', () => {
  it('the Dim Sim adds 2 Snags to the week\'s income, as a Sponsors line, and the slot pays 2 more', () => {
    setup({ signed: ['wanderingDimSim'] });
    const s = getState();
    const none = { ...s, clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: [], renewed: {} } } };
    const income = weeklyClubIncome(s);
    const usual = weeklyClubIncome(none);
    expect(income.sponsors).toEqual({ electrolytes: 0, smarts: 0, snags: 2 });
    expect(usual.sponsors).toEqual({ electrolytes: 0, smarts: 0, snags: 0 });
    expect(income.total).toEqual({ ...usual.total, snags: usual.total.snags + 2 });
    const slot = { season: s.season, elapsedIntervals: s.clubLoop.lastPaidSlot.elapsedIntervals + 1 };
    const paid = payClubLoopSlot(s, slot);
    const usualPaid = payClubLoopSlot(none, slot);
    expect(paid.clubLoop.snags - s.clubLoop.snags).toBe(income.total.snags);
    expect(paid.clubLoop.snags).toBe(usualPaid.clubLoop.snags + 2);
    expect(paid.clubLoop.smarts).toBe(usualPaid.clubLoop.smarts);
    expect(paid.clubLoop.electrolytes).toBe(usualPaid.clubLoop.electrolytes);
  });

  it('Big Reg adds 3 Electrolytes a week, and the two together add both', () => {
    setup({ signed: ['bigRegs', 'wanderingDimSim'] });
    const s = getState();
    const none = { ...s, clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: [], renewed: {} } } };
    expect(sponsorWeekly(s)).toEqual({ electrolytes: 0, smarts: 3, snags: 2 });
    const slot = { season: s.season, elapsedIntervals: s.clubLoop.lastPaidSlot.elapsedIntervals + 1 };
    const paid = payClubLoopSlot(s, slot);
    const usualPaid = payClubLoopSlot(none, slot);
    expect(paid.clubLoop.smarts).toBe(usualPaid.clubLoop.smarts + 3);
    expect(paid.clubLoop.snags).toBe(usualPaid.clubLoop.snags + 2);
    // A slot already paid pays nothing more.
    expect(payClubLoopSlot(paid, slot)).toBe(paid);
  });
});

describe('Sheds FM: every outreach day brings 30 more supporters', () => {
  it('the preview and the confirm add 30, and the saved count has them', () => {
    setup({ signed: ['shedsFm'] });
    const day = OUTREACH_DAYS.sausageSizzle;
    expect(outreachGain(getState(), day)).toEqual({ supporters: day.supporters + 30, was: day.supporters });
    const captured = captureOutreachPreview('sausageSizzle');
    if (!captured.ok) throw Error(captured.message);
    expect(captured.preview.supportersBefore).toBe(1200);
    expect(captured.preview.supportersAfter).toBe(1200 + day.supporters + 30);
    expect(captured.preview.sponsorSupporters).toBe(30);
    expect(captured.preview.cost).toBe(day.cost);
    expect(confirmOutreach(captured.preview).ok).toBe(true);
    expect(supporterCount(getState().reputation)).toBe(1200 + day.supporters + 30);
    reload();
    expect(supporterCount(getState().reputation)).toBe(1200 + day.supporters + 30);
  });

  it('with no Sheds FM the day brings its own figure and the preview has no sponsor line', () => {
    setup();
    const day = OUTREACH_DAYS.sausageSizzle;
    expect(outreachGain(getState(), day)).toEqual({ supporters: day.supporters, was: null });
    const preview = previewOutreach(getState(), 'sausageSizzle');
    expect(preview.ok && preview.preview.supportersAfter).toBe(1200 + day.supporters);
    expect(preview.ok && 'sponsorSupporters' in preview.preview).toBe(false);
  });

  it('the 3,300 top holds', () => {
    setup({ signed: ['shedsFm'], extra: () => ({ reputation: repFor(SUPPORTERS_TOP - 30) }) });
    const preview = previewOutreach(getState(), 'sausageSizzle');
    expect(preview.ok && preview.preview.supportersAfter).toBe(SUPPORTERS_TOP);
  });
});

describe('a perk needs a sign space', () => {
  it('stops when its sponsor falls outside the sign spaces and comes back when there is space', () => {
    // Level 1 holds three signs: the first three signed. Dazza's signed fourth.
    setup({ signed: ['wanderingDimSim', 'shedsFm', 'bigRegs', 'dazzasUtes'], boardLevel: 2 });
    const five = getState();
    expect(sponsorDrillPrices(five)).toEqual({ chaseTheUte: 6 });
    expect(drillCost(ute, drillClub(five)).electrolytes).toBe(6);

    const three = withBoard(five, 1);
    expect(sponsorPerkOn(three, 'dazzasUtes')).toBe(false);
    expect(sponsorSigned(three, 'dazzasUtes')).toBe(true);
    expect(sponsorDrillPrices(three)).toEqual({});
    expect(drillCost(ute, drillClub(three)).electrolytes).toBe(8);
    // The three still inside keep theirs.
    expect(sponsorWeekly(three)).toEqual({ electrolytes: 0, smarts: 3, snags: 2 });
    expect(sponsorOutreachSupporters(three)).toBe(30);

    const none = withBoard(five, 0);
    expect(sponsorWeekly(none)).toEqual({ electrolytes: 0, smarts: 0, snags: 0 });
    expect(sponsorOutreachSupporters(none)).toBe(0);
    expect(weeklyClubIncome(none).sponsors.snags).toBe(0);

    const back = withBoard(none, 2);
    expect(drillCost(ute, drillClub(back)).electrolytes).toBe(6);
    expect(sponsorWeekly(back)).toEqual({ electrolytes: 0, smarts: 3, snags: 2 });
    expect(sponsorOutreachSupporters(back)).toBe(30);
  });
});

describe('careers the perks leave alone', () => {
  it('a career with no sponsors prices, pays and previews as before', () => {
    setup({ boardLevel: 3 });
    const s = getState();
    expect(sponsorDrillPrices(s)).toEqual({});
    expect('perkPrice' in drillClub(s)).toBe(false);
    for (const drill of DRILLS) expect(drillPriceView(drill, drillClub(s))).toEqual({ cost: drillCost(drill), was: null });
    expect(weeklyClubIncome(s).sponsors).toEqual({ electrolytes: 0, smarts: 0, snags: 0 });
    expect(sponsorOutreachSupporters(s)).toBe(0);
    const preview = previewDrill(drillClub(s), 'chaseTheUte', fitThree());
    expect(preview.ok && preview.preview.cost.electrolytes).toBe(8);
    expect(preview.ok && 'usualCost' in preview.preview).toBe(false);
  });

  it('a Card Week career has no perk, whatever its save says is signed', () => {
    setup({ signed: [...SPONSOR_IDS], boardLevel: 3 });
    const loop = getState();
    expect(drillCost(ute, drillClub(loop)).electrolytes).toBe(6);
    const cards = cardWeekOn(loop);
    expect(sponsorDrillPrices(cards)).toEqual({});
    expect(drillCost(ute, drillClub(cards)).electrolytes).toBe(8);
    expect(drillCost(iceBaths, drillClub(cards)).electrolytes).toBe(8);
    expect(sponsorWeekly(cards)).toEqual({ electrolytes: 0, smarts: 0, snags: 0 });
    expect(weeklyClubIncome(cards).total).toEqual(weeklyClubIncome({ facilities: cards.facilities, reputation: cards.reputation }).total);
    expect(sponsorOutreachSupporters(cards)).toBe(0);
  });

  it('Studs & Duds Sports\' perk does nothing yet: gear asks sponsorSigned', () => {
    setup({ signed: ['studsAndDuds'], boardLevel: 3 });
    const s = getState();
    expect(sponsorSigned(s, 'studsAndDuds')).toBe(true);
    expect(sponsorDrillPrices(s)).toEqual({});
    expect(sponsorWeekly(s)).toEqual({ electrolytes: 0, smarts: 0, snags: 0 });
    expect(sponsorOutreachSupporters(s)).toBe(0);
    // Still the question gear asks with the board gone.
    expect(sponsorSigned(withBoard(s, 0), 'studsAndDuds')).toBe(true);
  });

  it('signing every sponsor moves no dice, squad stat, morale or XP: the perks are prices and currency', () => {
    setup({ boardLevel: 3 });
    const plain = getState();
    setup({ signed: [...SPONSOR_IDS], boardLevel: 3 });
    const signed = getState();
    expect(signed.rngSeed).toBe(plain.rngSeed);
    expect(signed.squad).toEqual(plain.squad);
    expect(signed.league).toEqual(plain.league);
    expect(signed.competitions).toEqual(plain.competitions);
  });
});
