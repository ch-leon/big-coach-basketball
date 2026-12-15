// The News line and toast when a sponsor unlocks (#1023, docs/specs/club-loop-stage-3b-sponsors.md,
// On screen): once, from the slot that marks its milestone or sees its Physio Centre;
// nothing for Dazza's (open with the board) and nothing when no sponsor changed. The
// outreach day's and the sit-down's notices are with the screens (tests/ui/screens).
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { getState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { sponsorSeasonPaid, sponsorSignedText, sponsorsNewlyUnlocked, sponsorUnlockNotices, sponsorUnlockText } from '../../src/systems/sponsors';
import { SPONSORS } from '../../src/data/sponsors';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));
const repFor = (count: number): number => (count - 300) / 30;
const DIM_SIM = 'The Wandering Dim Sim will take a sit-down now, coach. Club ▸ Sponsors, and bring a tray of snags.';

describe('the unlock notice', () => {
  it('names each sponsor newly unlocked between two states, in list order, and nothing twice', async () => {
    await leagueCareer(42);
    const before = getState();
    const loop = before.clubLoop;
    const after = { ...before, clubLoop: { ...loop,
      supporters: { ...loop.supporters, reached: ['regulars', 'standingRoom', 'gotASong'] },
      sponsors: { ...loop.sponsors, quests: { ...loop.sponsors.quests, outreachDays: 3 } } } } as GameState;
    expect(sponsorsNewlyUnlocked(before, after).map(d => d.id)).toEqual(['wanderingDimSim', 'shedsFm', 'studsAndDuds']);
    expect(sponsorUnlockNotices(before, after)[0]).toEqual({ text: DIM_SIM, kind: 'success', from: 'coach' });
    expect(sponsorUnlockText(SPONSORS.shedsFm)).toContain('Sheds FM will take a sit-down');
    expect(sponsorUnlockNotices(after, after)).toEqual([]);
    expect(sponsorUnlockNotices(before, before)).toEqual([]);
  });

  it('posts the Dim Sim once, from the slot that marks The Hill Has Regulars', async () => {
    await leagueCareer(42);
    setState({ reputation: repFor(1380) });
    const notices: string[] = [];
    bus.on('ui:notify', n => { notices.push(n.text); });
    playSlot();
    expect(getState().clubLoop.supporters.reached).toContain('regulars');
    expect(notices.filter(t => t.includes('Dim Sim'))).toEqual([DIM_SIM]);
    playSlot();
    expect(notices.filter(t => t.includes('Dim Sim'))).toHaveLength(1);
  });

  it('posts the physio once, from the slot that sees a Physio Centre', async () => {
    await leagueCareer(42);
    const notices: string[] = [];
    bus.on('ui:notify', n => { notices.push(n.text); });
    playSlot();
    expect(notices.filter(t => t.includes('Physio'))).toEqual([]);
    setState({ facilities: [...getState().facilities, { id: 'notice-physio', defId: 'physioCentre', level: 1, x: 0, y: 14 }] });
    playSlot();
    playSlot();
    expect(notices.filter(t => t.includes('Crackin\' Backs Physio'))).toEqual([sponsorUnlockText(SPONSORS.crackinBacks)]);
  });
});

describe('the signing line', () => {
  it('names the sponsor and says the sign is up', () => {
    expect(sponsorSignedText('dazzasUtes')).toBe('Dazza\'s Discount Utes signed. Dazza\'s sign is up on the hill. He\'s put the phone number on it twice.');
  });
});

describe('what the sponsors have paid this season', () => {
  it('adds the season\'s receipts by sponsor, in list order, and leaves other seasons out', () => {
    const record = (season: number, sponsors?: { id: 'dazzasUtes' | 'dummyHalfPizza'; amount: number }[]) =>
      ({ season, ...(sponsors ? { receipt: { sponsors } } : {}) }) as unknown as GameState['matchIncome'][number];
    const state = { season: 2, matchIncome: [
      record(1, [{ id: 'dazzasUtes', amount: 160 }]),
      record(2, [{ id: 'dummyHalfPizza', amount: 400 }, { id: 'dazzasUtes', amount: 160 }]),
      record(2, [{ id: 'dazzasUtes', amount: 160 }]),
      record(2),
    ] };
    expect(sponsorSeasonPaid(state)).toEqual({ total: 720, paid: [{ id: 'dazzasUtes', amount: 320 }, { id: 'dummyHalfPizza', amount: 400 }] });
    expect(sponsorSeasonPaid({ season: 3, matchIncome: state.matchIncome })).toEqual({ total: 0, paid: [] });
  });
});
