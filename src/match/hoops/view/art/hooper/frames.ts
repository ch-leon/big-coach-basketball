// src/match/hoops/view/art/hooper/frames.ts — painted frames, kept. Twenty players in three
// views, both ways, over ninety-odd frames is thousands of pictures, so nothing is painted
// until it is first on screen, and what is kept is bounded: the least recently seen go
// first. The bounded store and its packing are the rugby match's own (labs/art/trial/
// store.ts and codec.ts); a packed frame is about 3 KB against 50 KB unpacked.
import { PixelBuffer } from '../../../../../art/pixel';
import { readFrame, storeFrame, type StoredFrame } from '../../../../../labs/art/trial/codec';
import { FrameStore } from '../../../../../labs/art/trial/store';
import { FRAME_H, FRAME_W, hooperHead, paintHooper, type Hooper } from './body';
import { holding, reel, type HooperPicture } from './picture';
import { hooperPose } from './poses';

/** Room for a whole game's worth of pictures, both benches included (about 6,300 to 6,800, nearly 16 MB), and a ceiling on their memory. */
export const LIMITS = { frames: 8192, bytes: 16 * 1024 * 1024, heads: 120 } as const;

/** A name for everything painted into a player that isn't his pose: the same name, the same art. */
export function hooperTag(h: Hooper): string {
  return JSON.stringify([h.strip.side, h.number, h.look, h.strip.kit, h.strip.piping]);
}

/** One picture's key: two pictures that would paint the same pixels share it. */
export function pictureKey(p: HooperPicture): string {
  const loose = p.anim === 'dribble' || p.anim === 'defend';
  return `${p.anim}${p.anim === 'dribble' ? p.handle ?? '' : ''}${loose && p.moving ? '+' : ''}/${reel(p.anim, p.frame)}/${p.view}${p.left ? '<' : '>'}${holding(p) ? 'b' : ''}${p.blink && p.view !== 'back' ? 'z' : ''}`;
}

/** New pictures painted in one frame, and the most frames a man keeps the one he has on because of it. */
export const PAINT = { most: 3, wait: 2 } as const;

/** What a man's canvas has on it: the picture's key, whose it is, whether the ball is in it, and the frames he has been kept waiting for the next. */
export interface Worn {
  shown: string;
  man: Hooper | null;
  ball: boolean;
  waited: number;
}

export class HooperFrames {
  private readonly frames: FrameStore<StoredFrame>;
  private readonly heads: FrameStore<{ pixels: PixelBuffer; bytes: number }>;
  /** Short stand-ins for the tags, so a key stays short. */
  private readonly tags = new Map<string, string>();
  private readonly known = new WeakMap<Hooper, string>();
  painted = 0;
  /** How many more may be painted this frame. */
  private left = Infinity;

  constructor(limits: { frames: number; bytes: number; heads: number } = LIMITS) {
    this.frames = new FrameStore(limits.frames, limits.bytes);
    this.heads = new FrameStore(limits.heads, limits.heads * 60 * 64 * 4);
  }

  /** The key a player's picture is kept under. */
  key(h: Hooper, p: HooperPicture): string {
    let id = this.known.get(h);
    if (id === undefined) {
      const tag = hooperTag(h);
      id = this.tags.get(tag);
      if (id === undefined) this.tags.set(tag, (id = '#' + this.tags.size.toString(36)));
      this.known.set(h, id);
    }
    return `${id} ${pictureKey(p)}`;
  }

  /** A new frame of the match. `all`: every picture is wanted at once (a seek, a step). */
  begin(all: boolean): void {
    this.left = all ? Infinity : PAINT.most;
  }

  /**
   * The key of the picture to put on a canvas now, or null to leave what is on it: it is the same
   * one, or it isn't painted and can wait. It can't for another man's, nor when the ball has come
   * into his hands or left them: the ball would be drawn nowhere, or twice.
   */
  next(on: Worn, h: Hooper, p: HooperPicture): string | null {
    const key = this.key(h, p);
    if (key === on.shown) return null;
    const ball = holding(p);
    if (!this.frames.has(key)) {
      if (this.left <= 0 && on.waited < PAINT.wait && on.man === h && on.ball === ball) {
        on.waited++;
        return null;
      }
      this.left--;
    }
    on.shown = key;
    on.man = h;
    on.ball = ball;
    on.waited = 0;
    return key;
  }

  /** Fill `out` (FRAME_W × FRAME_H) with a player's picture, painting it if it isn't kept. */
  read(h: Hooper, p: HooperPicture, out: PixelBuffer, key = this.key(h, p)): void {
    if (out.w !== FRAME_W || out.h !== FRAME_H) throw new Error('A hooper frame is ' + FRAME_W + ' x ' + FRAME_H);
    const kept = this.frames.get(key);
    if (kept) return readFrame(kept, out);
    const raw = paintHooper(h, p, { blink: !!p.blink, face: this.face(h, p, key) });
    this.painted++;
    this.frames.put(this.frames.epoch, key, storeFrame(raw));
    out.data.set(raw.data);
  }

  /** One face, blink and expression in one view is one drawing, whatever the body is doing. */
  private face(h: Hooper, p: HooperPicture, key: string): PixelBuffer {
    const pose = hooperPose(h.look, p);
    const name = `${key.slice(0, key.indexOf(' '))} ${p.view} ${pose.mouth ?? ''} ${pose.hairSway} ${p.blink ? 'z' : ''}`;
    const kept = this.heads.get(name);
    if (kept) return kept.pixels;
    const pixels = hooperHead(h, p, pose, !!p.blink);
    this.heads.put(this.heads.epoch, name, { pixels, bytes: pixels.data.byteLength });
    return pixels;
  }

  stats(): { painted: number; kept: number; bytes: number; heads: number; evicted: number } {
    const f = this.frames.stats();
    return { painted: this.painted, kept: f.size, bytes: f.bytes, heads: this.heads.stats().size, evicted: f.evictions };
  }

  clear(): void {
    this.frames.reset();
    this.heads.reset();
  }
}
