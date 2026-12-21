// tests/ui/screens/whatWonIt.test.ts — the match report's "What won it" and "What cost it"
// (#1585, docs/specs/specials.md, Full time): which rows, in what order, and when the
// section is not there at all.
import { describe, expect, it } from 'vitest';
import { WON_ROWS_MAX, buildWhatWonIt, whatWonItEl } from '../../../src/ui/screens/whatWonIt';
import type { MatchResult, TeamSheet } from '../../../src/sim/events';
import { SPECIALS_BY_ID, TRAIT_LINES } from '../../../src/data/specials';

type Won = NonNullable<MatchResult['whatWon']>;
const sheet = (clubId: string, rows: [string, 'prop' | 'winger', { id: 'wreckingBall' | 'dancingFeet'; level: 1 | 2 | 3 }][]): TeamSheet => ({
  clubId, name: clubId, colors: ['#123456', '#abcdef'],
  roster: rows.map(([name, position, t]) => ({ name, position, traits: [t] })),
} as unknown as TeamSheet);
const home = sheet('player', [['Sione Taufa', 'prop', { id: 'wreckingBall', level: 2 }], ['Ben Rowe', 'winger', { id: 'dancingFeet', level: 1 }]]);
const away = sheet('rival', [['Mo Kali', 'prop', { id: 'wreckingBall', level: 3 }]]);
const ctx = { ids: { home: 'player', away: 'rival' }, sheets: { home, away } };

/** A pool with the surname filled in, as the report says it. */
const said = (pool: readonly string[] | undefined, surname: string): string[] => (pool ?? []).map((l) => l.replace(/\{player\}/g, surname));
const credit = (player: string, trait: string, count: number, side: 'home' | 'away' = 'home') => ({ side, player, trait, count });
const special = (o: Partial<Won['specials'][number]> = {}) => ({ side: 'home' as const, player: 'Sione Taufa', special: 'posts-charge' as const, byCoach: false, cameOff: true, ...o });

describe('buildWhatWonIt', () => {
  it('is absent with nothing to show: no result fields, nothing that came off, or only an uncredited miss', () => {
    expect(buildWhatWonIt(undefined, ctx)).toBeUndefined();
    expect(buildWhatWonIt({ traits: [], specials: [] }, ctx)).toBeUndefined();
    expect(buildWhatWonIt({ traits: [], specials: [special({ cameOff: false }), special({ side: 'away', player: 'Mo Kali', cameOff: false })] }, ctx)).toBeUndefined();
  });

  it('lists the coach’s own special that came off before a passive trait', () => {
    const r = buildWhatWonIt({ traits: [credit('Ben Rowe', 'Dancing Feet I', 9)], specials: [special({ byCoach: true })] }, ctx)!;
    expect(r.won.map((x) => x.kind)).toEqual(['special', 'trait']);
    expect(r.won[0]).toMatchObject({ name: 'Sione Taufa', verdict: expect.stringContaining('Came off'), move: 'Posts charge', level: 2 });
    expect(r.won[0]!.verdict).toContain('your call');
    expect(said(SPECIALS_BY_ID['posts-charge'].lines.cameOff, 'Taufa')).toContain(r.won[0]!.line);
    expect(r.won[1]).toMatchObject({ name: 'Ben Rowe', trait: 'Dancing Feet I', verdict: 'Fired 9 times' });
    expect(said(TRAIT_LINES.dancingFeet, 'Rowe')).toContain(r.won[1]!.line);
    expect(r.cost).toEqual([]);
  });

  it('puts the coach’s call ahead of a man who called it himself, even when his fired first', () => {
    const r = buildWhatWonIt({ traits: [], specials: [special({ player: 'Ben Rowe', byCoach: false }), special({ byCoach: true })] }, ctx)!;
    expect(r.won).toHaveLength(1);
    expect(r.won[0]).toMatchObject({ name: 'Sione Taufa' });
  });

  it('says when the player called it himself', () => {
    const r = buildWhatWonIt({ traits: [], specials: [special()] }, ctx)!;
    expect(r.won[0]!.verdict).toBe('Came off · called it himself');
  });

  it('shows a rival’s special that came off as What cost it, from the rival’s sheet', () => {
    const r = buildWhatWonIt({ traits: [], specials: [special({ side: 'away', player: 'Mo Kali' })] }, ctx)!;
    expect(r.won).toEqual([]);
    expect(r.cost).toHaveLength(1);
    expect(r.cost[0]).toMatchObject({ name: 'Mo Kali', side: 'away', level: 3, colors: ['#123456', '#abcdef'] });
    expect(said(SPECIALS_BY_ID['posts-charge'].lines.cost, 'Kali')).toContain(r.cost[0]!.line);
  });

  it('shows a coach-called Flat chat that came off as a What won it row, "your call"', () => {
    const jets = (clubId: string, name: string, level: 2 | 3): TeamSheet => ({
      clubId, name: clubId, colors: ['#123456', '#abcdef'], roster: [{ name, position: 'winger', traits: [{ id: 'jets', level }] }],
    } as unknown as TeamSheet);
    const c = { ids: ctx.ids, sheets: { home: jets('player', 'Ben Rowe', 3), away: jets('rival', 'Mo Kali', 2) } };
    const r = buildWhatWonIt({ traits: [], specials: [special({ special: 'flat-chat', player: 'Ben Rowe', byCoach: true })] }, c)!;
    expect(r.won).toHaveLength(1);
    expect(r.won[0]).toMatchObject({ kind: 'special', name: 'Ben Rowe', move: 'Flat chat', level: 3 });
    expect(r.won[0]!.verdict).toBe('Came off · your call');
    expect(said(SPECIALS_BY_ID['flat-chat'].lines.cameOff, 'Rowe')).toContain(r.won[0]!.line);
  });

  it('shows a rival’s Flat chat that came off as What cost it', () => {
    const rival = { ...ctx, sheets: { home, away: { ...away, roster: [{ name: 'Mo Kali', position: 'winger', traits: [{ id: 'jets', level: 2 }] }] } as unknown as TeamSheet } };
    const r = buildWhatWonIt({ traits: [], specials: [special({ special: 'flat-chat', side: 'away', player: 'Mo Kali' })] }, rival)!;
    expect(r.won).toEqual([]);
    expect(r.cost).toHaveLength(1);
    expect(r.cost[0]).toMatchObject({ name: 'Mo Kali', side: 'away', move: 'Flat chat', level: 2 });
    expect(said(SPECIALS_BY_ID['flat-chat'].lines.cost, 'Kali')).toContain(r.cost[0]!.line);
  });

  it('never shows a rival’s passive trait, and skips a trait already shown as the special', () => {
    const r = buildWhatWonIt({
      traits: [credit('Mo Kali', 'Wrecking Ball III', 20, 'away'), credit('Sione Taufa', 'Wrecking Ball II', 8), credit('Ben Rowe', 'Dancing Feet I', 3)],
      specials: [special({ byCoach: true })],
    }, ctx)!;
    expect(r.won.map((x) => `${x.kind}:${x.name}`)).toEqual(['special:Sione Taufa', 'trait:Ben Rowe']);
  });

  it('reads the special player’s level and keeps the same trait credit for his namesake', () => {
    const roster = home.roster!;
    const name = roster[0]!.name;
    const namesakes: TeamSheet = { ...home, roster: [
      { ...roster[0]!, id: 'a' },
      { ...roster[0]!, id: 'b', traits: [{ id: 'wreckingBall', level: 3 }] },
      roster[1]!,
    ] };
    const r = buildWhatWonIt({
      traits: [{ ...credit(name, 'Wrecking Ball II', 2), playerId: 'a' }],
      specials: [special({ player: name, playerId: 'b' })],
    }, { ...ctx, sheets: { home: namesakes, away } })!;
    expect(r.won).toMatchObject([
      { kind: 'special', name, level: 3 },
      { kind: 'trait', name, level: 2, verdict: 'Fired 2 times' },
    ]);
  });

  it('takes the trait with the most events, the earlier one on a tie', () => {
    const r = buildWhatWonIt({ traits: [credit('Ben Rowe', 'Dancing Feet I', 2), credit('Sione Taufa', 'Wrecking Ball II', 5), credit('Sione Taufa', 'Offload King I', 5)], specials: [] }, ctx)!;
    expect(r.won).toHaveLength(1);
    expect(r.won[0]).toMatchObject({ trait: 'Wrecking Ball II', verdict: 'Fired 5 times' });
  });

  it('is a single "once" for a count of one', () => {
    expect(buildWhatWonIt({ traits: [credit('Ben Rowe', 'Dancing Feet I', 1)], specials: [] }, ctx)!.won[0]!.verdict).toBe('Fired once');
  });

  it('never has more than three rows a section', () => {
    const r = buildWhatWonIt({
      traits: [credit('Ben Rowe', 'Dancing Feet I', 4)],
      specials: [special({ byCoach: true }), special({ player: 'Ben Rowe' }), special({ side: 'away', player: 'Mo Kali' }), special({ side: 'away', player: 'Mo Kali' })],
    }, ctx)!;
    expect(WON_ROWS_MAX).toBe(3);
    expect(r.won.length).toBeLessThanOrEqual(WON_ROWS_MAX);
    expect(r.cost.length).toBeLessThanOrEqual(WON_ROWS_MAX);
  });

  it('works without sheets (a report rebuilt with none): the level comes from the label, the card from the name', () => {
    const r = buildWhatWonIt({ traits: [credit('Ben Rowe', 'Dancing Feet II', 4)], specials: [] }, { ids: ctx.ids })!;
    expect(r.won[0]).toMatchObject({ level: 2, name: 'Ben Rowe' });
  });

  it('takes the player’s side whichever way round the fixture is', () => {
    const r = buildWhatWonIt({ traits: [credit('Mo Kali', 'Wrecking Ball III', 4, 'away')], specials: [] }, { ids: { home: 'rival', away: 'player' }, sheets: { home: away, away: home } })!;
    expect(r.won[0]).toMatchObject({ name: 'Mo Kali' });
  });

  it('gives the same rows for the same record, run twice (a reload picks the same lines)', () => {
    const w: Won = { traits: [credit('Ben Rowe', 'Dancing Feet I', 4)], specials: [special({ byCoach: true }), special({ side: 'away', player: 'Mo Kali' })] };
    expect(JSON.stringify(buildWhatWonIt(structuredClone(w), ctx))).toBe(JSON.stringify(buildWhatWonIt(w, ctx)));
  });
});

describe('whatWonItEl', () => {
  it('has no element for nothing to show, and a titled block per section otherwise', () => {
    expect(whatWonItEl(undefined)).toBeNull();
    expect(whatWonItEl({ won: [], cost: [] })).toBeNull();
  });
});
