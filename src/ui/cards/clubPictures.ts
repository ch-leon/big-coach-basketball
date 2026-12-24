// What the management cards picture: the club's buildings, drills, sponsors and outreach days.
import { outreachArt } from '../../art/cards/outreachLots';
import { sponsorArt } from '../../art/cards/sponsorLots';
import { drillPlayerAppearance } from '../../art/drillPlayer';
import { homeCourtCard } from '../../art/grounds/homeCourt';
import { facilityArt, type FacilityLevel } from '../../art/grounds/facilities';
import { kitFromColors, type Kit } from '../../art/match/kit';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import type { GameState } from '../../core/state';
import type { DrillId } from '../../data/drills';
import type { FacilityDefId } from '../../data/facility';
import type { OutreachDayId } from '../../data/outreach';
import type { SponsorId } from '../../data/sponsors';
import { PLAYER_ID } from '../../systems/fixtures';
import { createDrillSceneActor, drillPixelRatio } from '../screens/drillActor';
import { DRILL_SCENE_HEIGHT, DRILL_SCENE_WIDTH, paintDrillScene } from '../screens/drillScenes';
import { pixelCanvas, type CardPicture } from './picture';

type Club = Pick<GameState, 'league' | 'squad'>;

function clubKit(state: Pick<GameState, 'league'>): Kit {
  return kitFromColors(state.league.clubs.find(c => c.id === PLAYER_ID)?.colors ?? DEFAULT_PLAYER_COLORS, PLAYER_ID);
}

const kitVersion = ({ jersey, trim, pattern }: Kit): string => `${jersey}.${trim}.${pattern}`;

export function facilityPicture(id: FacilityDefId, level: FacilityLevel): CardPicture {
  return { slot: `facility:${id}`, version: String(level), paint: () => pixelCanvas(id === 'grandstand' ? homeCourtCard(level) : facilityArt(id, level).buf) };
}

export function sponsorPicture(id: SponsorId): CardPicture {
  return { slot: `sponsor:${id}`, version: '', paint: () => pixelCanvas(sponsorArt(id)) };
}

export function outreachPicture(id: OutreachDayId, state: Pick<GameState, 'league'>): CardPicture {
  const kit = clubKit(state);
  return { slot: `outreach:${id}`, version: kitVersion(kit), paint: () => pixelCanvas(outreachArt(id, kit)) };
}

/**
 * The part of a drill's scene its card shows, and the moment that tells the drill at a glance.
 * `x` and `width` are scene pixels. A wide phone card trims the height, so `focus` says which
 * part to keep: 0 is the top of the scene and 1 the bottom.
 */
const DRILL_SHOT: Record<DrillId, { cast: 1 | 2; at: number; x: number; width: number; focus: number }> = {
  chaseTheUte: { cast: 2, at: 1350, x: 90, width: 294, focus: 0.95 },
  hotPotato: { cast: 2, at: 265, x: 60, width: 270, focus: 0.85 },
  milkCrateMaxOut: { cast: 2, at: 1550, x: 57, width: 270, focus: 1 },
  stairwellOfRegret: { cast: 2, at: 1000, x: 55, width: 270, focus: 0.4 },
  pauseItThereGaz: { cast: 2, at: 1740, x: 66, width: 270, focus: 0.2 },
  shootPastTheBins: { cast: 1, at: 1000, x: 94, width: 286, focus: 0.7 },
  iceBaths: { cast: 2, at: 1520, x: 57, width: 270, focus: 1 },
};

/** A still from the drill's own scene, with players from the squad in it. */
export function drillPicture(id: DrillId, { league, squad }: Club): CardPicture {
  const { cast, at, x, width, focus } = DRILL_SHOT[id];
  const kit = clubKit({ league });
  // Different faces on each card while the squad is big enough.
  const first = Object.keys(DRILL_SHOT).indexOf(id) * 2;
  const players = squad.length ? Array.from({ length: cast }, (_, i) => squad[(first + i) % squad.length]!) : [];
  const ratio = drillPixelRatio;
  return {
    slot: `drill:${id}`,
    version: [kitVersion(kit), ratio, ...players.map(p => `${p.appearanceKey ?? p.id}.${p.position}`)].join('|'),
    focus,
    paint: () => {
      const scene = document.createElement('canvas');
      scene.width = DRILL_SCENE_WIDTH * ratio;
      scene.height = DRILL_SCENE_HEIGHT * ratio;
      const ctx = scene.getContext('2d');
      const shot = document.createElement('canvas');
      shot.width = width * ratio;
      shot.height = scene.height;
      const crop = shot.getContext('2d');
      if (!ctx || !crop) return null;
      ctx.scale(ratio, ratio);
      ctx.imageSmoothingEnabled = false;
      paintDrillScene(ctx, id, players.map(p => createDrillSceneActor(ctx, drillPlayerAppearance(p.id, p), kit)), at);
      crop.drawImage(scene, -x * ratio, 0);
      return shot;
    },
  };
}
