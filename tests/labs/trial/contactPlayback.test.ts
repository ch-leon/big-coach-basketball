import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { LiveSim } from '../../../src/match/league/live';
import type { Snapshot, SimEvent } from '../../../src/match/core/snapshot';
import type { ContactAnimation } from '../../../src/match/view/contactAnimation';
import type { ContactLayout } from '../../../src/match/view/contactLayout';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { TrialView } from '../../../src/labs/art/trial/view';
import { scene, sheet } from './scene';

type ClipId = 'three' | 'break' | 'strip' | 'offload';
interface Clip { id: ClipId; event: SimEvent; frames: Map<number, Snapshot> }

/** Keep a short ring around chosen events, then only their 40-tick finishes. */
function recordedClips(): Clip[] {
  const sim = new LiveSim(sheet('H'), sheet('A'), 1, { length: { halves: 2, halfMinutes: 5 } });
  const ring = new Map<number, Snapshot>([[sim.tick, sim.snapshot()]]);
  const clips = new Map<ClipId, Clip>();
  const wanted = (event: SimEvent): ClipId | null => {
    if (!event.contact) return null;
    if (event.kind === 'break-tackle') return 'break';
    if (event.kind === 'strip') return 'strip';
    if (event.kind === 'offload') return 'offload';
    return event.kind === 'tackle' && event.contact.defenders.length === 3 ? 'three' : null;
  };

  while (!sim.finished && sim.tick < 30_000 && (clips.size < 4 || [...clips.values()].some(c => sim.tick < c.event.tick + 40))) {
    sim.step();
    const snap = sim.snapshot();
    ring.set(snap.tick, snap);
    ring.delete(snap.tick - 81);
    for (const event of snap.events) {
      const id = wanted(event);
      if (!id || clips.has(id)) continue;
      const frames = new Map<number, Snapshot>();
      const start = event.contact!.startedTick - 1;
      for (let tick = start; tick <= snap.tick; tick++) {
        const frame = ring.get(tick);
        if (frame) frames.set(tick, frame);
      }
      clips.set(id, { id, event, frames });
    }
    for (const clip of clips.values()) {
      if (snap.tick > clip.event.tick && snap.tick <= clip.event.tick + 40) clip.frames.set(snap.tick, snap);
    }
  }
  expect([...clips.keys()].sort()).toEqual(['break', 'offload', 'strip', 'three']);
  return [...clips.values()].sort((a, b) => a.event.tick - b.event.tick);
}

describe('trial chibi contact playback', () => {
  it('joins recorded defenders and finishes real tackles, breaks, strips and offloads', () => {
    replayBeforeRunningLines(); // Recorded before projected running lines (revision 37).
    const clips = recordedClips();
    const sides = { home: sheet('H'), away: sheet('A') };
    const output = scene({ contact: true });
    const view = new TrialView(output.surface, sides);
    view.drawing.select(88);
    const contactPaint = vi.spyOn(view.drawing, 'contact');
    const paints = new Map<string, ReturnType<typeof vi.spyOn>>();
    for (const side of ['home', 'away'] as const) view.drawing.players[side].forEach((actor, slot) => {
      paints.set(`${side}/${slot}`, vi.spyOn(actor, 'paint'));
    });
    const clearPaints = () => paints.forEach(spy => spy.mockClear());
    const pictures = () => [...paints].flatMap(([key, spy]) => spy.mock.lastCall ? [[key, spy.mock.lastCall[0] as PlayerPicture] as const] : []);

    try {
      for (const clip of clips) {
        const facts = clip.event.contact!;
        const joins = facts.joinedTicks!;
        const returned = [...clip.frames.values()].find(s => s.tick > clip.event.tick && !s.contact);
        expect(joins).toHaveLength(facts.defenders.length);
        expect(returned, `${clip.id} should return actors to individual art`).toBeDefined();
        expect(joins).toEqual([...joins].sort((a, b) => a - b));
        let sharedFrames = 0;
        for (let tick = facts.startedTick - 1; tick <= returned!.tick; tick++) {
          const current = clip.frames.get(tick);
          if (!current) throw new Error(`Missing ${clip.id} snapshot at ${tick}`);
          const previous = clip.frames.get(tick - 1) ?? current;
          clearPaints();
          view.draw(previous, current, 1);
          expect([...paints.values()].every(spy => spy.mock.calls.length === 1)).toBe(true);

          const [state, layout] = contactPaint.mock.lastCall ?? [];
          if (current.contact?.startedTick !== facts.startedTick || !state || !layout) continue;
          const expected = facts.defenders.filter((_, i) => joins[i]! <= tick);
          expect(state.joined.map((j: ContactAnimation['joined'][number]) => j.player)).toEqual(expected);
          expect(state.joined.map((j: ContactAnimation['joined'][number]) => j.tick)).toEqual(joins.slice(0, expected.length));
          expect(layout.pose.defenders.map((d: ContactLayout['pose']['defenders'][number]) => d.player)).toEqual(expected);
          expect(view.drawing.report().reason).toBe('trial');
          expect(output.pairSprite.visible).toBe(true);
          const hidden = [...output.actors].filter(([, actor]) => !actor.sprite.visible).map(([key]) => key).sort();
          // After the escape, only the carrier remains in the shared texture.
          // Each tackler keeps his own shadow and recovery through the handoff.
          const falling = clip.id === 'break' && tick >= clip.event.tick;
          const shared = falling ? [facts.carrier] : [facts.carrier, ...expected];
          expect(hidden).toEqual(shared.map(p => `${p.side}/${p.slot}`).sort());
          if (falling) for (const p of expected) {
            const sprite = output.actors.get(`${p.side}/${p.slot}`)!.sprite;
            expect(sprite.visible).toBe(true);
            expect(sprite.texture.key).toContain('miss-');
            expect(current.players.find(q => q.side === p.side && q.slot === p.slot)?.fall?.tick).toBe(clip.event.tick);
          }
          const individual = pictures().filter(([key, p]) => p.possession && !hidden.includes(key));
          const inGrip = !layout.pose.offloadRelease;
          expect(Number(inGrip) + individual.length + Number(output.ballSprite.visible)).toBe(1);
          expect(output.ballSprite.visible).toBe(!current.ball.holder);
          sharedFrames++;
        }
        expect(sharedFrames).toBeGreaterThan(0);

        const resolved = clip.frames.get(clip.event.tick)!;
        clearPaints();
        view.draw(clip.frames.get(clip.event.tick - 1)!, resolved, 1);
        const [finish] = contactPaint.mock.lastCall ?? [];
        expect(finish).toMatchObject({ kind: clip.id === 'three' ? 'wrap' : clip.id === 'break' ? 'break' : clip.id === 'strip' ? 'steal' : 'offload' });
        expect(finish!.resolvedTick).toBe(clip.event.tick);
        if (clip.id === 'three') expect(finish!.joined).toHaveLength(3);
        if (clip.id === 'break') { expect(finish!.variant).toBe('bump'); expect(finish!.phase).toBe('escape'); }
        if (clip.id === 'strip') {
          expect(finish!.variant).toBe('strip'); expect(finish!.phase).toBe('escape');
          expect(finish!.holder).toMatchObject({ side: facts.defenders[0]!.side, slot: facts.defenders[0]!.slot });
        }
        if (clip.id === 'break') expect(finish!.holder).toMatchObject({ side: facts.carrier.side, slot: facts.carrier.slot });
        if (clip.id === 'offload') expect(resolved.ball.flight?.via).toBe('pass');

        clearPaints();
        view.draw(clip.frames.get(returned!.tick - 1)!, returned!, 1);
        expect([...paints.values()].every(spy => spy.mock.calls.length === 1)).toBe(true);
        expect(output.pairSprite.texture.key).toBe('match-contact');
        expect(output.pairSprite.visible).toBe(false);
        expect([...output.actors.values()].every(a => a.sprite.visible && a.sprite.texture.key.includes('lab-chibi-'))).toBe(true);
        expect(pictures()).toHaveLength(18);
        const owners = pictures().filter(([, picture]) => picture.possession);
        expect(owners).toHaveLength(returned!.ball.holder ? 1 : 0);
        if (returned!.ball.holder) expect(owners[0]![0]).toBe(`${returned!.ball.holder.side}/${returned!.ball.holder.slot}`);
      }
    } finally {
      view.drawing.dispose(false);
    }
  }, 30_000);
});
