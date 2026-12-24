// Spoken commentary keeps the tactic counter on a tagged clean bust
// (#468, #662, #815). Step live playback to the identified clean busts.
// The tagged clean busts are found on seeds recorded on the 100m field.
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { LivePlayback, type LivePlaybackScene } from '../../../src/match/view/livePlayback';
import { sideSheet } from '../../../src/match/balance/measure';
import { applyTuning } from '../../../src/match/league/tuning';
import type { VoiceCommentary } from '../../../src/fx/voiceCommentary';
import type { TeamTactics } from '../../../src/match/league/presets';
import type { SimEvent } from '../../../src/match/core/snapshot';

const noop: unknown = new Proxy(function () {}, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });

function fakeScene(): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({ sprite: { x: 0, y: 0, flipX: false }, place() {}, play() {} });
  const base = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }),
    focus: { carrier() {} },
    sideColors: { home: 0xffffff, away: 0 },
  };
  return new Proxy(base, { get: (t, p) => (p in t ? (t as Record<string | symbol, unknown>)[p] : noop) }) as unknown as LivePlaybackScene & Phaser.Scene;
}

/** Step the live playback to `tick` and return what that tick said. */
function hear(home: Partial<TeamTactics>, away: Partial<TeamTactics>, seed: number, tick: number): { event: SimEvent; heard: string[] } {
  const heard: string[] = [];
  const voice = {
    setSpeed() {}, destroy() {},
    offer(_key: string, text: string) { heard.push(text); },
  } as unknown as VoiceCommentary;
  const pb = new LivePlayback(fakeScene(), {
    home: sideSheet('H', { rating: 70, tactics: home }),
    away: sideSheet('A', { rating: 70, tactics: away }),
    seed, weather: 'clear', calls: [], speed: 8, keyMoments: () => false, fixture: undefined, overlay: null, voice, closeUpDone: () => {},
  });
  const runner = (pb as unknown as { runner: { step(): void; finished: boolean; tick: number; cur: { events: SimEvent[] } } }).runner;
  try {
    let from = 0;
    while (!runner.finished && runner.tick < tick) {
      from = heard.length;
      runner.step();
    }
    const event = runner.cur.events.find(e => e.kind === 'break-tackle' && e.detail !== 'wrestle' && e.duel);
    expect(runner.tick).toBe(tick);
    expect(event).toBeTruthy();
    return { event: event!, heard: heard.slice(from) };
  } finally {
    pb.destroy();
  }
}

const ALL_OUT: Partial<TeamTactics> = { attack: 'all-out', defence: 'rush' };
const SLIDE: Partial<TeamTactics> = { attack: 'balanced', defence: 'slide' };
const EXPANSIVE: Partial<TeamTactics> = { attack: 'expansive', defence: 'slide' };
const COMPRESSED: Partial<TeamTactics> = { attack: 'balanced', defence: 'compressed' };

describe('a tactic counter survives a tagged clean bust', () => {
  it('keeps the All-out read on a first win', () => {
    replayBeforeRunningLines();
    // Seed 1's first tagged clean bust with the counter read; the older clip uses the pre-scrum and pre-shift rules.
    const { event, heard } = hear(ALL_OUT, SLIDE, 1, 2263);
    expect(event.duel).toBeTruthy();
    expect(heard).toEqual(['All-out breaks through Slide.']);
    const shiftOff = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0 });
    try {
      const old = hear(ALL_OUT, SLIDE, 1, 2480);
      expect(old.heard).toEqual(['All-out breaks through Slide.']);
    } finally { shiftOff(); }
  });

  it('says the Expansive read on a first win', () => {
    replayBeforeRunningLines();
    const { heard } = hear(EXPANSIVE, COMPRESSED, 1, 634);
    expect(heard).toEqual(['Expansive breaks the Compressed line.']);
  });

  it('offers the counter to the voice on both second and later wins', () => {
    replayBeforeRunningLines();
    // Chasing late (#651, engine revision 30) moved seed 21's second win at 7036; seed 1's comes at 5979.
    const second = hear(ALL_OUT, SLIDE, 1, 5979);
    expect(second.heard).toEqual(['All-out gets through the Slide line.']);

    // The fourth-win fixture uses the pre-scrum and pre-shift rules.
    const shiftOff = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0 });
    try {
      const old = hear(ALL_OUT, SLIDE, 2, 5898);
      expect(old.heard).toEqual(['All-out finds a gap in Slide.']);
    } finally { shiftOff(); }
  }, 30_000);
});
