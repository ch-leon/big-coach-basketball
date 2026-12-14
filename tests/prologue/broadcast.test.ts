import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setCommercial } from '../../src/commercial/flags';
import { PROLOGUE_KEY } from '../../src/core/storageKeys';
import { Broadcast, compatibleFinal } from '../../src/prologue/broadcast';
import { answerMick, readPrologue, type Prologue } from '../../src/prologue/session';
import { stubLocalStorage, type MemStorage } from '../commercial/memStorage';

let storage:MemStorage;
const opening:Prologue = {
  id:'000000011234567890123456789abcde', version:1, coachName:'Sam',
  replay:false, choices:[1,0,0,0,1],
};
beforeEach(() => {
  __setCommercial(true);
  storage = stubLocalStorage({[PROLOGUE_KEY]:JSON.stringify(opening)});
});
afterEach(() => {
  __setCommercial(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function read() {
  const saved = readPrologue();
  if (!saved.ok || !saved.run) throw Error('lost Grand Final');
  return saved.run;
}
function recover() {
  const b = new Broadcast(read());
  expect(b.start()).toBe(true);
  const opts = b.options();
  b.scenario.create(opts.seed,opts);
  for (let i=0; i<opts.resumeAt && !b.sim.finished; i++) b.sim.step();
  return b;
}
function save(b:Broadcast) {
  return b.write([],b.sim.tick,[],[],8);
}
function advance(b:Broadcast) {
  while (!b.sim.moment && !b.sim.finished && b.sim.tick < 40000) b.sim.step();
  expect(save(b)).toBe(true);
  return b.sim.moment;
}

describe('the broadcast input log (#1326)',() => {
  it('replays either side of the scuffle, penalty and full time, including rejected writes', () => {
    const b = recover();
    expect(advance(b)).toBe('move');
    const broken = vi.spyOn(storage,'setItem').mockImplementationOnce(() => { throw Error('storage full'); });
    expect(b.choose('move','call',() => save(b))).toBe(false);
    expect(b.sim.moment).toBe('move');
    expect(read().parked?.final).toEqual({});
    expect(b.choose('move','call',() => save(b))).toBe(true);
    expect(b.choose('move','play-on',() => save(b))).toBe(false);
    expect(advance(b)).toBe('half');
    expect(b.choose('plan','switch',() => save(b))).toBe(true);
    expect(advance(b)).toBe('fight');
    const reopened = recover();
    expect(reopened.options().speed).toBe(8);
    expect(reopened.sim.pendingScuffle).toEqual(b.sim.pendingScuffle);
    expect(reopened.sim.moment).toBe('fight');
    reopened.scuffles.decision = {tick:reopened.sim.tick,winner:'home'};
    expect(save(reopened)).toBe(true);
    const whistle = recover();
    expect(whistle.sim.moment).toBe('penalty');
    expect(whistle.choose('penalty','tap',() => save(whistle))).toBe(true);
    expect(whistle.choose('penalty','goal',() => save(whistle))).toBe(false);
    const restarted = recover();
    expect(restarted.sim.moment).toBeNull();
    restarted.sim.step();
    expect(restarted.sim.tickEvents.filter(e => e.kind === 'penalty-choice')).toHaveLength(1);
    expect(restarted.sim.binnedOf('home')).toBe(1);
    expect(save(restarted)).toBe(true);
    const recovered = recover();
    expect(recovered.sim.snapshot()).toEqual(restarted.sim.snapshot());
    expect(advance(recovered)).toBeNull();
    expect(recovered.sim.finished).toBe(true);
    broken.mockImplementationOnce(() => { throw Error('storage full'); });
    expect(recovered.finish(0)).toBe(false);
    expect(read().result).toBeUndefined();
    const last = recover();
    expect(last.sim.points).toEqual(recovered.sim.points);
    expect(last.finish(0)).toBe(true);
    const completed = read();
    expect(completed.parked).toBeUndefined();
    expect(completed.result?.scored).toBe(last.sim.points.home);
    expect(last.finish(0)).toBe(false);
    expect(answerMick(completed).ok).toBe(true);
    expect(answerMick(completed).ok).toBe(false);
    expect(read().answered).toBe(true);
    expect(new Set(storage.writes)).toEqual(new Set([PROLOGUE_KEY]));
  },90000);

  it('starts an incompatible final again and keeps the five choices and coach', () => {
    const b = recover();
    expect(advance(b)).toBe('move');
    const raw = read();
    raw.parked!.halfMinutes = 7;
    storage.setItem(PROLOGUE_KEY,JSON.stringify(raw));
    expect(compatibleFinal(read())).toBe(false);
    const next = recover();
    expect(next.run).toMatchObject(opening);
    expect(next.sim.tick).toBe(0);
    expect(next.run.parked?.scuffles).toEqual({mode:'scripted'});
    expect(next.choices).toEqual({});
  });

  it('rejects a corrupt penalty input that has no referee decision', () => {
    const b = recover();
    b.run.parked!.final = {penalty:'goal'};
    storage.setItem(PROLOGUE_KEY,JSON.stringify(b.run));
    expect(readPrologue().ok).toBe(false);
  });
});
