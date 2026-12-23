import { afterEach, expect, it, vi } from 'vitest';
import { coachLine, COACH_NAME, COACH_ROLE, EVENT_COMMENTS, EVENT_MOODS, newsMood, SUMMARY_MOODS, SUMMARY_REMARKS } from '../../src/ui/coachVoice';
import { coachDocument } from './coachDom';
import { buildCoachFace, coachFaceDataUrl, COACH_MOODS } from '../../src/art/coachFace';
import { framedBust } from '../../src/labs/art/chibi/portrait';
import { appearanceFor } from '../../src/art/prototype/player';
import { kitFromColors } from '../../src/art/match/kit';
import type { StubNode } from './stubDom';

afterEach(() => vi.unstubAllGlobals());

it('his portrait has the size and detail of a player\'s (#1726)', () => {
  const player = framedBust(appearanceFor('demo-978', 'prop'), kitFromColors(['#f4d03f', '#1a1a2e'], 'player'), 'closed');
  const inks = (b: typeof player) => new Set(Array.from({ length: b.w * b.h }, (_, i) => b.get(i % b.w, Math.floor(i / b.w)).color)).size;
  for (const mood of COACH_MOODS) {
    const face = buildCoachFace(mood);
    expect([face.w, face.h]).toEqual([player.w, player.h]);
    expect(face.opaqueCount()).toBe(face.w * face.h);
    expect(inks(face)).toBeGreaterThanOrEqual(inks(player));
    expect(buildCoachFace(mood).data).toEqual(face.data);
  }
});

it('the moods differ in the face alone, by enough to see at 36 px', () => {
  const small = (mood: typeof COACH_MOODS[number]) => {
    const b = buildCoachFace(mood);
    return Array.from({ length: 36 * 39 }, (_, i) => {
      const { color } = b.get(Math.floor((i % 36 + 0.5) * b.w / 36), Math.floor((Math.floor(i / 36) + 0.5) * b.h / 39));
      return [color >> 16, color >> 8 & 255, color & 255] as const;
    });
  };
  for (const [a, b] of [['straight', 'pleased'], ['straight', 'worried'], ['pleased', 'worried']] as const) {
    const other = small(b);
    const moved = small(a).flatMap((p, i) => (p.reduce((n, v, c) => n + Math.abs(v - other[i]![c]!), 0) > 90 ? [i] : []));
    expect(moved.length).toBeGreaterThan(25);
    // The cap above, the ear beside and the polo below stay as they are.
    for (const i of moved) {
      const x = i % 36, y = Math.floor(i / 36);
      expect(x > 9 && x < 30 && y > 13 && y < 31, `${a}/${b} at ${x},${y}`).toBe(true);
    }
  }
});

it('each mood is encoded once', () => {
  const encode = vi.fn(() => 'data:image/png;base64,face');
  for (const mood of [...COACH_MOODS, ...COACH_MOODS]) coachFaceDataUrl(mood, encode);
  expect(encode).toHaveBeenCalledTimes(COACH_MOODS.length);
});

it('his face goes with what he is saying', () => {
  expect(Object.keys(SUMMARY_MOODS).sort()).toEqual(Object.keys(SUMMARY_REMARKS).sort());
  expect(SUMMARY_MOODS).toMatchObject({ loss: 'worried', injury: 'worried', worried: 'worried', good: 'pleased', quiet: 'straight' });
  for (const id of Object.keys(EVENT_MOODS)) expect(EVENT_COMMENTS, id).toHaveProperty(id);
  expect([newsMood('success'), newsMood('danger'), newsMood('info')]).toEqual(['pleased', 'worried', 'straight']);
});

it('coachLine shares one stylesheet and treats its line as text', () => {
  coachDocument();
  // Supply the already tested encoder through the actual offscreen canvas seam.
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag === 'canvas') return { getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(84 * 91 * 4) }), putImageData: () => {} }), toDataURL: () => 'data:image/png;base64,face' };
    return create(tag);
  }) as typeof document.createElement);
  const line = coachLine('<b>Keep going</b>') as unknown as StubNode;
  coachLine('Next line');
  const mood = (n: StubNode) => n.all().find((c) => c.className === 'nrl-coach-face')!.getAttribute('data-mood');
  expect(mood(line)).toBe('straight');
  expect(mood(coachLine('Ouch', { mood: 'worried' }) as unknown as StubNode)).toBe('worried');
  expect(line.textContent).toBe(`${COACH_NAME}<b>Keep going</b>`);
  expect(line.all().find((n) => n.className === 'nrl-coach-name')!.getAttribute('title')).toBe(COACH_ROLE);
  expect((document.head as unknown as StubNode).children.filter((n) => n.id === 'nrl-coach-styles')).toHaveLength(1);
});
