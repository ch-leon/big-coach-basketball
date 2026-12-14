// The same outlines, faces and jumper clash rules as the live pitch, at a
// close-up scale. Only the two fighters use the six-second clock.
import { drawPlayerFrame, lookForPlayer, LOOKS, type PlayerAnim } from './players';
import { resolveKits } from './kitClash';
import type { Side } from '../../match/core/snapshot';
import type { Handbags, Scuffle } from '../../match/league/scuffle';
import type { TeamSheet } from '../../sim/events';
import { noise2 } from '../pixel';

export function scufflePicture(canvas: HTMLCanvasElement, offer: Scuffle, side: Side, home: TeamSheet, away: TeamSheet) {
  const ctx = canvas.getContext('2d')!;
  const kits = resolveKits(home, away);
  const cache = new Map<string, HTMLCanvasElement>();
  function jumper(who: Side, pose: PlayerAnim, frame: number) {
    const key = who + pose + frame;
    const existing = cache.get(key);
    if (existing) return existing;
    const pixels = drawPlayerFrame(kits[who], LOOKS[lookForPlayer(offer[who].key)]!,pose,frame);
    const tile = document.createElement('canvas');
    tile.width = pixels.w;
    tile.height = pixels.h;
    const c = tile.getContext('2d')!;
    const pic = c.createImageData(pixels.w,pixels.h);
    pic.data.set(pixels.data);
    c.putImageData(pic,0,0);
    cache.set(key,tile);
    return tile;
  }
  const rival = side === 'home' ? 'away' : 'home';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Paint the turf once. Leave the white line visible under the dust.
  const turf = document.createElement('canvas');
  turf.width = canvas.width = 264;
  turf.height = canvas.height = 88;
  const field = turf.getContext('2d')!;
  field.fillStyle = '#2b694b';
  field.fillRect(0,0,264,88);
  for (let x=0; x<264; x+=48) {
    field.fillStyle = '#337451';
    field.fillRect(x,0,24,88);
  }
  field.fillStyle = '#c7e9a9';
  field.fillRect(0,66,264,2);
  for (let i=0; i<680; i++) {
    field.fillStyle = i%2 ? '#ffffff13' : '#102a3038';
    field.fillRect(Math.floor(noise2(i,12)*264), Math.floor(noise2(i,19)*88),2,1);
  }
  ctx.imageSmoothingEnabled = false;
  const dust = (x:number, y:number, r:number) => {
    ctx.fillStyle = '#c4b894cc';
    ctx.fillRect(x-r,y-r+1,2*r,2*r-1);
    ctx.fillStyle = '#ebd7a9';
    ctx.fillRect(x-r+1,y-r,2*r-2,Math.max(1,r-1));
  };
  function drawMan(who: Side, x:number, face:number, pose:PlayerAnim, frame:number, bounce:number) {
    ctx.fillStyle = '#06172670';
    ctx.fillRect(x-17,71,34,4);
    ctx.fillRect(x-12,69,24,8);
    ctx.save();
    ctx.translate(x,73 + bounce);
    ctx.scale(face*2,2);
    ctx.drawImage(jumper(who,pose,frame),-13,-26);
    ctx.restore();
  }
  return (game: Handbags) => {
    const t = game.elapsed;
    const step = reduce ? 0 : Math.floor(t/150)%2;
    const hit = t-game.impactAt;
    const x = Math.round(112 + game.me*36);
    const z = Math.round(112 + game.them*36);
    const swing = game.swinging, reply = game.rivalSwing;
    ctx.drawImage(turf,0,0);
    drawMan(side,x,1,swing ? 'fend' : game.braced ? 'catch' : 'tackle',swing ? 1 : 0,game.braced ? 3 : step);
    drawMan(rival,z,-1,reply ? 'fend' : game.windingUp ? 'fistPump' : 'tackle',reply || game.windingUp ? 1 : 0,1-step);
    if (z-x <= 43 && !swing && !reply && !game.braced) {
      // Fists closed on the other jumper.
      ctx.fillStyle = '#27233e';
      ctx.fillRect(x+5,51,z-x-9,6);
      ctx.fillRect(x+7,55,z-x-12,6);
      ctx.fillStyle = '#d89a6d';
      ctx.fillRect(x+6,52,z-x-12,3);
      ctx.fillRect(z-11,51,4,5);
      ctx.fillStyle = '#94563f';
      ctx.fillRect(x+9,57,z-x-15,3);
      ctx.fillRect(x+8,56,4,5);
    }
    if (!reduce && hit < 360) {
      for (let i=0; i<15; i++) {
        const dx = Math.sin(i*47)*(14 + hit/9);
        dust(132+Math.round(dx),68-Math.floor(noise2(i,1)*(8+hit/13)),Math.max(1,5-Math.floor(hit/85)));
      }
    }
    if (!reduce && game.mine+game.theirs && hit < 500 && ['CLEAN!','OOF!'].includes(game.impact)) {
      const hx = Math.floor(132+(game.impact==='OOF!' ? -1 : 1)*(20+hit/6));
      const hy = Math.floor(9+Math.pow((hit-175)/38,2));
      ctx.fillStyle = '#161628'; ctx.fillRect(hx,hy,11,6); ctx.fillRect(hx+1,hy+6,3,3);
      ctx.fillStyle = '#a6cde6'; ctx.fillRect(hx+1,hy+1,8,3);
      ctx.fillStyle = 'white'; ctx.fillRect(hx+3,hy,4,2);
    }
    ctx.fillStyle = '#ffb243';
    ctx.fillRect(x-7,80,14,2); ctx.fillRect(x-4,82,8,2);
    if (game.windingUp && !game.over) {
      ctx.fillStyle = '#ffef7b';
      ctx.fillRect(z-2,6,4,10); ctx.fillRect(z-2,18,4,3);
    }
  };
}
