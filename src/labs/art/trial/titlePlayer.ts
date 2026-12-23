import type { TitlePlayerArt } from '../../../art/titleTeam';
import { chibiLook } from '../chibi/identity';
import { drawFrame, uniform } from './frame';

const ACTION = { ball: 'idle', stand: 'idle', folded: 'armsFolded', hips: 'handsOnHips' } as const;

/** A still from the fixture renderer, so the captain on the title is the captain in the match. */
export const titlePlayer: TitlePlayerArt = (player, kit, stance) => {
  const who = player.id ?? player.name;
  return drawFrame(uniform('home', who, kit, chibiLook(player)), {
    who, action: ACTION[stance], frame: 0, strideFrame: -1, facing: 'front', left: false, possession: stance === 'ball',
  }, 0, 88);
};
