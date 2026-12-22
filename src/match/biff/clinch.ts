import { PixelBuffer, ink, palette, tools, sum } from '../../labs/art/chibi/ink';
import { head } from '../../labs/art/chibi/head';
import { tiltedFace } from '../../labs/art/chibi/carry';
import { jersey } from '../../labs/art/chibi/jersey';
import { leg, upperArm, forearm, fist, distant } from '../../labs/art/chibi/limbs';
import { mid, soles, type Body } from './poses';
import type { Player, Profile } from './fight';
import type { Kit } from '../../art/match/kit';
import type { Colour, P, Ramp } from '../../labs/art/chibi/ink';

// The fight rig uses the match's double-size grid. Paint at the original
// illustration resolution so the camera can come all the way into the clinch.
interface Actor { look:Profile; c:Colour; far:Colour; heads:Map<string,PixelBuffer> }
const at = ({ x, y }: {x:number; y:number}):P => [Math.round(x * 2), Math.round(y * 2)];

function legs(out:PixelBuffer, p:Body, { look, c, far }:Actor) {
  const hip = at(p.hip);
  for (const foot of [p.back, p.front]) {
    const rear = foot === p.back;
    const ankle = sum(at(foot), 0, -10);
    leg(out, {
      hip: sum(hip, (rear ? -9 : 9) * p.dir, 0),
      knee: sum(ankle, (rear ? 12 : 5) * p.dir, -15 + p.pose.dip),
      ankle, angle: rear ? p.dir * 5 : 0, left: p.dir < 0,
    }, rear ? far : c, look, !rear);
    if (rear) {
      const { g, f } = tools(out, ...hip);
      const w = look.build === 'stocky' ? 20 : 16;
      g(c.pants[1], ink, -w,-6, w,-6, w,5, 10,11, -10,11, -w,5);
      f(c.pants[2], -w+4,-3, w-3,-3, w-4,5, 8,8, -8,8);
    }
  }
}

function face(out:PixelBuffer, p:Body, player:Player, { look, c, heads }:Actor) {
  const hit = !!player.stun || p.state === 'hit';
  const wind = player.charging || player.action?.kind === 'heavy';
  const won = p.state === 'won';
  const mouth = won ? 'smile' : player.action ? 'parted' : 'closed';
  const angle = Math.round(p.pose.tilt * 5) * p.dir;
  const key = [angle, hit, !!wind, mouth].join('/');
  if (!heads.has(key)) {
    const drawing = head(look, c, won ? 'front' : 'side', hit ? -2 : 0, hit, hit || wind, mouth);
    const rotated = new PixelBuffer(80, 80);
    tiltedFace(rotated, drawing, [40, 40], p.dir < 0, angle);
    heads.set(key, rotated);
  }
  out.blit(heads.get(key)!, ...sum(at(p.head), -40, -38));
}

// Stitch the two edges of the stretched shirt to the grip. The folds share
// the jersey palette and the peak sits inside the opponent's curled fingers.
function fold(out:PixelBuffer, p:Body, { c }:Actor) {
  const [x, y] = at(p.collar);
  const dx = (p.chest.x * 2 - x) * p.dir;
  const dy = p.chest.y * 2 - y;
  const hx = (p.hip.x * 2 - x) * p.dir;
  const hy = p.hip.y * 2 - y;
  const { f, l } = tools(out, x, y, (u, v) => [u * p.dir, v]);
  const j = c.top;
  f(j[2], dx+14,dy, 3,-4, 3,4, hx+14,hy-5, dx+10,dy+16);
  f(j[3], dx+14,dy, 3,-4, 2,-1, dx+17,dy+6);
  f(j[1], hx+12,hy-5, 3,3, -1,1, hx+11,hy-13);
  l(ink, dx+16,dy, 3,-5, 4,4, hx+15,hy-5);
  l(j[0], hx+14,hy-6, 2,3);
  l(c.trim[2], dx+11,dy+15, 0,1, dx+11,dy+18);
}

function grip(out:PixelBuffer, p:Body, { c }:Actor, fabric:Ramp) {
  const [x, y] = at(p.grip);
  const { g, f, l } = tools(out, x, y, (u, v) => [u * p.dir, v]);
  const s = c.skin;
  g(s[1], ink, -9,-4, -5,-9, 4,-9, 7,-6, 7,4, 4,8, -5,8, -9,4);
  f(s[3], -8,-4, -5,-8, 4,-8, 6,-5, 3,-3, -2,-4, -6,0);
  g(fabric[2], fabric[0], -2,-1, 3,-4, 10,-3, 8,2, 4,4, -1,3);
  l(fabric[3], 2,-2, 8,-2);
  g(s[2], s[0], -6,1, -3,-3, 0,-2, 0,1, 6,0, 7,4, 3,7, -4,6);
  l(s[4], -5,-7, 2,-7, 4,-6);
  l(s[3], -3,1, -3,4, 4,3);
  l(s[0], 1,2, 2,5);
}

function arm(out:PixelBuffer, p:Body, actor:Actor, near:boolean) {
  const a = at(near ? p.free : p.shoulder);
  const b = at(near ? p.elbow : p.bend);
  const target = at(near ? p.fist : p.grip);
  const colour = near ? actor.c : actor.far;
  const dx = target[0] - b[0], dy = target[1] - b[1];
  const length = Math.max(1, Math.hypot(dx, dy));
  // Match fists attach at the wrist. BIFF tracks the centre of the knuckles.
  const inset = near ? Math.min(6 / length, .4) : 0;
  const wrist = sum(target, -dx * inset, -dy * inset);
  upperArm(out, a, b, colour, actor.look);
  forearm(out, b, wrist, colour, actor.look);
  if (near) fist(out, wrist, 90 + Math.atan2(dy, dx) * 180 / Math.PI, colour);
}

export function clinchLayer(kits: Kit[]) {
  const buffer = new PixelBuffer(mid * 4, (soles + 4) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = buffer.w;
  canvas.height = buffer.h;
  const paint = canvas.getContext('2d')!;
  const data = paint.createImageData(buffer.w, buffer.h);
  const cast = kits.map(() => new Map<Profile,Actor>());
  return (players: Player[], pair: Body[], connected:boolean, only:number|null = null) => {
    buffer.data.fill(0);
    const sides = only === null ? [0, 1] : [only];
    const actors = players.map(({ profile: look }, i) => {
      if (!cast[i].has(look)) {
        const c = palette(look, kits[i]);
        cast[i].set(look, { look, c, far: distant(c), heads: new Map() });
      }
      return cast[i].get(look)!;
    });
    for (const i of sides) {
      legs(buffer, pair[i], actors[i]);
      arm(buffer, pair[i], actors[i], false);
    }
    for (const i of sides) {
      const p = pair[i], { c, look } = actors[i];
      jersey(buffer, at(p.hip), at(p.chest), c, look, 'front', p.dir * 6 - 4);
      face(buffer, p, players[i], actors[i]);
      if (connected) fold(buffer, p, actors[i]);
    }
    for (const i of sides) {
      if (connected) grip(buffer, pair[i], actors[i], actors[1 - i].c.top);
      else fist(buffer, at(pair[i].grip), pair[i].dir * 55, actors[i].c);
    }
    const left = players[0].action;
    if (left && Math.abs(left.age - left.wind) < .16) sides.reverse();
    for (const i of sides) arm(buffer, pair[i], actors[i], true);
    buffer.outline(ink);
    data.data.set(buffer.data);
    paint.putImageData(data, 0, 0);
    return canvas;
  };
}
