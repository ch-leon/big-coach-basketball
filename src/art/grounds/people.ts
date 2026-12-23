// Squad players, staff and supporters. Look keys share a bounded strip atlas.
import { PixelBuffer, mix, shade } from '../pixel';
import type { Kit } from '../match/kit';
import { LOOKS, lookForPlayer } from '../match/players';
import { appearanceFor } from '../prototype/player';
import {
  CHAR_DIRS, CHAR_FOOT_Y, CHAR_H, CHAR_W, CHAR_WALK_FRAMES, facesCamera, figureFrame,
  type CharDir, type FigureFrame, type FigureLook,
} from './figure';
import { managerHead } from './manager';
import type { HeadLook } from '../prototype/head';
import { cutOf, type FaceDetails } from '../prototype/details';
import type { Flair } from '../prototype/flair';
import { groundsHead } from './playerHead';

export type PersonKind = Exclude<FigureLook['role'], 'manager'>;

export interface PersonLook extends FigureLook {
  role: PersonKind;
  hair: number;
  player?: Omit<HeadLook, 'skin' | 'hair'> & FaceDetails & { flair?: Flair } & NonNullable<FigureLook['player']>;
}

/** One standing frame, four walk frames, a blink and one working gesture. */
export const PERSON_FRAMES: readonly FigureFrame[] = [null, 0, 1, 2, 3, 'blink', 'work'];
export const PERSON_FRAMES_PER_DIR = PERSON_FRAMES.length;

const STAFF = {
  coach: { shirt: 0x4a769b, trim: 0xc4b880, legs: 0x404b67 },
  physio: { shirt: 0xe1e7df, trim: 0x408b83, legs: 0x3b6e8f },
  groundskeeper: { shirt: 0xd67a3d, trim: 0xe8cf6c, legs: 0x746954 },
} as const;

/** Stable player appearance or one of a bounded set of staff and fan looks. */
export function personLook(role: PersonKind, key: string, kit: Kit): PersonLook {
  if (role === 'player') {
    const {
      skin, hair, hairTie, head, beard, jaw, facialHair, features, headwear, boots,
      cut, eyes, iris, nose, mark, whiskers, capPanel, capAccent, capHair, bandStripe, flair,
    } = appearanceFor(key);
    return {
      role, skin, hair,
      shirt: kit.jersey,
      shirtShade: kit.jerseyShade,
      trim: kit.trim,
      legs: kit.shorts,
      legsShade: kit.shortsShade,
      player: {
        head, beard, boots, ...(jaw ? { jaw } : {}), ...(facialHair ? { facialHair } : {}),
        ...(features ? { features } : {}), ...(headwear ? { headwear } : {}), ...(hairTie === undefined ? {} : { hairTie }),
        // The finer face, hair and headwear details (#1616) travel with the player to the grounds.
        ...(cut ? { cut } : {}), ...(eyes ? { eyes } : {}), ...(iris ? { iris } : {}), ...(nose ? { nose } : {}),
        ...(mark ? { mark } : {}), ...(whiskers ? { whiskers } : {}), ...(capPanel ? { capPanel } : {}),
        ...(capAccent === undefined ? {} : { capAccent }), ...(capHair ? { capHair } : {}),
        ...(bandStripe ? { bandStripe } : {}), ...(flair ? { flair } : {}),
        pattern: kit.pattern, sock: kit.sock, sockHoop: kit.sockHoop,
      },
    };
  }
  const index = lookForPlayer(key);
  const base = LOOKS[index] ?? LOOKS[0]!;
  if (role === 'fan') {
    // One clothing cut and palette per profile index, even across a long queue.
    const trimShirt = index % 3 === 0;
    return {
      role,
      skin: base.skin,
      hair: base.hair,
      shirt: trimShirt ? kit.trim : kit.jersey,
      shirtShade: trimShirt ? kit.trimShade : kit.jerseyShade,
      trim: trimShirt ? kit.jersey : kit.trim,
      legs: 0x4f6582,
      legsShade: 0x39465e,
      supporter: index % 2 ? 'cap' : 'scarf',
    };
  }
  const s = STAFF[role];
  return {
    role, skin: base.skin, hair: base.hair,
    shirt: s.shirt,
    shirtShade: shade(s.shirt, 0.78),
    trim: s.trim,
    legs: s.legs,
    legsShade: shade(s.legs, 0.72),
  };
}

/** Stable texture key for a look. Equal looks share one atlas. */
export function personKey(look: PersonLook): string {
  const h = (n: number) => n.toString(16);
  const palette = [look.skin, look.hair, look.shirt, look.shirtShade, look.trim, look.legs, look.legsShade].map(h);
  const p = look.player;
  return ['life', look.role, look.supporter ?? '', ...palette, ...(p ? [
    p.head, p.jaw ?? 'demo', p.beard ? 'beard' : 'shaven', p.facialHair ?? 'clean', p.features ?? 'even',
    p.hairTie === undefined ? 'none' : h(p.hairTie), p.headwear?.kind ?? 'bare',
    p.headwear ? h(p.headwear.color) : 'none', p.headwear?.kind === 'cap' ? 'plain' : cutOf(p) ?? 'plain', p.whiskers ?? 'full',
    p.headwear?.kind === 'cap' ? p.capHair ?? 'tucked' : 'tucked', p.pattern, h(p.sock), h(p.sockHoop), h(p.boots),
    p.flair ? Object.values(p.flair).flat().join('+') : 'plain',
  ] : [])].join('-');
}

export function personHead(look: PersonLook, front: boolean, blink: boolean): PixelBuffer {
  if (look.role === 'coach') return managerHead(front, blink, look.skin);
  const { skin, hair } = look;
  if (look.player) return groundsHead({ ...look.player, skin, hair }, front, blink, undefined, { jersey: look.shirt, trim: look.trim });
  const cap = look.role === 'groundskeeper' ? 0x696b38 :
    look.supporter === 'cap' ? mix(look.trim, 0x344451, 0.3) : undefined;
  const head = look.role === 'physio' ? 'ponytail' : 'short';
  return groundsHead({ skin, hair, head, beard: false }, front, blink, cap === undefined ? undefined : { color: cap });
}

export function personFrameName(dir: CharDir, frame: FigureFrame): string {
  return `${dir}${frame === null ? 'i' : frame}`;
}

/** Left edge of a frame in the strip atlas. */
export function personFrameX(dir: CharDir, frame: FigureFrame): number {
  const offset = typeof frame === 'number' ? 1 + frame :
    frame === 'blink' ? 1 + CHAR_WALK_FRAMES : frame === 'work' ? 2 + CHAR_WALK_FRAMES : 0;
  return (CHAR_DIRS.indexOf(dir) * PERSON_FRAMES_PER_DIR + offset) * CHAR_W;
}

/** One person's strip atlas (16×32 cells). */
export function personAtlas(look: PersonLook): PixelBuffer {
  const atlas = new PixelBuffer(CHAR_W * CHAR_DIRS.length * PERSON_FRAMES_PER_DIR, CHAR_H);
  const pixels = new Uint32Array(atlas.data.buffer);
  const front = personHead(look, true, false);
  const blink = personHead(look, true, true);
  const back = personHead(look, false, false);
  for (const [dir, mirror] of [['n', 'w'], ['e', 's']] as const) {
    for (const f of PERSON_FRAMES) {
      const left = personFrameX(dir, f);
      const right = personFrameX(mirror, f);
      if (dir === 'n' && f === 'blink') {
        // The back-facing blink uses the standing art in both directions.
        for (let y = 0; y < CHAR_H; y++) {
          const row = y * atlas.w;
          const standing = row + personFrameX(dir, null);
          const mirroredStanding = row + personFrameX(mirror, null);
          pixels.copyWithin(row + left, standing, standing + CHAR_W);
          pixels.copyWithin(row + right, mirroredStanding, mirroredStanding + CHAR_W);
        }
        continue;
      }
      const head = facesCamera(dir) ? (f === 'blink' ? blink : front) : back;
      const frame = new Uint32Array(figureFrame(look, dir, f, head).data.buffer);
      for (let y = 0; y < CHAR_H; y++) {
        const row = y * atlas.w;
        const start = y * CHAR_W;
        pixels.set(frame.subarray(start, start + CHAR_W), row + left);
        for (let x = 0; x < CHAR_W; x++) pixels[row + right + x] = frame[start + CHAR_W - 1 - x]!;
      }
    }
  }
  return atlas;
}

// ── Props and emotes ────────────────────────────────────────────────────────

const OUTLINE = 0x1c1424;

function barbell(): PixelBuffer {
  const b = new PixelBuffer(16, 7);
  b.fillRect(1, 3, 14, 1, 0x9aa0aa); // bar
  b.fillRect(0, 1, 2, 5, 0x3a3f4d); // plates
  b.fillRect(14, 1, 2, 5, 0x3a3f4d);
  b.fillRect(2, 2, 1, 3, 0x59606e);
  b.fillRect(13, 2, 1, 3, 0x59606e);
  return b;
}

function bed(): PixelBuffer {
  const b = new PixelBuffer(24, 12);
  b.fillRect(2, 3, 20, 6, 0xdfe8ee);
  b.fillRect(2, 8, 20, 2, 0x8fa4b4);
  b.fillRect(2, 3, 5, 5, 0x6fb7c9); // pillow end
  b.outline(OUTLINE);
  return b;
}

function cloud(): PixelBuffer {
  const b = new PixelBuffer(11, 9);
  b.fillRect(2, 1, 6, 4, 0xb9c3d4);
  b.fillRect(0, 2, 11, 3, 0xb9c3d4);
  b.fillRect(1, 1, 3, 1, 0xdfe6f0);
  b.fillRect(2, 5, 1, 2, 0x4b8fe0); // rain drops
  b.fillRect(5, 6, 1, 2, 0x4b8fe0);
  b.fillRect(8, 5, 1, 2, 0x4b8fe0);
  b.outline(OUTLINE);
  return b;
}

function cross(): PixelBuffer {
  const b = new PixelBuffer(9, 9);
  b.fillRect(3, 1, 3, 7, 0xe4453b);
  b.fillRect(1, 3, 7, 3, 0xe4453b);
  b.outline(0xf7f4ec);
  return b;
}

/** Texture keys for the props/emotes drawn beside people. */
export const LIFE_PROPS = {
  barbell: 'life-barbell',
  bed: 'life-bed',
  cloud: 'life-emote-cloud',
  cross: 'life-emote-cross',
} as const;

export function lifePropTextures(): { key: string; buf: PixelBuffer }[] {
  return [
    { key: LIFE_PROPS.barbell, buf: barbell() },
    { key: LIFE_PROPS.bed, buf: bed() },
    { key: LIFE_PROPS.cloud, buf: cloud() },
    { key: LIFE_PROPS.cross, buf: cross() },
  ];
}

export { CHAR_FOOT_Y, CHAR_H, CHAR_W };
