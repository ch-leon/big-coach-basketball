import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { afterEach, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../../src/core/events';
import type { MatchRunReply } from '../../../src/match/league/match';
import { NINES } from '../../../src/match/league/rules';
import { LivePlayback, type LivePlaybackScene } from '../../../src/match/view/livePlayback';
import type { MatchEvent, TeamSheet } from '../../../src/sim/events';
import { playMatchesInWorker, type MatchJob } from '../../../src/systems/matchJobs';
import { mountMatchOverlay, unmountMatchOverlay } from '../../../src/ui/screens/matchOverlay';
import { StubNode, stubDocument } from '../../ui/stubDom';
import type Phaser from 'phaser';

/** The layer setup needs a scene, while the real playback runs in Node. */
const noop: unknown = new Proxy(function () {}, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => 0 : noop,
  apply: () => noop,
});
function scene(): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({ sprite: { x: 0, y: 0, flipX: false }, place() {}, play() {}, fade() {}, setSpriteVisible() {} });
  const base = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }),
    focus: { carrier() {} },
  };
  return new Proxy(base, { get: (target, key) => key in target ? Reflect.get(target, key) : noop }) as unknown as LivePlaybackScene & Phaser.Scene;
}

class OverlayNode extends StubNode {
  dataset: Record<string, string> = {};
  getBoundingClientRect() { return { left: 16, top: 12, right: 330, bottom: 60 }; }
}

function setupOverlayDom() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  stubDocument();
  const doc = document as unknown as Record<string, unknown>;
  doc.createElement = (tag: string) => new OverlayNode(tag);
  doc.createElementNS = (_ns: string, tag: string) => new OverlayNode(tag);
  doc.querySelector = () => null;
  Object.assign(document.documentElement.style, { removeProperty: () => '' });
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
}

afterEach(() => {
  unmountMatchOverlay();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const POSITIONS = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] as const;

function sheet(clubId: string, lowScoring = false): TeamSheet {
  return {
    clubId, name: clubId, attack: 60, defense: 60, kicking: 60, fitness: 60, colors: ['#111', '#eee'],
    ...(lowScoring ? { tactics: { attack: 'grind', defence: 'compressed' } } as const : {}),
    roster: POSITIONS.map((position, i) => ({
      name: `${clubId} ${position} ${i}`,
      position,
      stats: lowScoring
        ? { speed: 25, strength: 70, stamina: 95, handling: 30, kicking: 15, footyIQ: 75 }
        : { speed: 60, strength: 60, stamina: 50, handling: 60, kicking: 60, footyIQ: 60 },
    })),
  };
}

/** Bridge the real worker entry point and real lane through the Node test boundary. */
async function setupWorker() {
  let omitClock = false;
  let deliver: (() => void) | undefined;
  const workerScope = {
    onmessage: null as ((ev: { data: MatchJob[] }) => void) | null,
    postMessage(_data: MatchRunReply[]) {},
  };
  vi.stubGlobal('self', workerScope);
  await import('../../../src/systems/matchWorker');
  vi.stubGlobal('Worker', class {
    onmessage: ((ev: { data: MatchRunReply[] }) => void) | null = null;
    postMessage(jobs: MatchJob[]) {
      workerScope.postMessage = results => {
        const data = omitClock ? results.map(result => {
          const { finalClock: _clock, ...oldResult } = result;
          return oldResult;
        }) : results;
        omitClock = false;
        deliver = () => this.onmessage?.({ data: structuredClone(data) });
      };
      workerScope.onmessage!({ data: structuredClone(jobs) });
    }
    terminate() {}
  });
  return {
    send: (job: MatchJob) => playMatchesInWorker([job], 1_000, 'skip').then(([result]) => result!),
    deliver: () => deliver!(),
    omitNextClock: () => { omitClock = true; },
  };
}

function playUntil(pb: LivePlayback, done: () => boolean) {
  for (let frame = 0; !done() && !pb.finished; frame++) {
    if (frame >= 7_000) throw new Error('The fixture did not reach the requested point');
    pb.update(100);
  }
}

const beforeGoldenPoint = (pb: LivePlayback) => pb.half === 2 && (pb.controlPicture.clock?.seconds ?? 0) >= 65;
const duringGoldenPoint = (pb: LivePlayback) => pb.half === 3 && (pb.controlPicture.clock?.seconds ?? 0) >= 10;

it('keeps the full-time clock and period through local and worker Skip', async () => {

  replayBeforeRunningLines();
  setupOverlayDom();
  const worker = await setupWorker();
  const fixture = { homeId: 'H', awayId: 'A', round: 1 };
  const cases = [
    { seed: 0, lowScoring: false, clock: '05:00', period: 2, score: '15 – 10' },
    { seed: 61, lowScoring: false, clock: '01:00', period: 'gp', score: '11 – 10' },
    { seed: 12, lowScoring: true, clock: '04:00', period: 'gp', score: '0 – 0' },
  ] as const;

  for (const match of cases) {
    const home = sheet('H', match.lowScoring), away = sheet('A', match.lowScoring);
    const atEachPhase = match.period === 2 ? [beforeGoldenPoint] : [beforeGoldenPoint, duringGoldenPoint];

    async function finish(mode: 'watch' | 'local Skip' | 'worker Skip', at?: (pb: LivePlayback) => boolean) {
      const overlay = mountMatchOverlay({ home, away, weather: 'clear', halfMinutes: NINES.halfMinutes });
      const clock = vi.spyOn(overlay, 'setClock');
      const events: MatchEvent[] = [];
      const finishes: Events['match:finished'][] = [];
      const offEvent = bus.on('match:event', event => events.push(event));
      const offFinished = bus.on('match:finished', end => finishes.push(end));
      const pb = new LivePlayback(scene(), {
        home, away, seed: match.seed, goldenPoint: true, fixture, overlay, weather: 'clear',
        calls: [], speed: 8, closeUpDone() {}, ...(mode === 'worker Skip' ? { skipElsewhere: worker.send } : {}),
      });

      try {
        playUntil(pb, () => !!at?.(pb));
        if (at) {
          expect(at(pb)).toBe(true);
          expect(pb.finished).toBe(false);
          pb.skip();
          if (mode === 'worker Skip') {
            pb.skip();
            worker.deliver();
            await Promise.resolve();
            await Promise.resolve();
            worker.deliver();
            pb.skip();
          }
        }
        const lastClock = clock.mock.lastCall;
        pb.update(100);
        expect(pb.finished).toBe(true);
        expect(finishes).toHaveLength(1);
        expect(events.filter(ev => ev.kind === 'full-time')).toHaveLength(1);
        expect(events).toEqual(finishes[0]?.result.events);
        const dom = document.body as unknown as OverlayNode;
        const read = (selector: string) => dom.querySelectorAll(selector)[0]?.textContent;
        return {
          display: { clock: read('.nrl-mo-clock'), label: read('.nrl-mo-half'), score: read('.nrl-mo-score'), lastClock },
          result: finishes[0]?.result,
        };
      } finally {
        pb.destroy();
        overlay.destroy();
        offEvent();
        offFinished();
      }
    }

    const watched = await finish('watch');
    expect(watched.display).toMatchObject({ clock: match.clock, label: 'FT', score: match.score });
    expect(watched.display.lastClock?.[1]).toBe(match.period);
    for (const at of atEachPhase) {
      expect(await finish('local Skip', at)).toEqual(watched);
      const skipped = await finish('worker Skip', at);
      expect(skipped.result).toEqual(watched.result);
      expect.soft(skipped.display, `seed ${match.seed} at ${at.name}`).toEqual(watched.display);
    }

    if (match.seed === 61) {
      worker.omitNextClock();
      const legacy = await finish('worker Skip', beforeGoldenPoint);
      expect(legacy.display).toMatchObject({ clock: '03:35', label: 'FT', score: match.score });
      expect(legacy.result).toEqual(watched.result);
    }
  }
}, 60_000);
