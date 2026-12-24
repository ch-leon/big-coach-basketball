// src/fx/particles.ts — pooled particle effects for key moments (BAK-201, WU-14).
//
// attachGroundsFx(scene), called by a scene in its create() — coin sparkle on positive money, dust puff on
//                            facility placement, premiership confetti.
//
// Design (ARCHITECTURE §7 + spec BAK-201):
//   • Uses the boot-generated 'particle-square' texture; generated locally here
//     (guarded by textures.exists) if absent so we never edit BootScene.
//   • Emitters are created ONCE, kept idle/pooled, and reused via explode()/
//     start()/stop() — never created per event. Each has a bounded
//     maxAliveParticles; per-scene subtotals stay ≤ MAX_LIVE_PARTICLES.
//   • Idempotent attach: a prior handle stored on scene.data is destroyed first.
//   • Full teardown on the scene 'shutdown' event: every bus subscription is
//     unsubscribed and every emitter destroyed, leaving nothing running.
//
// Pure math (world mapping + cap allocation) lives in ./particleMath so it is
// unit-testable in the node env (Phaser can't import there). We re-export it.
import Phaser from 'phaser';
import { screenDensity } from '../world/viewport';
import { GRID_H, TILE_W } from '../config';
import { bus } from '../core/events';
import { GROUNDS_CAPS, facilityToWorld } from './particleMath';

export { MAX_LIVE_PARTICLES, GROUNDS_CAPS, totalCaps, facilityToWorld } from './particleMath';

const KEY_PARTICLE = 'particle-square'; // ARCHITECTURE §7

/** Handle returned to the caller so it can force teardown independently. */
export interface FxHandle {
  destroy(): void;
}

/** scene.data key under which the active handle is stored (idempotency guard). */
const DATA_KEY = 'nrlFxHandle';

const CONFETTI_TINTS = [0xff3b3b, 0x3b8bff, 0xffd23b, 0x3bd47a, 0xff7ad4, 0xffffff];

/** A no-op handle used when we cannot attach (e.g. missing texture). */
const NOOP_HANDLE: FxHandle = { destroy: () => {} };

/**
 * Ensure the 'particle-square' texture exists. If BootScene already generated
 * it (§7) this is a no-op. Returns false (with a warning) only if we somehow
 * cannot provide one — callers then no-op rather than throw.
 */
function ensureParticleTexture(scene: Phaser.Scene): boolean {
  if (scene.textures.exists(KEY_PARTICLE)) return true;
  try {
    const size = 4;
    const gfx = scene.add.graphics();
    gfx.fillStyle(0xffffff, 1); // white so per-emitter tints read true
    gfx.fillRect(0, 0, size, size);
    gfx.generateTexture(KEY_PARTICLE, size, size);
    gfx.destroy();
    return scene.textures.exists(KEY_PARTICLE);
  } catch {
    console.warn('[particles] could not generate particle-square texture; FX disabled');
    return false;
  }
}

/** Destroy any FX handle previously attached to this scene (idempotent attach). */
function clearExisting(scene: Phaser.Scene): void {
  const prior = scene.data?.get(DATA_KEY) as FxHandle | undefined;
  if (prior) prior.destroy();
}

// ── Grounds FX ───────────────────────────────────────────────────────────────

/**
 * Attach club-grounds particle effects. Subscribes to money / facility / season
 * events for sparkle, dust and confetti respectively.
 */
export function attachGroundsFx(scene: Phaser.Scene): FxHandle {
  clearExisting(scene);
  if (!ensureParticleTexture(scene)) return NOOP_HANDLE;

  // Use the same centring offset as GroundsScene.
  const offsetX = GRID_H * (TILE_W / 2);
  const uiDepth = 100_000; // confetti/sparkle sit above everything in the scene
  const cam = scene.cameras.main;

  // Coin sparkle burst near the HUD money corner (idle, reused). Screen-anchored.
  const coinSparkle = scene.add.particles(0, 0, KEY_PARTICLE, {
    lifespan: 800,
    speed: { min: 40, max: 120 },
    scale: { start: 1.4, end: 0 },
    tint: [0xffe680, 0xffd23b, 0xfff4c0],
    gravityY: 160,
    emitting: false,
    maxAliveParticles: GROUNDS_CAPS.coinSparkle,
  });
  coinSparkle.setDepth(uiDepth);

  // Grey dust puff at a placed facility's iso position (idle, reused).
  const dustPuff = scene.add.particles(0, 0, KEY_PARTICLE, {
    lifespan: 600,
    speed: { min: 20, max: 70 },
    scale: { start: 1.8, end: 0 },
    tint: [0x9a9a9a, 0xb5b5b5, 0x808080],
    alpha: { start: 0.8, end: 0 },
    gravityY: -20,
    emitting: false,
    maxAliveParticles: GROUNDS_CAPS.dustPuff,
  });
  dustPuff.setDepth(uiDepth);

  // Full-screen premiership confetti (idle; started for 3s on a premiership).
  const confetti = scene.add.particles(0, 0, KEY_PARTICLE, {
    x: { min: 0, max: cam.width },
    y: -10,
    lifespan: 3000,
    frequency: 40,
    quantity: 2,
    speedY: { min: 60, max: 160 },
    speedX: { min: -40, max: 40 },
    rotate: { min: 0, max: 360 },
    scale: { start: 2, end: 1 },
    tint: CONFETTI_TINTS,
    gravityY: 60,
    emitting: false,
    maxAliveParticles: GROUNDS_CAPS.confetti,
  });
  confetti.setScrollFactor(0); // screen-space full-screen effect
  confetti.setDepth(uiDepth);

  const emitters = [coinSparkle, dustPuff, confetti];

  const onMoney = (p: { delta: number }): void => {
    if (p.delta <= 0) return;
    const hud = document.querySelector<HTMLElement>('[data-hud="money"]');
    if (!hud) return; // HUD not mounted → skip rather than throw (spec)
    const r = hud.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    // Map the HUD money corner (CSS px, so canvas px times the density, #627) into world space.
    const d = screenDensity();
    const world = cam.getWorldPoint((r.left + r.width / 2) * d, (r.top + r.height / 2) * d);
    coinSparkle.explode(GROUNDS_CAPS.coinSparkle, world.x, world.y);
  };

  const onFacility = (f: { x: number; y: number }): void => {
    const w = facilityToWorld(f.x, f.y, offsetX);
    dustPuff.explode(GROUNDS_CAPS.dustPuff, w.x, w.y);
  };

  const onSeason = (p: { premiership: boolean }): void => {
    if (!p.premiership) return;
    confetti.start();
    scene.time.delayedCall(3000, () => confetti.stop());
  };

  const offs: Array<() => void> = [
    bus.on('money:changed', onMoney),
    bus.on('facility:placed', onFacility),
    bus.on('season:ended', onSeason),
  ];

  return makeHandle(scene, offs, emitters);
}

// ── Shared teardown wiring ───────────────────────────────────────────────────

/**
 * Common teardown wiring (spec-explicit): unsubscribe every bus handler, destroy
 * every emitter, detach the shutdown listener. Registered on the scene
 * 'shutdown' event and returned as the handle's destroy() for forced teardown.
 */
function makeHandle(
  scene: Phaser.Scene,
  offs: Array<() => void>,
  emitters: Phaser.GameObjects.Particles.ParticleEmitter[],
): FxHandle {
  let done = false;
  const teardown = (): void => {
    if (done) return;
    done = true;
    offs.forEach((fn) => fn()); // bus.on returns an unsubscribe fn
    emitters.forEach((e) => e.destroy());
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, teardown);
    if (scene.data?.get(DATA_KEY) === handle) scene.data.remove(DATA_KEY);
  };
  const handle: FxHandle = { destroy: teardown };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, teardown);
  scene.data?.set(DATA_KEY, handle);
  return handle;
}
