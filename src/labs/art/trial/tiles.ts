import { drawMiss, MISS_WIDTH, MISS_HEIGHT } from './missEffects';
import type { MissFrame } from './miss';
import type Phaser from 'phaser';
import { PixelBuffer } from '../../../art/pixel';
import { CONTACT_H, CONTACT_W } from '../../../art/prototype/contact';
import type { ContactLayout } from '../../../match/view/contactLayout';
import { drawPair, type Wearer } from './duo';
import { HEIGHT, WIDTH } from '../../../art/prototype/player';
import type { PitchPicture } from './pose';
import { MatchArtRegistry } from '../../../scenes/matchArt';
import { readFrame, storeFrame, type StoredFrame } from './codec';
import { drawFrame, frameKey, type HeadStore, type Size, type Uniform } from './frame';
import { Primer } from './prime';
import { inFront, overlap, reveal, soften, type Sight, type Surface } from './sight';
import { FrameStore } from './store';
import { paintBench } from '../../../art/match/bench';
import { drawSeated } from './seated';
import type { BenchFrame, OfficialFrame } from '../../../scenes/matchOfficials';
import { drawOfficial } from './officials';

interface Tile {
  key: string;
  canvas: Phaser.Textures.CanvasTexture;
  image: ImageData;
  pixels: PixelBuffer;
  last?: string;
  mask?: string;
}

export interface TrialOptions {
  direct: boolean;
  warm: boolean;
  reuseHeads?: boolean;
  items: number;
  bytes: number;
}

// A live match's encoded 88 px frames average about 2.3 KB. Leave room so the
// item count binds before the bytes (#1708).
export const DEFAULTS: TrialOptions = { direct: false, warm: false, items: 8192, bytes: 3072 * WIDTH * HEIGHT * 4 };

/** One canvas and its staging buffer for each used slot. Paused frames upload nothing. */
export class Tiles {
  private readonly registry: MatchArtRegistry;
  private readonly slots = new Map<string, Tile>();
  readonly frames: FrameStore<StoredFrame>;
  private readonly heads?: HeadStore;
  private readonly primer?: Primer;
  private uploaded = 0;
  private painted = 0;
  private paintMs = 0;
  private uploadMs = 0;
  private decoded = 0;
  private indexed = 0;
  private peakKey = 0;
  private closed = false;
  private scratch?: ImageData;
  private masked = 0;
  private restored = 0;

  constructor(private readonly scene: Phaser.Scene, readonly size: Size, private readonly options: TrialOptions) {
    this.registry = new MatchArtRegistry(scene);
    // Heads borrow from the frame allowance, including when the lab sets a tiny cache.
    const reuse = size === 88 && options.reuseHeads && !options.direct;
    const headBytes = 60 * 64 * 4;
    const items = reuse ? Math.min(48, Math.floor(options.items / 4), Math.floor(options.bytes / (8 * headBytes))) : 0;
    const bytes = items * headBytes;
    if (items) this.heads = new FrameStore(items, bytes);
    this.frames = new FrameStore(options.items - items, options.bytes - bytes);
    if (options.warm && !options.direct) this.primer = new Primer(this.frames);
  }

  private tile(slot: string, width: number, height: number) {
    if (this.closed) throw new Error('The match art has been released');
    let tile = this.slots.get(slot);
    if (!tile) {
      const key = this.registry.canvas('lab-chibi-' + slot, width, height);
      if (!this.scene.textures.exists(key)) throw new Error('No canvas available for the trial');
      const canvas = this.scene.textures.get(key) as Phaser.Textures.CanvasTexture;
      const image = canvas.getContext().createImageData(width, height);
      tile = { key, canvas, image, pixels: new PixelBuffer(width, height, image.data) };
      this.slots.set(slot, tile);
    }
    return tile;
  }

  prepare(slot: string, person: Uniform, p: PitchPicture, half: number) {
    const tile = this.tile(slot, this.size, HEIGHT * this.size / WIDTH);
    const key = frameKey(person, p, half, this.size);
    if (tile.last === key) return tile.key;
    this.primer?.request({ person, picture: p, half, epoch: this.frames.epoch, size: this.size });
    return this.submit(tile, key, () => drawFrame(person, p, half, this.size, this.heads));
  }

  // Only simultaneous misses need separate wide canvases, regardless of who missed.
  miss(index: number, person: Uniform, m: MissFrame) {
    const tile = this.tile('miss-' + index, MISS_WIDTH, MISS_HEIGHT);
    const key = JSON.stringify(['miss', person.id, m.reaction, m.highlight, m.frame, m.back, m.fend, m.back && m.left]);
    if (tile.last === key) return tile.key;
    return this.submit(tile, key, () => drawMiss(person, m));
  }

  pair(layout: ContactLayout, wearer: Wearer, facing: 'front' | 'back') {
    const k = this.size / WIDTH, pose = layout.pose;
    const tile = this.tile('pair', CONTACT_W * k, CONTACT_H * k);
    const key = JSON.stringify(['pair', this.size, facing, layout.left, pose,
      wearer(pose.carrier.player).id, ...pose.defenders.map(d => wearer(d.player).id)]);
    if (tile.last === key) return tile.key;
    return this.submit(tile, key, () => drawPair(pose, wearer, facing, layout.left, this.size));
  }

  /** Empty seats and changes of occupant share one canvas per side. */
  bench(frame: BenchFrame, cast: ReadonlyMap<string, Uniform>) {
    const scale = this.size / WIDTH;
    const slot = 'bench-' + frame.side;
    const tile = this.tile(slot, frame.width * scale, frame.height * scale);
    const key = JSON.stringify([slot, this.size, frame.who]);
    if (tile.last === key) return tile.key;
    return this.submit(tile, key, () => {
      const people = frame.seats.map((_, i) => {
        const who = frame.who[i];
        if (!who) return null;
        const person = cast.get(who);
        if (!person) throw new Error('Missing seated player');
        return drawSeated(person, this.size);
      });
      return paintBench(frame.seats, people, frame.kit, scale).buf;
    });
  }

  /** One tile per official. Their looks and kit are fixed for this fixture. */
  official(frame: OfficialFrame) {
    const slot = frame.role === 'referee' ? 'referee' : 'judge-' + frame.index;
    const tile = this.tile(slot, this.size, HEIGHT * this.size / WIDTH);
    const pose = frame.role === 'referee' ? [frame.signal, frame.frame, frame.stride, frame.arm] : [frame.pose, frame.jog];
    const key = JSON.stringify([slot, this.size, frame.facing, ...pose]);
    if (tile.last === key) return tile.key;
    return this.submit(tile, key, () => drawOfficial(frame, this.size));
  }

  private submit(tile: Tile, key: string, paint: () => PixelBuffer) {
    this.peakKey = Math.max(this.peakKey, key.length);
    const then = performance.now();
    const hit = this.options.direct ? undefined : this.frames.get(key);
    if (hit) {
      readFrame(hit, tile.pixels);
      this.decoded++;
    } else {
      const raw = paint();
      this.painted++;
      if (!this.options.direct) {
        const packed = storeFrame(raw);
        if (packed.format === 'indexed') this.indexed++;
        this.frames.put(this.frames.epoch, key, packed);
      }
      tile.image.data.set(raw.data);
    }
    const drawn = performance.now();
    this.paintMs += drawn - then;
    // A failed upload must never let a partially replaced canvas count as a hit.
    delete tile.last;
    delete tile.mask;
    tile.canvas.getContext().putImageData(tile.image, 0, 0);
    tile.canvas.refresh();
    this.uploadMs += performance.now() - drawn;
    this.uploaded++;
    tile.last = key;
    return tile.key;
  }

  protect(slot: string, sprite: Surface, ball: Sight, clear?: { slot: string; sprite: Surface; scoring?: boolean }) {
    const tile = this.slots.get(slot);
    if (!tile) return;
    const a = inFront(sprite, ball);
    const at = clear && overlap(sprite, clear.sprite, clear.scoring);
    if (!a && !at && !tile.mask) return;
    const shirt = at && clear && this.slots.get(clear.slot);
    let key = a ? a.x + '/' + a.y + (a.gathering ? '/g' : '') : '';
    if (at && shirt) key += '/shirt/' + at.x + '/' + at.y + '/' + at.step + '/' + shirt.last;
    if (key === tile.mask) return;
    const ctx = tile.canvas.getContext(), original = tile.image;
    const then = performance.now();
    if (key) {
      const scratch = this.scratch ??= ctx.createImageData(original.width, original.height);
      let changed = !!a && soften(original.data, scratch.data, original.width, a);
      if (at && shirt) changed = reveal(original.data, scratch.data, original.width, shirt.image.data, at, changed);
      if (changed) {
        ctx.putImageData(scratch, 0, 0);
        tile.canvas.refresh();
        tile.mask = key;
        this.masked++;
        this.uploaded++;
        this.uploadMs += performance.now() - then;
        return;
      }
    }
    if (!tile.mask) return;
    ctx.putImageData(original, 0, 0);
    tile.canvas.refresh();
    delete tile.mask;
    this.restored++;
    this.uploaded++;
    this.uploadMs += performance.now() - then;
  }

  report() {
    const textures = this.slots.size;
    let textureBytes = 0;
    for (const tile of this.slots.values()) textureBytes += tile.image.data.byteLength;
    return {
      masked: this.masked, restored: this.restored, scratchBytes: this.scratch?.data.byteLength ?? 0,
      textures, textureBytes, stagingBytes: textureBytes, peakKey: this.peakKey,
      heads: this.heads?.stats(),
      worker: this.primer?.report(), cache: this.frames.stats(), uploaded: this.uploaded, painted: this.painted,
      decoded: this.decoded, indexed: this.indexed, paintMs: this.paintMs, uploadMs: this.uploadMs,
    };
  }

  close(shutdown: boolean) {
    if (this.closed) return;
    this.closed = true;
    this.slots.clear();
    this.primer?.close();
    this.frames.close();
    this.heads?.close();
    // Like MatchScene, wait for Phaser to finish destroying game objects on shutdown.
    if (shutdown) setTimeout(() => this.registry.destroy(), 0);
    else this.registry.destroy();
  }
}
