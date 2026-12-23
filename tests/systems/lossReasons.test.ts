import { describe, it, expect, beforeEach } from 'vitest';
import {
  lossReasons, trainingLevels, MAX_REASONS, MIN_REASONS, OUTGUNNED_GAP, ERROR_GAP, POSSESSION_FLOOR, FITNESS_GAP, FLAT_MORALE_GAP, TRAINING_LEVELS_PAR,
} from '../../src/systems/lossReasons';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { createNewGame, getState, type GameState, type PlacedFacility } from '../../src/core/state';
import { bus } from '../../src/core/events';
import type { MatchEvent, MatchResult, RosterEntry, TeamSheet } from '../../src/sim/events';

beforeEach(() => bus.clear());

/** A club with a strong training base (so "behind the league" stays quiet) and its picked nine. */
const club = (): GameState => {
  createNewGame('Test FC', 11);
  initLeague(getState());
  const s = getState();
  const paddock = (i: number): PlacedFacility => ({ id: `p${i}`, defId: 'trainingPaddock', level: 3, x: i * 2, y: 0 });
  return { ...s, facilities: [paddock(0), paddock(1)] };
};

/** Our sheet: the picked nine, each man at his own position, a full bench, rotation Standard. */
const ours = (s: GameState, over: Partial<TeamSheet> = {}): TeamSheet => {
  const byId = new Map(s.squad.map((p) => [p.id, p] as const));
  const nine = s.lineup.starters.flatMap((id) => (id && byId.get(id) ? [byId.get(id)!] : []));
  const bench = s.squad.filter((p) => !nine.includes(p)).slice(0, 4);
  const entry = (p: GameState['squad'][number]): RosterEntry => ({ id: p.id, name: p.name, position: p.position });
  return {
    clubId: PLAYER_ID, name: s.clubName, attack: 60, defense: 60, kicking: 60, fitness: 60, colors: ['#000', '#fff'],
    roster: nine.map(entry), bench: bench.map(entry), rotation: 'standard', ...over,
  };
};
const theirs = (s: GameState, over: Partial<TeamSheet> = {}): TeamSheet => ({
  clubId: rivalId(s), name: 'Rival', attack: 60, defense: 60, kicking: 60, fitness: 60, colors: ['#fff', '#000'], ...over,
});
const rivalId = (s: GameState): string => s.league.clubs.find((c) => c.id !== PLAYER_ID)!.id;

const result = (over: Partial<MatchResult> = {}, stats: Partial<MatchResult['stats']> = {}): MatchResult => ({
  homeScore: 10, awayScore: 20, events: [], weather: 'clear', momentumTimeline: [], injuries: [],
  stats: { possession: [50, 50], tackles: [30, 30], errors: [5, 5], tries: [2, 4], ...stats },
  ...over,
});
const fixtureFor = (s: GameState) => ({ round: 3, homeId: PLAYER_ID, awayId: rivalId(s) });

const why = (s: GameState, r: MatchResult, us: TeamSheet = ours(s), them: TeamSheet = theirs(s)) =>
  lossReasons(r, fixtureFor(s), { home: us, away: them }, s);

describe('lossReasons: when (#368)', () => {
  it('none for a win or a draw', () => {
    const s = club();
    expect(why(s, result({ homeScore: 20, awayScore: 10 }))).toEqual([]);
    expect(why(s, result({ homeScore: 14, awayScore: 14 }))).toEqual([]);
  });

  it('none for a match the club was not in', () => {
    const s = club();
    expect(lossReasons(result(), { homeId: 'a', awayId: 'b' }, { home: ours(s), away: theirs(s) }, s)).toEqual([]);
  });

  it('works from either end: the club away', () => {
    const s = club();
    const r = lossReasons(result({ homeScore: 30, awayScore: 10 }, { errors: [4, 12] }), { homeId: rivalId(s), awayId: PLAYER_ID },
      { home: theirs(s), away: ours(s) }, s);
    expect(r[0]!.text).toBe('You made 12 errors to their 4');
  });

  it('an even loss still gets two plain reasons', () => {
    const r = why(club(), result());
    expect(r).toHaveLength(MIN_REASONS);
    expect(r.map((x) => x.screen)).toEqual(['lineup', 'recruit']);
  });
});

describe('lossReasons: each rule (#368)', () => {
  it('out-gunned on attack or defence → Recruit', () => {
    const s = club();
    const attack = why(s, result(), ours(s), theirs(s, { attack: 60 + OUTGUNNED_GAP + 7 }))[0]!;
    expect(attack).toEqual({ text: 'Their attack rated 73 to your 60', screen: 'recruit', cta: 'Find a strike player' });
    const defence = why(s, result(), ours(s, { defense: 50 }), theirs(s))[0]!;
    expect(defence).toEqual({ text: 'Their defence rated 60 to your 50', screen: 'recruit', cta: 'Find a hard defender' });
  });

  it('errors well above theirs, or under 45% of the ball → Lineup', () => {
    const s = club();
    // Exactly 45% is not under it: with two clear reasons it stays off the list; 44% joins them.
    const two = (ball: number) => why(s, result({}, { possession: [ball, 100 - ball] }), ours(s, { rotation: 'off' }), theirs(s, { attack: 80 })).map((r) => r.cta);
    expect(two(POSSESSION_FLOOR)).toEqual(['Find a strike player', 'Turn the rotation on']);
    expect(two(POSSESSION_FLOOR - 1)).toHaveLength(3);
    expect(two(POSSESSION_FLOOR - 1)).toContain('Change the plan');
    expect(why(s, result({}, { errors: [5 + ERROR_GAP + 1, 5] }))[0]).toEqual({ text: 'You made 9 errors to their 5', screen: 'lineup', cta: 'Pick surer hands' });
    expect(why(s, result({}, { possession: [POSSESSION_FLOOR - 4, 59] }))[0]).toEqual({ text: 'You had 41% of the ball', screen: 'lineup', cta: 'Change the plan' });
  });

  it('out of legs: rotation Off, a short bench, or their fitness → Lineup', () => {
    const s = club();
    expect(why(s, result(), ours(s, { rotation: 'off' }))[0]).toMatchObject({ screen: 'lineup', cta: 'Turn the rotation on' });
    expect(why(s, result(), ours(s, { bench: ours(s).bench!.slice(0, 2) }))[0]).toMatchObject({ text: 'Only 2 on the bench to rotate', screen: 'lineup' });
    expect(why(s, result(), ours(s), theirs(s, { fitness: 60 + FITNESS_GAP }))[0]).toEqual({ text: 'Their fitness rated 68 to your 60', screen: 'lineup', cta: 'Rotate harder' });
  });

  it('a picked starter who missed it, or a man out of position in the nine → Lineup', () => {
    const s0 = club();
    const outId = s0.lineup.starters[6]!; // the hooker
    const s = { ...s0, squad: s0.squad.map((p) => (p.id === outId ? { ...p, injuredWeeks: 2 } : p)) };
    const out = s.squad.find((p) => p.id === outId)!;
    const cover = s.squad.find((p) => !s.lineup.starters.includes(p.id))!;
    const sheet = ours(s);
    const covered = { ...sheet, roster: sheet.roster!.map((r) => (r.id === outId ? { id: cover.id, name: cover.name, position: 'hooker' as const } : r)) };
    const missed = why(s, result(), covered)[0]!;
    expect(missed).toEqual({ text: `Your hooker ${out.name} missed it injured`, screen: 'lineup', cta: 'Rework the nine' });

    const s1 = club();
    const sheet1 = ours(s1);
    const wing = sheet1.roster!.find((r) => s1.squad.find((p) => p.id === r.id)!.position === 'winger')!;
    const odd = { ...sheet1, roster: sheet1.roster!.map((r) => (r === wing ? { ...r, position: 'prop' as const } : r)) };
    expect(why(s1, result(), odd)[0]).toEqual({ text: `${wing.name} played prop out of position`, screen: 'lineup', cta: 'Fix the nine' });
  });

  it('training behind the league → Build', () => {
    const s0 = club();
    const s = { ...s0, facilities: [], league: { ...s0.league, clubs: s0.league.clubs.map((c) => (c.id === PLAYER_ID ? c : { ...c, strength: 95 })) } };
    expect(trainingLevels(s)).toBe(0);
    expect(trainingLevels(club())).toBeGreaterThanOrEqual(TRAINING_LEVELS_PAR + 1);
    const r = why(s, result())[0]!;
    expect(r.screen).toBe('build');
    expect(r.cta).toBe('Build training');
    expect(r.text).toMatch(/^Your squad rates \d+ to the league's 95, on 0 training levels$/);
  });

  it('goal-kicking well under theirs → Lineup (kicker)', () => {
    const s = club();
    const kick = (teamId: string, good: boolean, t: number): MatchEvent => ({ t, kind: 'conversion', teamId, detail: good ? 'good' : 'miss' });
    const events = [kick(PLAYER_ID, false, 5), kick(PLAYER_ID, false, 12), kick(PLAYER_ID, true, 30), ...[3, 9, 20].map((t) => kick(rivalId(s), true, t))];
    expect(why(s, result({ events }))[0]).toEqual({ text: 'You kicked 1 from 3 at goal, they kicked 3 from 3', screen: 'lineup', cta: 'Pick a new kicker' });
  });
});

describe('lossReasons: ranking (#368)', () => {
  it('worst first, capped at three', () => {
    const s = club();
    const r = why(s, result({}, { errors: [5 + ERROR_GAP * 2, 5] }), ours(s, { rotation: 'off' }), theirs(s, { attack: 60 + OUTGUNNED_GAP * 4, fitness: 90 }));
    expect(r).toHaveLength(MAX_REASONS);
    // Out-gunned by 24 (×4), their fitness by 30 is masked by rotation Off (×1), errors by 6 (×2).
    expect(r.map((x) => x.cta)).toEqual(['Find a strike player', 'Pick surer hands', 'Turn the rotation on']);
  });

  it('one clear reason is topped up with the nearest miss', () => {
    const s = club();
    const r = why(s, result({}, { errors: [6, 5] }), ours(s), theirs(s, { attack: 80 }));
    expect(r.map((x) => x.cta)).toEqual(['Find a strike player', 'Pick surer hands']);
  });
});

describe('out-schemed (#468)', () => {
  const ended = (over: Partial<MatchResult> = {}, stats: Partial<MatchResult['stats']> = {}) =>
    result({ events: [{ t: 18, kind: 'full-time', teamId: PLAYER_ID }], ...over }, stats);
  const countered = (s: GameState) => ({ us: ours(s, { tactics: { attack: 'grind', defence: 'slide' } }),
    them: theirs(s, { tactics: { attack: 'balanced', defence: 'compressed' } }) });
  const hasReason = (rs: ReturnType<typeof why>) => rs.some(r => r.cta === 'Try a different plan');

  it('fires at the expected swing threshold with factual event evidence and a Lineup CTA', () => {
    const s = club(), { us, them } = countered(s);
    expect(why(s, ended(), us, them)[0]).toEqual({
      text: 'Out-schemed: their Compressed countered your Tight. You made 0 line breaks',
      screen: 'lineup', cta: 'Try a different plan',
    });
    const r = why(s, ended(), us, them);
    expect(r.length).toBeGreaterThanOrEqual(MIN_REASONS);
    expect(r.length).toBeLessThanOrEqual(MAX_REASONS);
  });

  it('does not fire for flat Balanced / Slide, a win, a draw, or the counter losing', () => {
    const s = club(), { us, them } = countered(s);
    expect(hasReason(why(s, ended()))).toBe(false);
    expect(hasReason(why(s, ended({ homeScore: 20, awayScore: 10 }), us, them))).toBe(false);
    expect(hasReason(why(s, ended({ homeScore: 20, awayScore: 20 }), us, them))).toBe(false);
    expect(hasReason(why(s, ended(), { ...us, tactics: { attack: 'expansive', defence: 'slide' } }, them))).toBe(false);
  });

  it('does not fire below threshold, including zero fit', () => {
    const s = club(), { us, them } = countered(s);
    const roster = (rating: number) => ours(s).roster!.map(p => ({ ...p,
      stats: { speed: rating, strength: rating, stamina: rating, handling: rating, kicking: rating, footyIQ: rating } }));
    expect(hasReason(why(s, ended(), { ...us, roster: roster(59) }, them))).toBe(false);
    expect(hasReason(why(s, ended(), { ...us, roster: roster(0) }, them))).toBe(false);
  });

  it('keeps a strong counter behind three higher-priority reasons when the list is full', () => {
    const s = club(), { us, them } = countered(s);
    expect(hasReason(why(s, ended(), us, them))).toBe(true);
    const events: MatchEvent[] = [
      { t: 4, kind: 'try', teamId: PLAYER_ID },
      { t: 5, kind: 'conversion', teamId: PLAYER_ID, detail: 'good' },
      { t: 8, kind: 'try', teamId: rivalId(s) },
      { t: 9, kind: 'conversion', teamId: rivalId(s), detail: 'good' },
      { t: 12, kind: 'penalty-goal', teamId: rivalId(s), detail: 'good' },
      { t: 15, kind: 'penalty-goal', teamId: rivalId(s), detail: 'good' },
      { t: 18, kind: 'full-time', teamId: PLAYER_ID },
    ];
    const crowded = why(s, ended({ homeScore: 6, awayScore: 10, events }, {
      errors: [5 + ERROR_GAP, 5], possession: [38, 62],
    }), us, { ...them, attack: 60 + OUTGUNNED_GAP * 4 });
    expect(crowded).toHaveLength(MAX_REASONS);
    expect(crowded.map((reason) => reason.text)).toEqual([
      'Their attack rated 84 to your 60',
      'You had 38% of the ball',
      'You kicked 1 from 1 at goal, they kicked 3 from 3',
    ]);
    expect(hasReason(crowded)).toBe(false);
  });

  it('nets both matchups: equally countered sides do not explain a loss', () => {
    const s = club(), { us, them } = countered(s);
    expect(hasReason(why(s, ended(), { ...us, tactics: { attack: 'grind', defence: 'compressed' } },
      { ...them, tactics: { attack: 'grind', defence: 'compressed' } }))).toBe(false);
  });

  it('weights plan changes by exposure and never tops up with a below-threshold counter', () => {
    const s = club(), { us, them } = countered(s);
    const changes: MatchResult['planChanges'] = [{ minute: 1, side: 'away', attack: 'balanced', defence: 'slide', at: 'try' }];
    expect(hasReason(why(s, ended({ planChanges: changes }), us, them))).toBe(false);
    // A final-minute switch into a counter also cannot explain the match.
    expect(hasReason(why(s, ended({ planChanges: [{ ...changes[0]!, minute: 17, defence: 'compressed' }] }),
      us, { ...them, tactics: { attack: 'balanced', defence: 'slide' } }))).toBe(false);
  });

  it('works away and identifies the opponent attack beating our defence', () => {
    const s = club();
    const rs = lossReasons(ended({ homeScore: 20, awayScore: 10 }),
      { homeId: rivalId(s), awayId: PLAYER_ID }, {
        home: theirs(s, { tactics: { attack: 'kick-chase', defence: 'slide' } }),
        away: ours(s, { tactics: { attack: 'balanced', defence: 'rush' } }),
      }, s);
    expect(rs[0]).toMatchObject({ text: 'Out-schemed: their Kick-chase found room against your Rush. You made 0 line breaks', cta: 'Try a different plan' });
  });

  it('fires in a headless strong-counter loss and stays silent in flat Balanced / Slide', async () => {
    const { runMatch } = await import('../../src/match/league/match');
    const { sideSheet } = await import('../../src/match/balance/measure');
    const s = club();
    const flatRoster = sideSheet(PLAYER_ID, { rating: 60, tactics: { attack: 'grind', defence: 'slide' } });
    // Keep the flat ratings, with the same players picked by the club whose report we read.
    const picked = ours(s).roster!;
    const us: TeamSheet = { ...flatRoster, roster: flatRoster.roster!.map((p, slot) => ({
      ...p, id: picked[slot]!.id!, name: picked[slot]!.name,
    })) };
    const them = sideSheet(rivalId(s), { rating: 60, tactics: { attack: 'balanced', defence: 'compressed' } });
    let losses = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = runMatch(us, them, { seed, length: { halves: 2, halfMinutes: 7 } });
      const reasons = why(s, r, us, them);
      if (r.awayScore > r.homeScore) {
        losses++;
        const breaks = r.events.filter(e => e.kind === 'break' && e.teamId === PLAYER_ID).length;
        expect(reasons, `seed ${seed}`).toContainEqual({
          text: `Out-schemed: their Compressed countered your Tight. You made ${breaks} line break${breaks === 1 ? '' : 's'}`,
          screen: 'lineup', cta: 'Try a different plan',
        });
      } else expect(reasons, `seed ${seed}`).toEqual([]);
    }
    expect(losses).toBeGreaterThan(0);
    const flatUs = { ...us, tactics: { attack: 'balanced', defence: 'slide' } as const };
    const flatThem = { ...them, tactics: { attack: 'balanced', defence: 'slide' } as const };
    // Stop on the first loss. A short fixed sample can contain only wins and draws.
    let flat = runMatch(flatUs, flatThem, { seed: 1, length: { halves: 2, halfMinutes: 7 } });
    for (let seed = 2; seed <= 32 && flat.awayScore <= flat.homeScore; seed++) {
      flat = runMatch(flatUs, flatThem, { seed, length: { halves: 2, halfMinutes: 7 } });
    }
    expect(flat.awayScore).toBeGreaterThan(flat.homeScore);
    expect(hasReason(why(s, flat, flatUs, flatThem))).toBe(false);
  }, 120_000);
});

describe('flat: the nine’s heads weren’t in it', () => {
  const at = (s: GameState, morale: number): TeamSheet => {
    const sheet = ours(s);
    return { ...sheet, roster: sheet.roster!.map((r) => ({ ...r, morale })) };
  };
  const flat = (s: GameState, morale: number) => why(s, result(), at(s, morale)).find((r) => r.text.startsWith('Heads'));
  it('fires on a cranky nine and points at the Canteen, not at recruiting', () => {
    const s = club();
    expect(flat(s, 30)).toEqual({ text: 'Heads weren’t in it: your nine ran out on 30 morale', screen: 'build', cta: 'Build a Canteen' });
    const fed = (level: 1 | 3): GameState => ({ ...s, facilities: [...s.facilities, { id: 'c', defId: 'canteen', level, x: 8, y: 0 }] });
    expect(flat(fed(1), 30)!.cta).toBe('Upgrade the Canteen');
    expect(flat(fed(3), 30)).toMatchObject({ screen: 'lineup', cta: 'Pick happier heads' });
  });
  it('stays quiet for a side near neutral, a happy one, and a sheet from before morale was on it', () => {
    const s = club();
    expect(flat(s, 50 - FLAT_MORALE_GAP)).toBeDefined();
    expect(flat(s, 51 - FLAT_MORALE_GAP)).toBeUndefined();
    expect(flat(s, 80)).toBeUndefined();
    expect(why(s, result()).some((r) => r.text.startsWith('Heads'))).toBe(false);
  });
});
