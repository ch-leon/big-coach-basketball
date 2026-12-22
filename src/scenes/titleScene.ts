// src/scenes/titleScene.ts: the picture behind the title screen (#1723). The art worker paints
// the ground; the players are drawn here, one per idle slice; the two fade in together
// once both are done. The title is up and can be tapped long before that.
import { titlePlayerArt, type TitlePlayer, type TitleStance } from '../art/titleTeam';
import { kitFromColors, type Kit } from '../art/match/kit';
import { TITLE_H, TITLE_PX, TITLE_W } from '../art/match/titleGround';
import type { PixelBuffer } from '../art/pixel';
import { DEFAULT_PLAYER_COLORS } from '../config';
import { CAPTAIN_ID, OPENING_CATALOGUE } from '../content/career/playerCatalogue';
import type { GameState } from '../core/state';
import { profileAppearanceKey } from '../data/playerAppearance';
import { PLAYER_ID } from '../systems/fixtures';
import { clubHonourCaptain } from '../ui/honoursArt';
import type { TitleArt } from '../ui/titleArt';
import { titleGround } from './matchArtAhead';

/** Players are drawn at twice the world's scale, as in a match. */
const SCALE = 2;
const TEAM_H = 120;
/** Left to right, the captain in the middle with the ball. */
const STANCES: readonly TitleStance[] = ['folded', 'hips', 'stand', 'ball', 'folded', 'stand', 'hips'];
const MIDDLE = 3;
/** The captain's feet, then each man a step out and a step back (world pixels from the foot and left). */
const CAPTAIN_X = 98;
const CAPTAIN_FOOT = 10;
const STEP_X = 26;
const STEP_BACK = 2;
/** A match frame's middle and sole. */
const FRAME_X = 38;
const FRAME_FOOT = 76;

export interface TitleClub {
  home: Kit;
  /** Left to right, the captain at the middle. */
  team: readonly TitlePlayer[];
}

/** The visitors, only seen on the boards and in their bay: a colour the home side isn't wearing. */
function visitors(primary: string): Kit {
  return kitFromColors(primary === '#c0392b' || primary === '#e67e22' ? ['#2e6fd8', '#ffffff'] : ['#c0392b', '#ffffff'], 'title-visitors');
}

function line(captain: TitlePlayer, mates: readonly TitlePlayer[]): TitlePlayer[] {
  return [...mates.slice(0, MIDDLE), captain, ...mates.slice(MIDDLE, STANCES.length - 1)];
}

/** The club the title shows: the career's own colours, kit, captain and players, or the opening club's. */
export function titleClub(career?: GameState): TitleClub & { away: Kit } {
  const colors = career?.league.clubs.find((c) => c.id === career.clubId)?.colors ?? DEFAULT_PLAYER_COLORS;
  const away = visitors(colors[0]);
  const captain = career && clubHonourCaptain(career);
  if (!captain) {
    // The same faces as a new career's (and the kit preview's captain).
    const opening = OPENING_CATALOGUE.map((p) => ({ ...p, appearanceKey: profileAppearanceKey(p.id) }));
    const locals = opening.filter((p) => p.cohort === 'local');
    return { home: kitFromColors(colors, PLAYER_ID), away, team: line(opening.find((p) => p.id === CAPTAIN_ID)!, locals) };
  }
  const man = career.squad.find((p) => p.id === captain.player.id)!;
  const picked = career.lineup.starters.flatMap((id) => career.squad.find((p) => p.id === id) ?? []);
  const mates = [...new Set([...picked, ...career.squad])].filter((p) => p !== man);
  return { home: captain.kit, away, team: line(man, mates) };
}

function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 500 });
    else setTimeout(resolve, 60);
  });
}

function canvas(cls: string, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = cls;
  c.width = w;
  c.height = h;
  return c;
}

function pixels(buf: PixelBuffer): ImageData {
  return new ImageData(new Uint8ClampedArray(buf.data), buf.w, buf.h);
}

/** Draw the line-up, back men first, a man at a time. Null if it was overtaken. */
async function drawTeam(club: TitleClub, wanted: () => boolean): Promise<HTMLCanvasElement | null> {
  const paint = titlePlayerArt();
  const sheet = canvas('', TITLE_W * SCALE, TEAM_H * SCALE);
  const ctx = sheet.getContext('2d');
  if (!ctx) return null;
  const order = club.team.map((_, i) => i).sort((a, b) => Math.abs(b - MIDDLE) - Math.abs(a - MIDDLE));
  for (const i of paint ? order : []) {
    await whenIdle();
    if (!wanted()) return null;
    const x = (CAPTAIN_X + (i - MIDDLE) * STEP_X) * SCALE;
    const foot = sheet.height - (CAPTAIN_FOOT + Math.abs(i - MIDDLE) * STEP_BACK) * SCALE;
    ctx.fillStyle = 'rgba(8, 14, 20, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x + 4, foot, 20, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    const man = paint!(club.team[i]!, club.home, STANCES[i]!);
    const frame = canvas('', man.w, man.h);
    frame.getContext('2d')?.putImageData(pixels(man), 0, 0);
    ctx.drawImage(frame, x - FRAME_X, foot - FRAME_FOOT);
  }
  return sheet;
}

export const mountTitleScene: TitleArt = (overlay) => {
  const scene = document.createElement('div');
  scene.className = 'nrl-title-scene';
  scene.setAttribute('aria-hidden', 'true');
  const ground = canvas('nrl-title-ground', TITLE_W * TITLE_PX, TITLE_H * TITLE_PX);
  const team = canvas('nrl-title-team', TITLE_W * SCALE, TEAM_H * SCALE);
  scene.append(ground, team);
  overlay.append(scene);

  let asked = 0;
  let groundFor = '';
  let teamFor = '';
  const show = (view: 'slots' | 'setup', look: () => TitleClub & { away: Kit }): void => {
    const turn = ++asked;
    const wanted = (): boolean => turn === asked && scene.isConnected;
    void (async () => {
      await whenIdle(); // the title first
      if (!wanted()) return;
      const club = look();
      const colours = JSON.stringify(club.home);
      const still = groundFor === colours ? undefined : await titleGround({ home: club.home, away: club.away }, wanted);
      if (!wanted()) return;
      if (still === null) return scene.removeAttribute('data-ready');
      const names = colours + club.team.map((p) => p.id ?? p.name).join();
      const line = view === 'slots' && teamFor !== names ? await drawTeam(club, wanted) : undefined;
      if (line === null || !wanted()) return;
      // Both at once: a new club's players never stand on the last one's ground.
      if (still) {
        ground.getContext('2d')?.putImageData(pixels(still), 0, 0);
        groundFor = colours;
      }
      if (line) {
        const on = team.getContext('2d');
        on?.clearRect(0, 0, team.width, team.height);
        on?.drawImage(line, 0, 0);
        teamFor = names;
      }
      scene.setAttribute('data-view', view);
      scene.setAttribute('data-ready', '');
    })().catch(() => { /* the plain background stays */ });
  };

  let setupFor = '';
  return {
    slots(career) {
      setupFor = '';
      show('slots', () => titleClub(career));
    },
    setup(colors) {
      const key = colors.join();
      if (key === setupFor) return;
      setupFor = key;
      // The words need the darker shade at once. The ground follows.
      scene.setAttribute('data-view', 'setup');
      show('setup', () => ({ home: kitFromColors([colors[0], colors[1]], PLAYER_ID), away: visitors(colors[0]), team: [] }));
    },
    clear() {
      asked++;
      setupFor = '';
      scene.removeAttribute('data-ready');
    },
  };
};
