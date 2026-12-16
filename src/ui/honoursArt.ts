import { drawHonour, drawHonoursCaptain, drawHonoursStage, type HonourArt } from '../art/honours';
import { kitFromColors, kitFromDesign, type Kit } from '../art/match/kit';
import { encodeCanvas } from '../art/portrait';
import { appearanceFor } from '../art/prototype/player';
import { DEFAULT_PLAYER_COLORS } from '../config';
import type { GameState, Player } from '../core/state';
import type { RosterEntry } from '../sim/events';
import { clubLoopOn } from '../systems/clubLoop';
import { sideRoles } from './screens/player';
import { el } from './dom';

export interface HonourCaptain {
  player: Pick<Player, 'position' | 'name'> & Pick<RosterEntry, 'appearanceKey' | 'id'>;
  kit: Kit;
}

export function clubHonourCaptain(state: GameState): HonourCaptain | undefined {
  const { captain } = sideRoles(state);
  const player = state.squad.find(candidate => candidate.id === captain);
  if (!player) return undefined;
  const colors = state.league.clubs.find(club => club.id === state.clubId)?.colors ?? DEFAULT_PLAYER_COLORS;
  const kit = state.kit ? kitFromDesign(colors[0], state.kit) : kitFromColors(colors, state.clubId);
  return { player, kit };
}

export function premiershipArtwork(state: GameState, leagueId: string | undefined): HonourArt {
  const rank = state.competitions?.world?.divisions.find(division => division.id === leagueId)?.rank;
  return rank === 2 && clubLoopOn(state) ? 'lid' : 'cup';
}

const honourImages = new Map<HonourArt, string>();
let stageImage: string | undefined;
let renderCaptain = drawHonoursCaptain;

/** The developer match-art trial installs its matching painter for this session. */
export function setHonoursCaptainRenderer(draw: typeof drawHonoursCaptain): void {
  renderCaptain = draw;
}

export function honourIcon(kind: HonourArt): HTMLImageElement {
  let src = honourImages.get(kind);
  if (!src) {
    src = encodeCanvas(drawHonour(kind));
    if (src) honourImages.set(kind, src);
  }
  return el('img', { class: 'nrl-honour-icon', attrs: {
    width: '32', height: '34', src, alt: '', draggable: 'false', 'data-honour-art': kind,
  } });
}

// Mirrored pieces flare out from either side of the podium, clear of the text and faces.
const confetti = [
  { x: 34, y: 63, dx: -86, dy: -49, turn: -235, tone: 0 },
  { x: 39, y: 51, dx: -54, dy: -55, turn: -130, tone: 1 },
  { x: 40, y: 72, dx: -88, dy: -26, turn: -290, tone: 2 },
  { x: 31, y: 72, dx: -94, dy: -12, turn: -175, tone: 3 },
  { x: 41, y: 47, dx: -33, dy: -57, turn: -250, tone: 0 },
  { x: 33, y: 57, dx: -75, dy: -39, turn: -150, tone: 2 },
  { x: 36, y: 61, dx: -103, dy: -60, turn: -170, tone: 1 },
] as const;

export function honourStage(kind: HonourArt, captain?: HonourCaptain): HTMLElement {
  stageImage ||= encodeCanvas(drawHonoursStage());
  const figures: HTMLElement[] = [];
  if (captain) {
    const { player, kit } = captain;
    const look = appearanceFor(player.appearanceKey ?? player.id ?? player.name, player.position);
    const image = (up: boolean) => {
      const pixels = renderCaptain(look, kit, up);
      return el('img', { attrs: {
        src: encodeCanvas(pixels), width: String(pixels.w), height: String(pixels.h), alt: '', draggable: 'false',
        'data-honour-pose': up ? 'up' : 'down',
      } });
    };
    figures.push(el('div', { class: 'nrl-honour-captain', attrs: {
      'data-honour-captain': player.id ?? player.name,
    } }, image(false), image(true)));
  }
  const stage = el('div', {
    class: captain ? 'nrl-honour-stage nrl-honour-stage-captain' : 'nrl-honour-stage',
    attrs: { 'data-honour-stage': kind, 'aria-hidden': 'true' },
  },
    el('img', { class: 'nrl-honour-backdrop', attrs: { src: stageImage, width: '128', height: '52', alt: '', draggable: 'false' } }),
    el('div', { class: 'nrl-honour-objects' },
      ...figures, el('div', { class: 'nrl-honour-display' }, honourIcon(kind)),
      el('div', { class: 'nrl-honour-glint' })));
  for (const mirror of [false, true]) {
    for (const [index, { x, y, dx, dy, turn, tone }] of confetti.entries()) {
      stage.append(el('i', { class: 'nrl-honour-confetti', attrs: {
        'data-honour-confetti': '', 'data-tone': String(tone),
        style: `left:${mirror ? 100 - x : x}%;top:${y}%;--x:${mirror ? -dx : dx}px;--y:${dy}px;--turn:${mirror ? -turn : turn}deg;--delay:${index * 23 + (mirror ? 38 : 0)}ms`,
      } }));
    }
  }
  return stage;
}
