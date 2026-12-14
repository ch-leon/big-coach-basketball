// The Reapers' training base. Same lots, crowd, turf and player sprites as the
// career grounds. A single still keeps Phaser asleep until the match starts.
import { TILE_H, TILE_W } from '../config';
import type { FacilityDefId } from '../data/facility';
import { PixelBuffer, noise2 } from './pixel';
import { kitFromColors } from './match/kit';
import { grassTile, pathTile } from './grounds/tiles';
import { treeRound, treePine, floodlight } from './grounds/decor';
import { facilityArt } from './grounds/facilities';
import { clubStandArt, CLUB_STAND_ANCHOR } from './grounds/clubPitch';
import { CHAR_H, CHAR_FOOT_Y, CHAR_W, personAtlas, personFrameX, personLook } from './grounds/people';

export function reapersPark(): PixelBuffer {
  const b = new PixelBuffer(568, 428);
  const grass = grassTile(), path = pathTile(), trees = [treeRound(), treePine(), treeRound(1)];
  const col = (u: number, v: number) => 284 + (u - v) * TILE_W / 2;
  const row = (u: number, v: number) => 4 + (u + v) * TILE_H / 2;
  const layers: { y:number; draw: () => void }[] = [];
  for (let u = -7; u < 21; u++) for (let v = -7; v < 21; v++) {
    const x = col(u,v), y = row(u,v);
    if (x < -50 || x > b.w + 50 || y < -40 || y > b.h + 80) continue;
    const road = u === 5 || v === 5 || u === 9 || v === 9;
    b.blit(road ? path : grass, x - TILE_W / 2, y);
    if (!road && (u < 1 || v < 1 || u > 12 || v > 12)) {
      const tree = trees[Math.floor(noise2(u, v, 8) * trees.length)]!;
      layers.push({y:y+16, draw:() => b.blit(tree, x - tree.w / 2, y + 16 - tree.h)});
    }
  }
  // A bank of supporters behind the training field for the open session.
  const stand = clubStandArt(3, { occupancy:1, home:[0x8e1c1c,0xf2c14e], away:[0x8e1c1c,0xffffff] });
  const sx = col(3, 2), sy = row(3, 2);
  layers.push({y:sy, draw:() => {
    for (let y = 0; y < stand.h; y += 3) for (let x = 0; x < stand.w; x += 3) {
      const pixel = stand.get(x,y);
      if (pixel.alpha) b.set(sx + (x - CLUB_STAND_ANCHOR.x) / 3, sy + (y - CLUB_STAND_ANCHOR.y) / 3, pixel.color);
    }
  }});
  const lots: [FacilityDefId,number,number][] = [
    ['trainingPaddock',2,3], ['teamGym',6,1], ['academy',1,6],
    ['medicalBay',6,6], ['videoRoom',10,3], ['physioCentre',3,10],
    ['weightsRoom',7,10], ['coachsOffice',10,7], ['canteen',10,10], ['scoutOffice',1,10],
  ];
  for (const [id,u,v] of lots) {
    const {buf,originX,lift} = facilityArt(id,3);
    const x = col(u,v), y = row(u,v);
    layers.push({y:y+24, draw:() => b.blit(buf,x-Math.round(buf.w*originX),y-lift)});
  }
  const light = floodlight();
  for (const [u,v] of [[1,4], [4,1], [8.85,8.85]]) {
    const x = col(u,v), y = row(u,v);
    layers.push({y, draw:() => b.blit(light, x-light.w/2, y-light.h)});
  }
  const kit = kitFromColors(['#8e1c1c', '#f2c14e'], 'rival-reapers');
  for (const [i,[u,v]] of [[5.5,3], [6,5.5], [5.4,6.7], [9.4,5.5], [5.6,9.2], [8.8,9.5], [9.6,10.4], [4,5.5]].entries()) {
    const sprite = personAtlas(personLook(i === 1 ? 'coach' : i === 2 ? 'physio' : 'player', String(i), kit));
    const left = personFrameX(i % 2 ? 's' : 'e', i % 3);
    const px = col(u,v), py = row(u,v);
    layers.push({y:py, draw:() => {
      for (let y=0; y<CHAR_H; y++) for (let x=0; x<CHAR_W; x++) {
        const p = sprite.get(left+x,y);
        if (p.alpha) b.set(px+x-CHAR_W/2,py+y-CHAR_FOOT_Y,p.color,p.alpha/255);
      }
    }});
  }
  for (const layer of layers.sort((a,b) => a.y-b.y)) layer.draw();
  return b;
}
