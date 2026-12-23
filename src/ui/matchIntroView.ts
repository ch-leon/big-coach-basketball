// src/ui/matchIntroView.ts — what the match intros say (docs/specs/match-intros.md): whether a match
// gets the full one, and the words on its cards. Read off the saved game and the kick-off sheets; no
// DOM, no sim, no dice of its own. matchIntro.ts draws it.
import type { Fixture, GameState, LadderRow, Player, WeatherKind } from '../core/state';
import { overallRating, positionLabel } from '../data/player';
import { traitLabel } from '../data/traits';
import { introKeys } from '../match/view/introKeys';
import type { RosterEntry, TeamSheet } from '../sim/events';
import { matchStage, seasonFormGuide, type FormResult } from '../systems/league';
import { leagueSeasonView } from '../systems/leagueSeasonView';
import { ordinal } from '../utils/ordinal';

/** How long each card holds (ms). The full intro's add up to the build before the band comes in (MUSIC_CUES.runout). */
export const INTRO_MS = { matchup: 3400, keyMen: 3600, keys: 4800, short: 2600, half: 2600 } as const;

export interface IntroSide { name: string; clubId: string; colors: [string, string]; /** "3rd · 5 wins, 2 losses" */ place: string; form: FormResult[] }
export interface IntroMan { name: string; surname: string; key: string; position: string; rating: number; trait: string | null }
export interface IntroView {
  /** Finals, round 1, or a club you have not met: all three cards. Otherwise the matchup alone. */
  full: boolean;
  final: boolean;
  /** "Round 8 · Home · Windy" */
  occasion: string;
  home: IntroSide;
  away: IntroSide;
  /** Each side's best man on the park, or null when either sheet names nobody. */
  keyMen: { home: IntroMan; away: IntroMan } | null;
  keys: string[];
  /** Mick's line under the keys. */
  mick: string;
}

export interface IntroMatch {
  fixture: Fixture | undefined;
  home: TeamSheet;
  away: TeamSheet;
  /** The coach's side. */
  mine: 'home' | 'away';
  weather: WeatherKind;
  knockout: boolean;
}

/** Has the club played (or been drawn and finished against) `rival` before this match? */
export function metBefore(state: GameState, rival: string, fixture?: Fixture): boolean {
  const between = (f: { homeId: string; awayId: string }): boolean =>
    (f.homeId === state.clubId && f.awayId === rival) || (f.awayId === state.clubId && f.homeId === rival);
  const view = leagueSeasonView(state);
  if (view) {
    if (view.fixtures.some((f) => f.fixture.id !== fixture?.id && !!f.fixture.result && between(f.fixture))) return true;
    // Past seasons keep the league, not the draw: a league played before is a set of clubs met before.
    return state.history.some((h) => h.league?.leagueId === view.division.id);
  }
  return state.season > 1 || state.league.fixtures.some((f) => !!f.result && between(f));
}

/** Leon, 23 Dec 2026: the full intro is for the big games. */
export function bigGame(state: GameState, m: Pick<IntroMatch, 'fixture' | 'mine' | 'home' | 'away' | 'knockout'>): boolean {
  if (m.knockout) return true;
  if (!m.fixture) return false;
  if (!metBefore(state, m[m.mine === 'home' ? 'away' : 'home'].clubId, m.fixture)) return true;
  return opener(state, m.fixture);
}

/** Round one of the competition proper: a trial counts its own rounds. */
function opener(state: GameState, fixture: Fixture | undefined): boolean {
  if (fixture?.round !== 1) return false;
  const kind = leagueSeasonView(state)?.fixtures.find((f) => f.fixture.id === fixture.id)?.stageKind;
  return kind === undefined || kind === 'league';
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function sideOf(state: GameState, sheet: TeamSheet, ladder: readonly LadderRow[]): IntroSide {
  const at = ladder.findIndex((r) => r.clubId === sheet.clubId);
  const row = ladder[at];
  const place = !row || row.played === 0 ? 'First hit-out'
    : [ordinal(at + 1), [plural(row.wins, 'win'), plural(row.losses, 'loss', 'losses'), ...(row.draws ? [plural(row.draws, 'draw')] : [])].join(', ')].join(' · ');
  return { name: sheet.name, clubId: sheet.clubId, colors: sheet.colors, place, form: seasonFormGuide(state, sheet.clubId) };
}

function squadOf(state: GameState, clubId: string): readonly Player[] {
  return clubId === state.clubId ? state.squad : state.league.clubs.find((c) => c.id === clubId)?.squad ?? [];
}

/** The best of the starting side, by the rating his own page shows. */
export function keyMan(state: GameState, sheet: TeamSheet): IntroMan | null {
  const squad = squadOf(state, sheet.clubId);
  const rate = (e: RosterEntry): number => {
    const p = squad.find((q) => q.id === e.id);
    if (p) return overallRating(p);
    return e.stats ? overallRating({ position: e.position, stats: e.stats } as Pick<Player, 'stats' | 'position'>) : 0;
  };
  const best = (sheet.roster ?? []).map((e) => ({ e, n: rate(e) })).sort((a, b) => b.n - a.n || a.e.name.localeCompare(b.e.name))[0];
  if (!best || best.n <= 0) return null;
  const trait = [...(best.e.traits ?? [])].sort((a, b) => b.level - a.level)[0];
  return { name: best.e.name, surname: best.e.name.split(' ').slice(-1)[0]!, key: best.e.id ?? best.e.name, position: positionLabel(best.e.position),
    rating: Math.round(best.n), trait: trait ? traitLabel(trait) : null };
}

export const MICK_INTRO = {
  final: ['This is the one we trained for. Allegedly.', 'They’ve sold out of pies already. Must be a big one.'],
  opener: ['Nobody’s lost a game yet. Let’s not be first.', 'Round one. The jerseys will never be this clean again.'],
  newClub: ['Never played this mob. The bus driver reckons they’re handy.', 'New mob. Say g’day, then knock them over.'],
  usual: ['Do the simple stuff and I’ll shout the snags.', 'Keep it tidy, and somebody tell the props which way we’re running.'],
} as const;

/** The intro for the coached club's kick-off. */
export function matchIntroView(state: GameState, m: IntroMatch): IntroView {
  const view = leagueSeasonView(state);
  const ladder = view?.ladder ?? state.league.ladder;
  const rival = m[m.mine === 'home' ? 'away' : 'home'];
  const men = { home: keyMan(state, m.home), away: keyMan(state, m.away) };
  const dated = view?.fixtures.find((f) => f.fixture.id === m.fixture?.id);
  const round = m.fixture?.round ?? 0;
  const old = matchStage(round);
  const stage = dated?.stageLabel ?? (old === 'Round' ? `Round ${round}` : old);
  const where = dated?.fixture.neutral ? 'Neutral ground' : m.mine === 'home' ? 'Home' : 'Away';
  const sky = m.weather === 'rain' ? ['Rain'] : m.weather === 'wind' ? ['Windy'] : [];
  const full = bigGame(state, m);
  const lines = m.knockout ? MICK_INTRO.final : opener(state, m.fixture) ? MICK_INTRO.opener : !metBefore(state, rival.clubId, m.fixture) ? MICK_INTRO.newClub : MICK_INTRO.usual;
  const plan = (s: TeamSheet) => ({ attack: s.tactics?.attack ?? 'balanced', defence: s.tactics?.defence ?? 'slide' } as const);
  return {
    full, final: m.knockout,
    occasion: [stage, where, ...sky].join(' · '),
    home: sideOf(state, m.home, ladder), away: sideOf(state, m.away, ladder),
    keyMen: men.home && men.away ? { home: men.home, away: men.away } : null,
    keys: introKeys(plan(m[m.mine]), plan(rival), m.weather, (m.mine === 'home' ? men.away : men.home)?.surname ?? null),
    mick: lines[(state.season + round) % lines.length]!,
  };
}

/** The one thing to say as the second half starts: the errors if they are what cost him, else the scoreboard. */
export function halfLine(own: number, theirs: number, numbers: readonly { label: string; count: number; target: number }[]): string {
  const of = (label: string) => numbers.find((n) => n.label === label);
  const errors = of('Errors'); const breaks = of('Breaks');
  if (errors && errors.count > errors.target) return `${plural(errors.count, 'error')} in the first half. Hang on to it.`;
  if (own <= theirs && breaks && breaks.count === 0) return 'No line breaks yet. Move them around.';
  if (own > theirs) return `Up by ${own - theirs}. Now go and win it again.`;
  if (own < theirs) return `Down by ${theirs - own}. Plenty of footy left.`;
  return 'All square. Next try’s worth plenty.';
}
