import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bus } from '../../../src/core/events';
import { createNewGame } from '../../../src/core/state';
import { AudioEngine } from '../../../src/fx/audio';
import { attachMatchFx } from '../../../src/fx/particles';
import type { VoiceCommentary } from '../../../src/fx/voiceCommentary';
import { sideSheet } from '../../../src/match/balance/measure';
import type { CallInput } from '../../../src/match/league/calls';
import { runMatch } from '../../../src/match/league/match';
import { NINES } from '../../../src/match/league/rules';
import { LivePlayback, type LivePlaybackOptions, type LivePlaybackScene, type SkipJob } from '../../../src/match/view/livePlayback';
import { LiveView } from '../../../src/match/view/liveView';
import { momentumShapes, momentumWindow, type MomentumEvent } from '../../../src/match/view/momentum';
import { installLiveMatch, type LiveMatchNative } from '../../../src/native/liveMatch';
import type { MatchEvent } from '../../../src/sim/events';
import { mountMatchOverlay, unmountMatchOverlay } from '../../../src/ui/screens/matchOverlay';
import { StubNode, stubDocument } from '../../ui/stubDom';
import type Phaser from 'phaser';

vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));

const noop: unknown = new Proxy(function () {}, {
  get: (_t, p) => p === Symbol.toPrimitive ? () => 0 : noop,
  apply: () => noop,
});
function scene(overrides: Record<string, unknown> = {}): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({
    sprite: { x: 0, y: 0, flipX: false },
    place() {}, play() {}, fade() {}, setSpriteVisible() {},
  });
  const base = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {}, centerOn() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }),
    focus: { carrier() {} },
    sideColors: { home: 0xffffff, away: 0 },
    ...overrides,
  };
  return new Proxy(base, { get: (t, p) => p in t ? (t as Record<string | symbol, unknown>)[p] : noop }) as unknown as LivePlaybackScene & Phaser.Scene;
}

class PageNode extends StubNode {
  dataset: Record<string, string> = {};
  getBoundingClientRect() { return { left: 16, top: 12, right: 330, bottom: 60 }; }
}

const page = (): PageNode => document.body as unknown as PageNode;
const node = (selector: string) => page().querySelector(selector);
const word = (selector: string) => node(selector)?.textContent;
const fixture = { round: 1, homeId: 'H', awayId: 'A' };
const home = sideSheet('H', { rating: 60 }), away = sideSheet('A', { rating: 60 });
const overlayFor = (h = home, a = away) => mountMatchOverlay({ home: h, away: a, weather: 'clear', halfMinutes: NINES.halfMinutes, mine: 'home' });

beforeEach(() => {
  createNewGame('Quiet match resume', 14);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  stubDocument();
  const doc = document as unknown as Record<string, unknown>;
  doc.createElement = (tag: string) => new PageNode(tag);
  doc.createElementNS = (_ns: string, tag: string) => new PageNode(tag);
  doc.querySelector = () => null;
  Object.assign(document.documentElement.style, { removeProperty: () => '' });
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  unmountMatchOverlay();
  bus.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const options = (seed: number, overrides: Partial<LivePlaybackOptions> = {}): LivePlaybackOptions => ({
  home, away, seed, weather: 'clear', calls: [], speed: 8,
  fixture, goldenPoint: true, overlay: overrides.overlay === undefined ? overlayFor() : overrides.overlay, closeUpDone() {}, ...overrides,
});

it('stages a kick-off without drawing or advancing the match before the opening frame', () => {
  const surface = scene();
  const view = new LiveView(surface);
  const draw = vi.spyOn(view, 'draw');
  const pb = new LivePlayback(surface, options(14, { art: { view, onStep() {} }, deferKickoffDraw: true }));
  try {
    expect(draw).not.toHaveBeenCalled();
    pb.drawOpeningFrame();
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw.mock.calls[0]![1].tick).toBe(0);
    expect(pb.recordedEvents).toEqual([]);
  } finally {
    pb.destroy();
  }
});

function watchUntil(pb: LivePlayback, done: () => boolean) {
  for (let i = 0; !pb.finished && !done(); i++) {
    expect(i).toBeLessThan(7000);
    pb.update(100);
  }
}

function voice() {
  const offer = vi.fn();
  return { offer, handle: { offer, flush() {}, setSpeed() {}, destroy() {}, stop() {} } as unknown as VoiceCommentary };
}

function overlayState() {
  return {
    score: word('.nrl-mo-score'),
    clock: word('.nrl-mo-clock'),
    half: word('.nrl-mo-half'),
    stats: word('.nrl-mo-stats-body'),
    momentum: node('.nrl-mo-momentum')?.getAttribute('aria-label'),
  };
}

// A match whose checkpoint (2nd half, 100 s in) includes a real penalty. Seed 5 did until the
// rev 41 sprint second wind and bigger tank; seed 1 does on rev 41.
const RESUME_SEED = 1;

it('restores a late match quietly, then delivers the same live events, commentary and result', async () => {
  const calls: CallInput[] = [];
  const uninterrupted: MatchEvent[] = [];
  const finals = vi.fn();
  bus.on('match:finished', finals);
  const save = vi.fn<NonNullable<LivePlaybackOptions['onProgress']>>(() => true);
  const watchedSpeech = voice();
  const baselineOpts = options(RESUME_SEED, { coachSide: 'home', calls, speed: 4, onProgress: save, voice: watchedSpeech.handle });
  const baseline = new LivePlayback(scene(), baselineOpts);
  const minuteAt = () => {
    const { half, seconds } = baseline.controlPicture.clock!;
    return (half - 1) * NINES.halfMinutes + seconds / 60;
  };
  const momentum: MomentumEvent[] = [];
  const offBaseline = bus.on('match:event', event => {
    uninterrupted.push(event);
    momentum.push({ at: minuteAt(), kind: event.kind, teamId: event.teamId });
  });
  baseline.setSpeed(8);
  watchUntil(baseline, () => baseline.call('home', 'hit-up') === null);
  watchUntil(baseline, () => baseline.half === 2 && (baseline.controlPicture.clock?.seconds ?? 0) >= 100);
  expect(baseline.saveProgress()).toBe(true);
  const [savedCalls, savedTick, , , savedSpeed] = structuredClone(save.mock.lastCall!);
  expect(savedTick).toBe(baseline.tick);
  expect(savedSpeed).toBe(8);
  // The hit-up, after the marker that holds the coach's specials for his call (specials.md).
  expect(savedCalls).toEqual([{ tick: 1, side: 'home', call: 'specials-held' }, expect.objectContaining({ side: 'home', call: 'hit-up' })]);
  const recorded = baseline.recordedEvents.slice();
  // Read the score off the uninterrupted game, so an engine revision doesn't re-pin it.
  expect(recorded.filter(e => e.kind === 'try').length).toBeGreaterThan(1);
  const { home: homeScore, away: awayScore } = baseline.controlPicture.score!;
  node('.nrl-mo-scoreboard')!.click();
  const display = overlayState();
  expect(display).toMatchObject({ score: homeScore + ' – ' + awayScore, clock: '04:10', half: '2H' });
  expect(display.stats).toContain('Calls paid off');
  const chip = word('.nrl-mo-tackle');
  expect(chip).toMatch(/^(Your|Their) ball · (TACKLE|LAST TACKLE)/);
  const possession = baseline.inPossession;
  const tackle = baseline.controlTackle;
  const { clock } = baseline.controlPicture;
  const momentumSamples = momentumWindow(momentum, home.clubId, minuteAt());
  expect(new Set(momentumSamples.map(sample => sample.value)).size).toBeGreaterThan(1);
  const tallies = structuredClone(baseline.calls);
  watchedSpeech.offer.mockClear();
  watchUntil(baseline, () => false);
  expect(finals).toHaveBeenCalledTimes(1);
  const baselineFinal = finals.mock.lastCall![0].result;
  finals.mockClear();
  offBaseline();
  baseline.destroy();
  baselineOpts.overlay!.destroy();

  const startMatch = vi.fn<LiveMatchNative['startMatch']>(async () => ({ started: true }));
  const updateMatch = vi.fn<LiveMatchNative['updateMatch']>(async () => {});
  const stopTicker = installLiveMatch({
    bus, native: { startMatch, updateMatch, endMatch: async () => {}, isAvailable: async () => ({ available: true }) },
    halfMinutes: () => NINES.halfMinutes, onMatchLeft() {},
  });
  bus.emit('match:started', { fixture, home, away, live: { seed: RESUME_SEED, weather: 'clear', coachSide: 'home', resumeAt: savedTick } });
  const posted: MatchEvent[] = [];
  bus.on('match:event', event => posted.push(event));
  const penalties = vi.fn();
  const payoffs = vi.fn();
  const goalLineStands = vi.fn();
  const notices = vi.fn();
  bus.on('match:penalty', penalties);
  bus.on('match:call-paid', payoffs);
  bus.on('match:goal-line-stand', goalLineStands);
  bus.on('ui:notify', notices);
  const speech = voice();
  const audio = new AudioEngine();
  const playSfx = vi.spyOn(audio, 'playSfx');
  audio.subscribeBus();
  const particles = Array.from({ length: 5 }, () => ({
    explode: vi.fn(), emitParticleAt: vi.fn(), setDepth() {}, stop() {}, destroy() {},
  }));
  const data = new Map<string, unknown>([['home', home], ['away', away]]);
  let emitter = 0;
  const resumeScene = scene({
    data: { get: data.get.bind(data), set: data.set.bind(data), remove: data.delete.bind(data) },
    events: { once() {}, off() {} },
    textures: { exists: () => true },
    add: { particles: () => particles[emitter++], graphics: () => noop, text: () => noop },
  });
  const fx = attachMatchFx(resumeScene);
  const onCallResult = vi.fn();
  const onProgress = vi.fn(() => true);
  const resumeOpts = options(RESUME_SEED, {
    resumeAt: savedTick, calls: [...savedCalls], speed: savedSpeed!, coachSide: 'home', voice: speech.handle, onCallResult, onProgress,
  });
  const replay = vi.spyOn(resumeOpts.overlay!, 'offerReplay');
  const resumed = new LivePlayback(resumeScene, resumeOpts);
  // The checkpoint includes a real penalty, which has no corresponding recorder event.
  const { runner } = resumed as unknown as { runner: { history: readonly { kind: string }[] } };
  expect(runner.history.some(e => e.kind === 'penalty')).toBe(true);
  await Promise.resolve();
  vi.advanceTimersByTime(0);

  expect.soft(posted).toHaveLength(0);
  expect.soft(playSfx).not.toHaveBeenCalled();
  for (const particle of particles) {
    expect.soft(particle.explode).not.toHaveBeenCalled();
    expect.soft(particle.emitParticleAt).not.toHaveBeenCalled();
  }
  for (const listener of [speech.offer, penalties, payoffs, goalLineStands, notices, onCallResult, onProgress, replay]) {
    expect.soft(listener).not.toHaveBeenCalled();
  }
  expect.soft(node('.nrl-mo-banner')?.hidden).toBe(true);
  expect.soft(node('.nrl-mo-replay')).toBeNull();
  node('.nrl-mo-scoreboard')!.click();
  expect.soft(overlayState()).toEqual(display);
  expect.soft(node('.nrl-mo-tackle')?.hidden).toBe(false);
  expect.soft(word('.nrl-mo-tackle')).toBe(chip);
  expect.soft(resumed.inPossession).toBe(possession);
  expect.soft(resumed.controlTackle).toBe(tackle);
  const sparkline = node('.nrl-mo-momentum')!;
  const [, , width, height] = sparkline.getAttribute('viewBox')!.split(' ').map(Number);
  const expectedMomentum = momentumShapes(momentumSamples, width!, height!);
  const plotted = sparkline.querySelectorAll('.nrl-mo-momentum-fill').map(shape => shape.getAttribute('points'));
  expect.soft(plotted).toEqual(expect.arrayContaining([expectedMomentum.home, expectedMomentum.away]));
  expect.soft(resumed.controlPicture.clock).toEqual(clock);
  expect.soft(resumed.calls).toEqual(tallies);
  expect.soft(resumed.recordedEvents).toEqual(recorded);
  expect.soft(resumed.getSpeed()).toBe(8);
  expect.soft(resumed.canPark()).toBe(true);
  expect.soft(resumed.controlsAvailable).toBe(true);
  const currentTicker = {
    homeScore, awayScore, state: 'live', half: 'second', minute: 4,
    clock: "2nd half 4'", moment: 'Match resumed', pose: 'carry',
  };
  expect.soft(startMatch).toHaveBeenCalledTimes(1);
  expect.soft(startMatch).toHaveBeenCalledWith({ attributes: expect.any(Object), content: currentTicker });
  expect.soft(updateMatch).not.toHaveBeenCalled();

  posted.length = 0;
  updateMatch.mockClear();
  watchUntil(resumed, () => posted.length > 0);
  const remaining = uninterrupted.slice(recorded.length);
  expect(posted[0]).toEqual(remaining[0]);
  await Promise.resolve();
  watchUntil(resumed, () => false);
  expect([...recorded, ...posted]).toEqual(uninterrupted);
  expect(speech.offer.mock.calls).toEqual(watchedSpeech.offer.mock.calls);
  resumed.update(100);
  expect(finals).toHaveBeenCalledTimes(1);
  expect(finals).toHaveBeenCalledWith({ beatMs: expect.any(Number), fixture, result: baselineFinal });
  expect(word('.nrl-mo-score')).toBe(`${baselineFinal.homeScore} – ${baselineFinal.awayScore}`);
  expect(playSfx).toHaveBeenCalled();
  expect(onProgress).toHaveBeenCalled();
  const alerts = updateMatch.mock.calls.filter(([update]) => update.alert);
  expect(alerts).toEqual([[{
    alert: expect.objectContaining({ title: 'Full time' }),
    content: expect.objectContaining({ homeScore: baselineFinal.homeScore, awayScore: baselineFinal.awayScore, state: 'full-time' }),
  }]]);
  stopTicker();
  resumed.destroy();
  audio.dispose();
  fx.destroy();
}, 30_000);

it.each(['local', 'worker'] as const)('keeps %s Skip available after resume', async route => {
  const seed = 5;
  const save = vi.fn<NonNullable<LivePlaybackOptions['onProgress']>>(() => true);
  const watched = new LivePlayback(scene(), options(seed, { coachSide: 'home', overlay: null, onProgress: save }));
  watchUntil(watched, () => watched.call('home', 'hit-up') === null);
  watchUntil(watched, () => watched.tick >= 4_000);
  expect(watched.saveProgress()).toBe(true);
  const [calls, resumeAt] = structuredClone(save.mock.lastCall!);
  expect(calls).toEqual([{ tick: 1, side: 'home', call: 'specials-held' }, expect.objectContaining({ side: 'home', call: 'hit-up' })]);
  expect(calls[1]!.tick).toBeLessThan(resumeAt);
  watched.destroy();
  const result = runMatch(home, away, { seed, weather: 'clear', goldenPoint: true, calls: [...calls] });
  expect(result.calls?.made[0]).toBe(1);
  const posted = vi.fn();
  const finished = vi.fn();
  bus.on('match:event', posted);
  bus.on('match:finished', finished);
  const skipElsewhere = vi.fn(async (job: SkipJob) => {
    const transferred = structuredClone(job);
    return structuredClone(runMatch(transferred.home, transferred.away, transferred.opts));
  });
  const pb = new LivePlayback(scene(), options(seed, {
    resumeAt, calls: [...calls], coachSide: 'home',
    ...(route === 'worker' ? { skipElsewhere } : {}),
  }));
  const recorded = pb.recordedEvents.slice();
  expect(recorded.length).toBeGreaterThan(0);
  expect(posted).not.toHaveBeenCalled();

  pb.skip();
  await Promise.resolve();
  expect(pb.finished).toBe(true);
  expect([...recorded, ...posted.mock.calls.map(([event]) => event)]).toEqual(result.events);
  expect(finished).toHaveBeenCalledTimes(1);
  expect(finished).toHaveBeenCalledWith({ fixture, result, skipped: true });
  expect(word('.nrl-mo-score')).toBe(`${result.homeScore} – ${result.awayScore}`);
  expect(skipElsewhere).toHaveBeenCalledTimes(route === 'worker' ? 1 : 0);
  // Skip hands the coach's specials back to the rule (specials.md), so the worker plays them as the rule would.
  if (route === 'worker') expect(skipElsewhere.mock.lastCall![0].opts.calls).toEqual([...calls, expect.objectContaining({ side: 'home', call: 'specials-auto' })]);
  pb.destroy();
}, 30_000);
