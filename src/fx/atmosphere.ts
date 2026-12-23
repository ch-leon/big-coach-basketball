// src/fx/atmosphere.ts — match-day atmosphere layer (GitHub #16): rain / wind,
// dusk / night lighting, and the stands' reaction to tries and big hits.
//
// One attach call from MatchScene.create(), after attachMatchFx():
//   attachMatchAtmosphere(scene, { weather, fixture })
//
// What it draws (all pure numbers/textures come from src/art/match/atmosphere):
//   • Light map — a low-res multiply image over the whole stadium (LINEAR
//     filtered so it reads as smooth light, not blocks): a pool of light on the
//     pitch falling off toward darker stands. Dusk is warm/mauve, night navy.
//     Rain cools + darkens any grade, plus a grey haze wash (desaturation).
//   • Additive glows on the floodlight banks and along the grandstand's boxes
//     and seat rows.
//   • Rain — screen-space slanted streaks (scrollFactor 0, spawn zone follows
//     the camera zoom) + tiny splashes on the visible ground.
//   • Wind — drifting leaves / grass clippings and faint gust lines.
//   • Crowd FX — streamers thrown up from the scoring side's seats on a try
//     (smaller for a big hit) and, at dusk/night, camera-phone flashes.
//
// Pooled like src/fx/particles.ts: every emitter is created once with a bounded
// maxAliveParticles (ATMOS_CAPS; with MATCH_CAPS it stays ≤ MAX_LIVE_PARTICLES)
// and torn down with every bus subscription on scene shutdown. Honours
// prefers-reduced-motion (less rain, no splashes / phone flashes), and follows a
// change to it during the match.
//
// Depths (ARCHITECTURE §7; MatchScene's front crowd is 60 000):
//   splashes -80 100 (on the ground, under player shadows at -80 000)
//   < light map 70 000 < haze 70 500 < glows 71 000
//   < crowd streamers/flashes 72 000 < rain/wind 80 000.
import Phaser from 'phaser';
import { bus } from '../core/events';
import { getState, type Fixture, type WeatherKind } from '../core/state';
import type { MatchEvent } from '../sim/events';
import type { WindDirection } from '../match/league/weather';
import { PixelBuffer, toTexture } from '../art/pixel';
import {
  RAIN_ANGLE,
  atmosphereGrade,
  atmosphereParticles,
  cachedLightmap,
  drawGlow,
  drawGust,
  drawLeaf,
  drawRainSplash,
  drawRainStreaks,
  floodlightRamp,
  gradeIsNeutral,
  lightsOnMs,
  lightingForFixture,
  type AtmosphereGrade,
  type Lighting,
} from '../art/match/atmosphere';
import {
  CLASSIC_GROUND,
  FLOODLIGHT_TOWERS,
  backStandTiers,
  backStandWindowBand,
  crowdSeats,
  floodlightLamps,
  standProfile,
  type GroundLook,
} from '../art/match/stadium';
import { isoProject, isoUnproject } from '../art/match/iso3d';
import { shirtForSeat, shirtSide } from '../art/match/crowd';
import { reducedMotionQuery } from '../match/view/impact';
import { FIELD_LONG, FIELD_WIDE, colorToInt, fieldOffsetX } from '../scenes/matchField';

export const DEPTH_SPLASH = -80_100;
export const DEPTH_LIGHTMAP = 70_000;
export const DEPTH_HAZE = 70_500;
export const DEPTH_GLOW = 71_000;
export const DEPTH_CROWD_FX = 72_000;
export const DEPTH_WEATHER = 80_000;

const KEY_GLOW = 'atm-glow';
const KEY_RAIN = 'atm-rain';
const KEY_SPLASH = 'atm-splash';
const KEY_LEAF = 'atm-leaf';
const KEY_GUST = 'atm-gust';
const KEY_DOT = 'atm-dot';
const DATA_KEY = 'nrlAtmosHandle';

// Autumn leaves, straw and the odd chip wrapper — warm/pale so they read on grass.
const LEAF_TINTS = [0xe0a030, 0xc87828, 0xf0d070, 0xa85a20, 0xe8e0c0, 0xd8c060, 0xffffff];

export interface AtmosphereOptions {
  weather?: WeatherKind | undefined;
  wind?: () => WindDirection;
  fixture?: Fixture | undefined;
  /** Season for the lighting hash; read from GameState when omitted. */
  season?: number;
  /** Override prefers-reduced-motion (tests / settings); fixed for the match. */
  reducedMotion?: boolean;
  /** The ground on screen. Omitted, the lights and streamers use the full stand. */
  ground?: GroundLook;
}

export interface AtmosphereHandle {
  readonly lighting: Lighting;
  readonly grade: AtmosphereGrade;
  destroy(): void;
}

let serial = 0;

function currentSeason(): number {
  try {
    return getState().season;
  } catch {
    return 1;
  }
}

/** Shared (session-lifetime) white textures; tiny, so never freed. */
function ensureTextures(scene: Phaser.Scene): void {
  const make = (key: string, buf: PixelBuffer, linear = false): void => {
    if (scene.textures.exists(key)) return;
    toTexture(scene, key, buf);
    if (linear) scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  };
  make(KEY_GLOW, drawGlow(64), true);
  make(KEY_RAIN, drawRainStreaks());
  make(KEY_SPLASH, drawRainSplash());
  make(KEY_LEAF, drawLeaf());
  make(KEY_GUST, drawGust());
  const dot = new PixelBuffer(2, 2);
  dot.fillRect(0, 0, 2, 2, 0xffffff);
  make(KEY_DOT, dot);
}

type Pt = { x: number; y: number };

/** Random spawn point inside what the camera shows, in scrollFactor-0 space. */
function screenZone(cam: Phaser.Cameras.Scene2D.Camera, padLeft: number, padRight: number, padTop: number): Phaser.Types.GameObjects.Particles.RandomZoneSource {
  return {
    getRandomPoint(p: Phaser.Types.Math.Vector2Like) {
      // scrollFactor-0 objects still zoom about the camera centre, so the
      // visible region shrinks/grows by 1/zoom around it.
      const vw = cam.width / cam.zoom;
      const vh = cam.height / cam.zoom;
      p.x = cam.width / 2 - vw / 2 - padLeft + Math.random() * (vw + padLeft + padRight);
      p.y = cam.height / 2 - vh / 2 - padTop + Math.random() * (vh + padTop);
      return p;
    },
  };
}

/**
 * Attach the atmosphere layer to a match scene. Idempotent per scene; tears
 * itself down on scene shutdown.
 */
export function attachMatchAtmosphere(scene: Phaser.Scene, opts: AtmosphereOptions = {}): AtmosphereHandle {
  (scene.data?.get(DATA_KEY) as AtmosphereHandle | undefined)?.destroy();

  const weather: WeatherKind = opts.weather ?? 'clear';
  const lighting = lightingForFixture(opts.fixture, opts.season ?? currentSeason());
  const grade = atmosphereGrade(weather, lighting);
  const motion = opts.reducedMotion === undefined ? reducedMotionQuery() : undefined;
  let reduced = opts.reducedMotion ?? !!motion?.matches;
  let budget = atmosphereParticles(weather, lighting, reduced);
  const offsetX = fieldOffsetX();
  const look = opts.ground ?? CLASSIC_GROUND;
  const cam = scene.cameras.main;

  ensureTextures(scene);

  const objects: Phaser.GameObjects.GameObject[] = [];
  const ownTextures: string[] = [];
  const offs: Array<() => void> = [];
  const timers: Phaser.Time.TimerEvent[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    objects.push(o);
    return o;
  };

  // ── Light ──────────────────────────────────────────────────────────────────
  if (!gradeIsNeutral(grade)) {
    if (grade.pool !== 0xffffff || grade.edge !== 0xffffff) {
      const lm = cachedLightmap(offsetX, grade, 8);
      const key = `atm-lightmap~${++serial}`;
      toTexture(scene, key, lm.buf);
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      ownTextures.push(key);
      add(
        scene.add
          .image(lm.rect.x, lm.rect.y, key)
          .setOrigin(0, 0)
          .setScale(lm.scale)
          .setDepth(DEPTH_LIGHTMAP)
          .setBlendMode(Phaser.BlendModes.MULTIPLY),
      );
      if (grade.haze) {
        add(
          scene.add
            .image(lm.rect.x, lm.rect.y, '__WHITE')
            .setOrigin(0, 0)
            .setDisplaySize(lm.buf.w * lm.scale, lm.buf.h * lm.scale)
            .setTint(grade.haze.color)
            .setAlpha(grade.haze.alpha)
            .setDepth(DEPTH_HAZE),
        );
      }
    }
    const banks = spawnLights(scene, grade, offsetX, add, look);
    // Dusk and night (#673): the floodlights come on bank by bank over the first seconds,
    // from the wall clock. A day fixture, and reduced motion, have them as they were;
    // reduced motion turned on part-way brings them straight to full.
    if (lighting !== 'day' && !reduced && banks.length > 0) {
      const t0 = scene.time.now;
      const full = lightsOnMs(FLOODLIGHT_TOWERS.length);
      const step = (): void => {
        const ms = reduced ? full : scene.time.now - t0;
        for (const b of banks) b.o.setAlpha(b.alpha * floodlightRamp(ms, b.bank));
        if (ms >= full) scene.events.off(Phaser.Scenes.Events.UPDATE, step);
      };
      step();
      scene.events.on(Phaser.Scenes.Events.UPDATE, step);
      offs.push(() => scene.events.off(Phaser.Scenes.Events.UPDATE, step));
    }
  }

  // ── Weather emitters ───────────────────────────────────────────────────────
  // Keep screen weather readable when the camera pulls back, with some depth at close zoom.
  const screenScale = (min: number, max: number): { onEmit: () => number } => ({
    onEmit: () => (min + Math.random() * (max - min)) / Math.sqrt(cam.zoom),
  });
  let weatherFx: Phaser.GameObjects.GameObject[] = [];
  const weatherAdd = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    weatherFx.push(o);
    return o;
  };
  const spawnWeather = (): void => {
    // The old set goes first, so a rebuild never holds two sets of particles.
    weatherFx.forEach((o) => o.destroy());
    weatherFx = [];
    if (budget.rain > 0) {
      const rain = weatherAdd(
        scene.add.particles(0, 0, KEY_RAIN, {
          emitZone: { type: 'random', source: screenZone(cam, 0, 64, 76) },
          lifespan: { min: 280, max: 420 },
          angle: { min: RAIN_ANGLE - 1.5, max: RAIN_ANGLE + 1.5 },
          speed: reduced ? { min: 350, max: 460 } : { min: 475, max: 675 },
          scale: screenScale(0.83, 1.22),
          alpha: { start: 0.56, end: 0.18 },
          tint: [0xe4ecf6, 0xbdcfe6, 0xffffff],
          frequency: 16,
          quantity: Math.max(1, Math.ceil((budget.rain * 16) / 350)),
          maxAliveParticles: budget.rain,
        }),
      );
      rain.setScrollFactor(0).setDepth(DEPTH_WEATHER);
    }
    if (budget.splash > 0) {
      const ground = {
        getRandomPoint(p: Phaser.Types.Math.Vector2Like) {
          const v = cam.worldView;
          for (let i = 0; i < 6; i++) {
            p.x = v.x + Math.random() * v.width;
            p.y = v.y + Math.random() * v.height;
            const g = isoUnproject(p.x, p.y, offsetX);
            if (g.gx > 0 && g.gx < FIELD_LONG && g.gy > 0 && g.gy < FIELD_WIDE) return p;
          }
          p.y = -1e6; // nothing on the ground in view this time — spawn off-world
          return p;
        },
      };
      weatherAdd(
        scene.add.particles(0, 0, KEY_SPLASH, {
          emitZone: { type: 'random', source: ground },
          lifespan: { min: 155, max: 220 },
          scaleX: { start: 0.45, end: 1.18, ease: 'Sine.easeOut' },
          scaleY: { start: 0.7, end: 0.46 },
          alpha: { start: 0.76, end: 0, ease: 'Quad.easeIn' },
          tint: 0xcde6f7,
          frequency: 36,
          quantity: 2,
          maxAliveParticles: budget.splash,
        }),
      ).setDepth(DEPTH_SPLASH);
    }
    if (budget.leaves > 0) {
      const bearing = 27; // field length on the isometric screen
      const along = (spread: number): { onEmit: () => number } => ({
        onEmit: () => bearing + (opts.wind?.() === -1 ? 180 : 0) + (Math.random() - 0.5) * spread,
      });
      const fade = (t: number): number => Math.min(1, t * 6, (1 - t) * 2);
      const zone = screenZone(cam, 36, 36, 26);
      weatherAdd(
        scene.add.particles(0, 0, KEY_LEAF, {
          emitZone: { type: 'random', source: zone },
          lifespan: { min: 1050, max: 1850 },
          angle: along(28),
          speed: reduced ? { min: 95, max: 150 } : { min: 120, max: 220 },
          accelerationY: reduced ? 0 : { min: -105, max: 50 },
          rotate: reduced ? bearing : {
            onEmit: () => 0,
            onUpdate: (p, _k, t) => 300 * t + 42 * Math.sin(0.016 * p.life * t),
          },
          scaleX: screenScale(0.95, 1.65),
          scaleY: reduced ? 0.86 : {
            onEmit: () => 0.75,
            onUpdate: (p, _k, t) => p.scaleX * (0.36 + 0.64 * Math.abs(Math.sin(0.013 * p.life * t))),
          },
          alpha: { onEmit: () => 0, onUpdate: (_p, _k, t) => fade(t) * 0.82 },
          tint: LEAF_TINTS,
          frequency: reduced ? 100 : 48,
          quantity: 1,
          maxAliveParticles: budget.leaves,
        }),
      )
        .setScrollFactor(0)
        .setDepth(DEPTH_WEATHER);
      weatherAdd(
        scene.add.particles(0, 0, KEY_GUST, {
          emitZone: { type: 'random', source: zone },
          lifespan: { min: 490, max: 750 },
          angle: along(0),
          speed: reduced ? { min: 210, max: 310 } : { min: 270, max: 440 },
          rotate: bearing,
          scaleX: screenScale(1.1, 2.25),
          scaleY: screenScale(0.7, 1),
          alpha: { onEmit: () => 0, onUpdate: (_p, _k, t) => fade(t) * 0.48 },
          frequency: reduced ? 130 : 65,
          quantity: 1,
          maxAliveParticles: budget.gusts,
        }),
      )
        .setScrollFactor(0)
        .setDepth(DEPTH_WEATHER);
    }
  };
  spawnWeather();
  if (motion) {
    const onMotion = (): void => {
      if (motion.matches === reduced) return;
      reduced = motion.matches;
      budget = atmosphereParticles(weather, lighting, reduced);
      spawnWeather();
    };
    motion.addEventListener?.('change', onMotion);
    offs.push(() => motion.removeEventListener?.('change', onMotion));
  }

  // ── Crowd reaction FX ──────────────────────────────────────────────────────
  const home = scene.data?.get('home') as { clubId?: string; colors?: [string, string] } | undefined;
  const away = scene.data?.get('away') as { clubId?: string; colors?: [string, string] } | undefined;
  const seats = { home: [] as Pt[], away: [] as Pt[], all: [] as Pt[] };
  for (const seat of crowdSeats(look)) {
    if (seat.layer !== 'back') continue; // the stands that face the camera
    const w = isoProject(seat.gx, seat.gy, seat.z, offsetX);
    const pt = { x: w.x, y: w.y - 18 }; // a fan's head (crowd.ts: waist-up, 20 px)
    seats.all.push(pt);
    const side = shirtSide(shirtForSeat(seat));
    if (side) seats[side].push(pt);
  }
  const pick = (list: Pt[]): Pt | undefined => list[Math.floor(Math.random() * list.length)];
  const streamer = (tint: number[]) =>
    add(
      scene.add.particles(0, 0, KEY_DOT, {
        lifespan: { min: 800, max: 1200 },
        speedX: { min: -35, max: 35 },
        speedY: { min: -140, max: -60 },
        gravityY: 230,
        scale: { start: 1.6, end: 0.9 },
        tint,
        emitting: false,
        maxAliveParticles: Math.floor(budget.standBurst / 2),
      }),
    ).setDepth(DEPTH_CROWD_FX);
  const homeTint = home?.colors ? colorToInt(home.colors[0]) : 0xffd23b;
  const awayTint = away?.colors ? colorToInt(away.colors[0]) : 0x3b8bff;
  const streamers = {
    home: streamer([homeTint, home?.colors ? colorToInt(home.colors[1]) : 0xffffff, 0xffffff]),
    away: streamer([awayTint, away?.colors ? colorToInt(away.colors[1]) : 0xffffff, 0xffffff]),
  };
  const flashes = add(
    scene.add.particles(0, 0, KEY_DOT, {
      lifespan: { min: 80, max: 150 },
      scale: { start: 1.3, end: 0.8 },
      alpha: { start: 1, end: 0.2 },
      tint: 0xffffff,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
      maxAliveParticles: budget.flashes,
    }),
  ).setDepth(DEPTH_CROWD_FX);

  const flashAt = (list: Pt[]): void => {
    const p = pick(list);
    if (p) flashes.emitParticleAt(p.x, p.y - 2, 1);
  };
  if (lighting !== 'day') {
    timers.push(
      scene.time.addEvent({
        delay: 100,
        loop: true,
        callback: () => {
          if (Math.random() < budget.flashesPerSec / 10) flashAt(seats.all);
        },
      }),
    );
  }

  const homeId = home?.clubId ?? (scene as unknown as { homeId?: string }).homeId;
  const onEvent = (ev: MatchEvent): void => {
    if (ev.kind !== 'try' && ev.kind !== 'big-hit') return;
    const side = ev.teamId === homeId ? 'home' : 'away';
    const list = seats[side].length > 0 ? seats[side] : seats.all;
    const bursts = ev.kind === 'try' ? 10 : 4;
    for (let i = 0; i < bursts; i++) {
      const p = pick(list);
      if (p) streamers[side].emitParticleAt(p.x, p.y, ev.kind === 'try' ? 2 : 1);
    }
    if (ev.kind === 'try' && lighting !== 'day' && !reduced) {
      // A ripple of phone flashes from the celebrating bay over ~1.5s.
      timers.push(scene.time.addEvent({ delay: 110, repeat: 13, callback: () => { if (!reduced) flashAt(list); } }));
    }
  };
  offs.push(bus.on('match:event', onEvent));

  // ── Teardown ───────────────────────────────────────────────────────────────
  let done = false;
  const teardown = (): void => {
    if (done) return;
    done = true;
    offs.forEach((off) => off());
    timers.forEach((t) => t.remove(false));
    objects.forEach((o) => o.destroy());
    weatherFx.forEach((o) => o.destroy());
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, teardown);
    if (scene.data?.get(DATA_KEY) === handle) scene.data.remove(DATA_KEY);
    // Deferred a tick (like MatchArtRegistry) so nothing still references it.
    const textures = scene.textures;
    setTimeout(() => ownTextures.forEach((k) => textures.exists(k) && textures.remove(k)), 0);
  };
  const handle: AtmosphereHandle = { lighting, grade, destroy: teardown };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, teardown);
  scene.data?.set(DATA_KEY, handle);
  return handle;
}

/** A light that comes on with its floodlight bank: the object, its full alpha, and which bank. */
interface BankLight {
  o: { setAlpha(alpha: number): unknown };
  alpha: number;
  bank: number;
}

/** Floodlight and grandstand glows, grouped by bank for the switch-on. */
function spawnLights(
  scene: Phaser.Scene,
  grade: AtmosphereGrade,
  offsetX: number,
  add: <T extends Phaser.GameObjects.GameObject>(o: T) => T,
  ground: GroundLook = CLASSIC_GROUND,
): BankLight[] {
  const lamps = floodlightLamps(offsetX);
  const banks: BankLight[] = [];
  /** The grandstand's own lights come on with the last bank. */
  const last = FLOODLIGHT_TOWERS.length - 1;

  if (grade.standGlow > 0) {
    const strip = (seg: { a: Pt; b: Pt }, thick: number, alpha: number, tint: number): void => {
      const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
      const img = add(
        scene.add
          .image((seg.a.x + seg.b.x) / 2, (seg.a.y + seg.b.y) / 2, KEY_GLOW)
          .setDisplaySize(len * 1.08, thick)
          .setRotation(Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x))
          .setTint(tint)
          .setAlpha(alpha)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH_GLOW),
      );
      banks.push({ o: img, alpha, bank: last });
    };
    if (standProfile(ground).far !== null) strip(backStandWindowBand(offsetX, ground), 34, grade.standGlow * 0.55, 0xffdc9a);
    strip(backStandTiers(offsetX, ground), standProfile(ground).far === null ? 50 : 90, grade.standGlow * 0.32, 0xfff0d0);
  }

  if (grade.glow > 0) {
    lamps.forEach((lamp, i) => {
      const halo = grade.glow * 0.5;
      const core = Math.min(1, grade.glow * 1.1);
      banks.push({
        o: add(scene.add.image(lamp.x, lamp.y, KEY_GLOW).setDisplaySize(230, 230).setTint(grade.lampColor).setAlpha(halo).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH_GLOW)),
        alpha: halo,
        bank: i,
      });
      banks.push({
        o: add(scene.add.image(lamp.x, lamp.y, KEY_GLOW).setDisplaySize(52, 44).setTint(0xffffff).setAlpha(core).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH_GLOW)),
        alpha: core,
        bank: i,
      });
    });
  }
  return banks;
}
