// src/ui/screens/awardsNight.ts — awards night (#111): after the grand final the league's awards are
// read out one at a time, the smallest first, each with the numbers that won it, then the best five.
// It comes before the season review, which opens it again. The winners are systems/awards.ts's.
import { getState, type GameState, type Player, type SeasonRecord } from '../../core/state';
import { portraitDataUrl } from '../../art/portrait';
import { kitFromColors, kitFromDesign, type Kit } from '../../art/match/kit';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { AWARD_IDS, JUNIOR_UNDER, type AwardId, type AwardWinner, type SeasonAwards } from '../../systems/awards';
import { setBackLayer } from '../back';
import { button, closeModal, el, openModal } from '../dom';
import { positionLabel } from './player';
import './awardsNight.css';

export const AWARD_NAMES: Readonly<Record<AwardId, string>> = {
  improved: 'Most improved', junior: 'Best junior', bench: 'Best off the bench', defender: 'Best defender', best: 'Best player',
};

/** What each one is for, in a line. */
const AWARD_BLURB: Readonly<Record<AwardId, string>> = {
  improved: 'The biggest jump in points a game.',
  junior: `The best season by anyone under ${JUNIOR_UNDER}.`,
  bench: 'Comes off the bench and ruins your night.',
  defender: 'Steals, blocks and boards. Nobody enjoyed it.',
  best: 'The best all-round season in the league.',
};

const one = (tenths: number): string => (tenths / 10).toFixed(1);

/** The numbers behind a win, "8.1 points, 3.2 rebounds, 2.0 assists a game". */
export function awardNumbers(id: AwardId | 'five', w: AwardWinner): string {
  const [games, points, rebounds, assists, steals, blocks] = w.line;
  switch (id) {
    case 'improved': return `${one(w.rise![1])} points a game, up from ${one(w.rise![0])} ${w.rise![2] ? 'last season' : 'early in the season'}`;
    case 'defender': return `${one(steals)} steals, ${one(blocks)} blocks, ${one(rebounds)} rebounds a game`;
    case 'junior': return `Age ${w.age}. ${one(points)} points, ${one(rebounds)} rebounds, ${one(assists)} assists a game`;
    case 'bench': return `${one(points)} points, ${one(rebounds)} rebounds a game. On the bench at tip-off in ${w.bench} of ${games}`;
    case 'five': return `${one(points)} pts, ${one(rebounds)} reb, ${one(assists)} ast`;
    default: return `${one(points)} points, ${one(rebounds)} rebounds, ${one(assists)} assists, ${one(steals)} steals, ${one(blocks)} blocks a game`;
  }
}

/** The awards that were won, in the order they are read out. */
export const awardsWon = (a: SeasonAwards): [AwardId, AwardWinner][] => AWARD_IDS.flatMap((id) => (a.winners[id] ? [[id, a.winners[id]] as [AwardId, AwardWinner]] : []));

/** What the club took home: "Best junior: Kai Drew · 2 in the best five", or '' for nothing. */
export function clubAwards(a: SeasonAwards, clubId: string): string {
  const five = a.five.filter((w) => w.clubId === clubId);
  return [
    ...awardsWon(a).reverse().filter(([, w]) => w.clubId === clubId).map(([id, w]) => `${AWARD_NAMES[id]}: ${w.name}`),
    ...(five.length ? [`Best five: ${five.map((w) => w.name).join(', ')}`] : []),
  ].join(' · ');
}

/** Whoever he plays for now, for his face; undefined once he has left the game. */
function find(state: GameState, id: string): Pick<Player, 'id' | 'position' | 'appearanceKey'> | undefined {
  return [state.squad, ...state.league.clubs.map((c) => c.squad ?? []), state.freeAgents, state.playerPopulation.retired as readonly Pick<Player, 'id' | 'position' | 'appearanceKey'>[]]
    .flatMap((list) => list.find((p) => p.id === id) ?? [])[0];
}

function kitOf(state: GameState, clubId: string): Kit {
  const colors = state.league.clubs.find((c) => c.id === clubId)?.colors ?? DEFAULT_PLAYER_COLORS;
  return clubId === state.clubId && state.kit ? kitFromDesign(colors[0], state.kit) : kitFromColors(colors, clubId);
}

/** Awards night for a season that has one. `onDone` runs once, when the coach leaves it. */
export function openAwardsNight(entry: SeasonRecord, onDone: () => void): HTMLElement {
  const awards = entry.awards!;
  const state = getState();
  const clubName = (id: string): string => (id === state.clubId ? state.clubName : state.league.clubs.find((c) => c.id === id)?.name ?? '');
  const face = (w: AwardWinner, size: number): HTMLElement => {
    const player = find(state, w.id);
    const src = player ? portraitDataUrl(player, kitOf(state, w.clubId)) : '';
    return src ? el('img', { class: 'nrl-award-face', attrs: { src, alt: '', width: String(size), height: String(Math.round(size * 38 / 34)), draggable: 'false' } })
      : el('span', { class: 'nrl-award-face', attrs: { 'aria-hidden': 'true' }, text: w.name.split(' ').map((x) => x[0]).join('').slice(0, 2) });
  };
  const ours = (w: AwardWinner): Record<string, string> => (w.clubId === state.clubId ? { 'data-ours': '' } : {});

  const solo = ([id, w]: [AwardId, AwardWinner]) => (): HTMLElement => el('div', { class: 'nrl-award', attrs: { 'data-award': id, ...ours(w) } },
    face(w, 102),
    el('div', { class: 'nrl-award-words' },
      el('h2', { text: AWARD_NAMES[id] }),
      el('p', { class: 'nrl-award-blurb', text: AWARD_BLURB[id] }),
      el('strong', { class: 'nrl-award-name' }, el('bdi', { text: w.name })),
      el('p', { class: 'nrl-award-club' }, `${positionLabel(w.position)} · `, el('bdi', { text: clubName(w.clubId) })),
      el('p', { class: 'nrl-award-numbers', text: awardNumbers(id, w) })));
  const five = (): HTMLElement => el('div', { class: 'nrl-award-five', attrs: { 'data-award': 'five' } },
    el('h2', { text: 'The best five' }),
    el('ul', {}, ...awards.five.map((w) => el('li', { attrs: ours(w) }, face(w, 52),
      el('strong', {}, el('bdi', { text: w.name })), el('span', { class: 'nrl-award-club' }, `${w.position} · `, el('bdi', { text: clubName(w.clubId) })),
      el('span', { class: 'nrl-award-numbers', text: awardNumbers('five', w) })))));
  const steps = [...awardsWon(awards).map(solo), five];

  let at = 0, left = false;
  const leave = (): void => {
    if (left) return;
    left = true;
    closeModal();
    onDone();
  };
  const stage = el('div', { class: 'nrl-award-stage', attrs: { 'aria-live': 'polite' } });
  const count = el('span', { class: 'nrl-award-count' });
  const skip = button('Skip', leave, { class: 'nrl-btn-outline' });
  const next = button('Next award', () => { if (at === steps.length - 1) leave(); else { at++; show(); } }, { class: 'nrl-btn-primary' });
  next.setAttribute('data-awards-next', '');
  skip.setAttribute('data-awards-skip', '');
  const show = (): void => {
    stage.replaceChildren(steps[at]!());
    const last = at === steps.length - 1;
    count.textContent = `${at + 1} of ${steps.length}`;
    next.textContent = last ? 'Done' : at === steps.length - 2 ? 'The best five' : 'Next award';
    skip.style.visibility = last ? 'hidden' : '';
  };
  show();
  const card = el('section', { class: 'nrl-awards', attrs: { 'data-awards-night': String(entry.season), role: 'dialog', 'aria-modal': 'true', 'aria-label': `Season ${entry.season} awards night` } },
    el('div', { class: 'nrl-awards-head' }, el('span', { class: 'nrl-season-moment-kicker', text: `Season ${entry.season} awards night` }), count),
    stage,
    el('div', { class: 'nrl-awards-foot' }, skip, next));
  openModal(card, { class: 'nrl-awards-modal', cut: true, dismissible: false });
  // Back skips to the review, as Skip does: closing the night alone would lose the review.
  setBackLayer(card, leave);
  next.focus({ preventScroll: true });
  return card;
}
