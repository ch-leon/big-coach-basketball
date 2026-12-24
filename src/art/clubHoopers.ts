// src/art/clubHoopers.ts — the club's players drawn as the match draws them, for the screens
// away from the court: the kit designer, the title's line-up and the honours podium. Loaded
// in its own chunk at boot (labs/playerArt.ts), which installs the painters.
import { chibiLook } from '../labs/art/chibi/identity';
import { paintHooper, type Strip } from '../match/hoops/view/art/hooper/body';
import { clubLook } from '../match/hoops/view/art/hooper/cast';
import type { HooperPicture } from '../match/hoops/view/art/hooper/picture';
import type { Position } from '../core/state';
import { setHonoursCaptainRenderer } from '../ui/honoursArt';
import { setKitPreviewArt } from './kitPreview';
import type { Kit } from './match/kit';
import type { PixelBuffer } from './pixel';
import { encodeCanvas } from './portrait';
import type { Appearance } from './prototype/player';
import { setTitlePlayerArt, type TitleStance } from './titleTeam';

const strip = (kit: Kit): Strip => ({ side: 'home', kit: { ...kit, sock: 0xf4f1f8, sockHoop: kit.trim }, piping: kit.trim });
const still = (p: Partial<HooperPicture>): HooperPicture => ({ anim: 'idle', frame: 0, view: 'front', left: false, moving: false, ball: false, ...p });

/** One picture of a club player. `position` gives him his height on a court; without it he keeps his portrait's. */
export function paintClubPlayer(look: Appearance, kit: Kit, number: number, picture: Partial<HooperPicture>, position?: Position): PixelBuffer {
  const own = { ...look, number };
  const dressed = position ? clubLook(own, { side: 'home', name: '', num: number, pos: position }) : own;
  return paintHooper({ look: dressed, number, strip: strip(kit) }, still(picture));
}

const STANCE: Readonly<Record<TitleStance, Partial<HooperPicture>>> = {
  ball: { anim: 'hold', ball: true },
  folded: { anim: 'idle', frame: 1 },
  hips: { anim: 'idle', frame: 2, left: true },
  stand: { anim: 'idle' },
};

export function installClubHoopers(): void {
  setKitPreviewArt((look, kit, number, facing) => encodeCanvas(paintClubPlayer(look, kit, number, { view: facing })));
  setTitlePlayerArt((p, kit, stance) => {
    const look = chibiLook(p);
    return paintClubPlayer(look, kit, look.number ?? 7, STANCE[stance], p.position);
  });
  setHonoursCaptainRenderer((look, kit, up) => paintClubPlayer(look, kit, 7, up ? { anim: 'celebrate', frame: 2 } : { anim: 'idle' }));
}
