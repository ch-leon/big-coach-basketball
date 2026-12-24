// src/art/titleCourt.ts — the court behind the title screen (#1723): the match's own arena and
// crowd in the club's colours, cropped to one still. Pure and Phaser-free.
import { buildCrowdAtlas, CROWD_FW, crowdFrameName, fanSpot, type CrowdFrame } from './match/crowd';
import type { Kit } from './match/kit';
import { PixelBuffer, mix, noise2 } from './pixel';
import { TITLE_H, TITLE_PX, TITLE_W } from './titleSize';
import { paintArena } from '../match/hoops/view/art/arena';
import { crowd, standShirts } from '../match/hoops/view/art/crowd';
import { dressSides } from '../match/hoops/view/art/look';
import { courtToWorld } from '../match/hoops/view/layout';

/** Its left edge and foot, measured from the court's far corner. */
const LEFT = -234;
const FOOT = 116;
/** The rafters above the back wall. */
const DARK = 0x0b0f1c;

export function paintTitleCourt(home: Kit, away: Kit): PixelBuffer {
  dressSides({ home, away });
  const { map, buf } = paintArena();
  const corner = courtToWorld(0, 0);
  const left = Math.round(corner.x) + LEFT;
  const top = Math.round(corner.y) + FOOT - TITLE_H;
  const out = new PixelBuffer(TITLE_W * TITLE_PX, TITLE_H * TITLE_PX);
  for (let y = 0; y < TITLE_H; y++) {
    // The far side of the hall falls away into the dark.
    const fade = Math.max(0, Math.min(0.5, (TITLE_H - 150 - y) / 260));
    for (let x = 0; x < TITLE_W; x++) {
      const i = left - map.x + x, j = top - map.y + y;
      const p = i >= 0 && j >= 0 && i < buf.w && j < buf.h ? buf.get(i, j) : undefined;
      out.fillRect(x * TITLE_PX, y * TITLE_PX, TITLE_PX, TITLE_PX, p?.alpha ? mix(p.color, DARK, fade) : DARK);
    }
  }
  // The crowd, back rows first, some of them up for the home side.
  const atlas = buildCrowdAtlas(standShirts(), 'front');
  const byName = new Map(atlas.frames.map((f) => [f.name, f]));
  for (const fan of crowd()) {
    if (fan.view !== 'front' || fan.x < left - CROWD_FW || fan.x > left + TITLE_W + CROWD_FW) continue;
    const at = fanSpot({ x: fan.x - left, y: fan.y - top });
    const mood = noise2(Math.floor(fan.r * 1e6), 11, 41);
    const frame: CrowdFrame = mood < 0.1 ? 1 : mood < 0.24 ? 2 : mood < 0.34 ? 5 : 0;
    const f = byName.get(crowdFrameName(fan.member, frame))!;
    const fade = Math.max(0, Math.min(0.5, (TITLE_H - 150 - at.y / TITLE_PX) / 260));
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const p = atlas.buf.get(f.x + (fan.flip ? f.w - 1 - x : x), f.y + y);
        if (p.alpha) out.set(at.x + x, at.y + y, mix(p.color, DARK, fade), p.alpha / 255);
      }
    }
  }
  return out;
}
