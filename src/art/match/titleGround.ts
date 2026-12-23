// src/art/match/titleGround.ts: the corner of the ground behind the title screen (#1723).
// The match's own stands, crowd and night light, cropped to one still. Pure and Phaser-free:
// the art worker paints it, so the title never waits for it.
import { PixelBuffer, mix, noise2 } from '../pixel';
import { atmosphereGrade, drawGlow, lightAt, mulColor } from './atmosphere';
import { CROWD_FW, buildCrowdAtlas, crowdFrameName, crowdShirts, fanSpot, flagFrameName, flagSpot, flipForSeat, memberForSeat, type CrowdFrame } from './crowd';
import { FAN_PX } from './fans';
import type { FixtureKits } from './fixtureArt';
import { isoProject } from './iso3d';
import { crowdSeats, floodlightLamps, paintBackground } from './stadium';

/** The still, in world pixels: the hill on the left, the stand on the right, turf along the foot. */
export const TITLE_W = 480;
export const TITLE_H = 440;
/** Painted texels to a world pixel: the supporters' own detail. */
export const TITLE_PX = FAN_PX;
/** Its left edge and foot, measured from the pitch's far corner. */
const LEFT = -234;
const FOOT = 116;

export function paintTitleGround(offsetX: number, kits: FixtureKits): PixelBuffer {
  const corner = isoProject(0, 0, 0, offsetX);
  const left = Math.round(corner.x) + LEFT;
  const top = Math.round(corner.y) + FOOT - TITLE_H;
  const ground = paintBackground(offsetX, kits.home, kits.away);
  const out = new PixelBuffer(TITLE_W * TITLE_PX, TITLE_H * TITLE_PX);
  for (let y = 0; y < TITLE_H; y++) {
    for (let x = 0; x < TITLE_W; x++) {
      const { color } = ground.buf.get(left - ground.ox + x, top - ground.oy + y);
      out.fillRect(x * TITLE_PX, y * TITLE_PX, TITLE_PX, TITLE_PX, color);
    }
  }

  // The crowd, back rows first, some of them up for the home side.
  const { buf, frames } = buildCrowdAtlas(crowdShirts(kits.home, kits.away), 'front');
  const byName = new Map(frames.map((f) => [f.name, f]));
  const stamp = (name: string, at: { x: number; y: number }, flip = false): void => {
    const f = byName.get(name)!;
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const p = buf.get(f.x + (flip ? f.w - 1 - x : x), f.y + y);
        if (p.alpha) out.set(at.x + x, at.y + y, p.color, p.alpha / 255);
      }
    }
  };
  const fans = crowdSeats().filter((seat) => seat.view === 'front')
    .map((seat) => ({ seat, at: isoProject(seat.gx, seat.gy, seat.z, offsetX) }))
    .filter(({ at }) => at.x > left - CROWD_FW && at.x < left + TITLE_W + CROWD_FW)
    .sort((a, b) => a.at.y - b.at.y);
  for (const { seat, at } of fans) {
    const spot = fanSpot({ x: at.x - left, y: at.y - top });
    const mood = noise2(Math.floor(seat.r * 1e6), 11, 41);
    const frame: CrowdFrame = mood < 0.1 ? 1 : mood < 0.24 ? 2 : mood < 0.34 ? 5 : 0;
    stamp(crowdFrameName(memberForSeat(seat), frame), spot, flipForSeat(seat));
    if (seat.flag) stamp(flagFrameName(1), flagSpot(spot));
  }

  // Under lights: the pitch lit, the stands falling away into the dark.
  const night = atmosphereGrade('clear', 'night');
  for (let y = 0; y < TITLE_H; y++) {
    for (let x = 0; x < TITLE_W; x++) {
      const light = lightAt(left + x, top + y, offsetX, night);
      for (let k = 0; k < TITLE_PX * TITLE_PX; k++) {
        const px = x * TITLE_PX + (k % TITLE_PX);
        const py = y * TITLE_PX + Math.floor(k / TITLE_PX);
        out.set(px, py, mulColor(out.get(px, py).color, light));
      }
    }
  }
  const glow = drawGlow(120 * TITLE_PX);
  for (const lamp of floodlightLamps(offsetX)) {
    const x = (Math.round(lamp.x) - left) * TITLE_PX - glow.w / 2;
    const y = (Math.round(lamp.y) - top) * TITLE_PX - glow.h / 2;
    for (let j = Math.max(0, -y); j < glow.h && y + j < out.h; j++) {
      for (let i = Math.max(0, -x); i < glow.w && x + i < out.w; i++) {
        const a = glow.get(i, j).alpha / 255;
        if (a) out.set(x + i, y + j, mix(out.get(x + i, y + j).color, night.lampColor, a * night.glow));
      }
    }
  }
  return out;
}
