// tests/ui/openers.test.ts — the three match openers (docs/specs/match-intros.md): their turn, their beats against
// the music, and the art that has to line up. How they look is read off the phone check's pictures.
import { describe, expect, it } from 'vitest';
import { MUSIC_CUES } from '../../src/fx/audio';
import { HALF_INTRO_MS, introMs, twoLines } from '../../src/ui/matchIntro';
import { beatsFor, cardAt, nextOpener, OPENERS, type Beats } from '../../src/ui/openers/beats';
import { plateSpan } from '../../src/ui/openers/show';
import { tooth } from '../../src/ui/openers/shed';
import { contrast, glow, gridScale, INK, inkOn, land, shakeAt } from '../../src/ui/openers/stage';
import { remainingStride } from '../../src/labs/art/trial/gait';
import { careerFixture } from '../helpers/playerCareer';
import { PLAYER_PRIMARY_COLORS } from '../../src/config';

const inOrder = (b: Beats): number[] => [b.hit, b.home, b.away, b.v, b.men, ...b.plates, b.keys, ...b.lines, b.mick, b.hush, b.go];

describe('match openers', () => {
  it('come round in turn: all three before any plays again', () => {
    let last: string | null = null; const seen: string[] = [];
    for (let i = 0; i < 6; i++) seen.push(last = nextOpener(last));
    expect(new Set(seen.slice(0, 3))).toEqual(new Set(OPENERS));
    expect(seen.slice(3)).toEqual(seen.slice(0, 3));
    expect(nextOpener('something old')).toBe(OPENERS[0]);
  });

  it('the sides run out on the hit in each track', () => {
    expect(introMs({ full: true, final: false, keyMen: {} as never }) / 1000).toBeCloseTo(MUSIC_CUES.runout.hit!, 2);
    expect(introMs({ full: true, final: true, keyMen: {} as never }) / 1000).toBeCloseTo(MUSIC_CUES.walkout.hit!, 2);
    expect(HALF_INTRO_MS / 1000).toBeCloseTo(MUSIC_CUES.restart.hit!, 2);
    // An ordinary match's comes in part-way through the same track.
    expect(introMs({ full: false, final: false, keyMen: null })).toBe(3000);
    // Nobody to show leaves the length alone, so the music still fits.
    expect(introMs({ full: true, final: false, keyMen: null })).toBe(introMs({ full: true, final: false, keyMen: {} as never }));
  });

  it('every beat comes after the one before', () => {
    for (const b of [beatsFor('full'), beatsFor('full', { final: true }), beatsFor('full', { keyMen: false }), beatsFor('short')]) {
      const at = inOrder(b); expect(at).toEqual([...at].sort((x, y) => x - y));
    }
    const half = beatsFor('half'); expect(half.lines[0]).toBeGreaterThan(half.v); expect(half.hush).toBeLessThan(half.go);
  });

  it('says the right card at each beat', () => {
    const b = beatsFor('full');
    expect([0, b.men, b.keys, b.go].map((t) => cardAt('full', b, t))).toEqual(['matchup', 'key-men', 'keys', 'keys']);
    const none = beatsFor('full', { keyMen: false });
    expect([none.keys - 0.1, none.keys].map((t) => cardAt('full', none, t))).toEqual(['matchup', 'keys']);
    expect(cardAt('short', beatsFor('short'), 2.9)).toBe('matchup');
    expect(cardAt('half', beatsFor('half'), 1)).toBe('half');
  });

  it('things land exactly on their beat, and shakes die away', () => {
    expect(land(2, 2)).toBe(1); expect(land(1.7, 2)).toBe(0); expect(land(1.95, 2)).toBeLessThan(1);
    expect(shakeAt(1, [[1, 6]])).toBe(6); expect(shakeAt(0.99, [[1, 6]])).toBe(0); expect(shakeAt(1.4, [[1, 6]])).toBe(0);
  });

  it('the doors’ teeth climb one pixel a row, so the edges are clean and lock together', () => {
    for (let y = -40; y < 300; y++) expect(Math.abs(tooth(y + 1) - tooth(y))).toBeLessThanOrEqual(1);
    const all = Array.from({ length: 36 }, (_, y) => tooth(y));
    expect(Math.max(...all)).toBe(-Math.min(...all));
    expect(all.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('art pixels are whole device pixels on every phone', () => {
    for (const [w, h, dpr] of [[844, 390, 3], [667, 375, 2], [956, 330, 2], [932, 430, 3], [1024, 768, 2], [320, 180, 1]] as const) {
      const px = gridScale(w * dpr, h * dpr);
      expect(Number.isInteger(px)).toBe(true); expect(px).toBeGreaterThanOrEqual(1);
    }
    expect(gridScale(844 * 3, 390 * 3)).toBe(6);
  });

  it('the key men’s plates never meet, notch or not', () => {
    for (const [w, h, dpr, notch] of [[568, 320, 2, 0], [667, 375, 2, 0], [844, 390, 3, 47], [852, 393, 3, 59], [874, 402, 3, 62], [956, 330, 3, 62]] as const) {
      const px = gridScale(w * dpr, h * dpr); const safe = Math.ceil(notch * dpr / px);
      const s = { w: Math.ceil(w * dpr / px), left: safe, right: safe, css: (n: number) => n * dpr / px };
      const home = plateSpan(s, 'home'); const away = plateSpan(s, 'away');
      expect(home.x, `${w}`).toBeGreaterThan(safe);
      expect(away.x - (home.x + home.w), `${w}`).toBeGreaterThanOrEqual(20);
      expect(away.x + away.w).toBeLessThan(s.w - safe - s.css(88));
      expect(home.w, `${w}`).toBeGreaterThanOrEqual(110);
    }
  });

  it('names read on every club’s door and in its spotlight', () => {
    for (const c of [...careerFixture(7).league.clubs.flatMap((x) => x.colors), ...PLAYER_PRIMARY_COLORS, '#000000', '#ffffff']) {
      expect(contrast(inkOn(c), c)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(glow(c), INK)).toBeGreaterThanOrEqual(7.5);
    }
  });

  it('splits a club’s name over two lines', () => {
    expect(twoLines('Port Augusta Dust Devils')).toEqual(['Port Augusta', 'Dust Devils']);
    expect(twoLines('Cavehole Crushers')).toEqual(['Cavehole', 'Crushers']);
    expect(twoLines('Crushers')).toEqual(['', 'Crushers']);
  });

  it('the stride worker paints exactly the pictures an opener asks for', () => {
    const pictures = [{ who: 'a', action: 'armsFolded' }, { who: 'a', action: 'run' }] as never;
    expect(remainingStride({ picture: { action: 'run', strideFrame: 0 }, half: 0, pictures } as never)).toEqual([{ picture: pictures[0], half: 0 }, { picture: pictures[1], half: 0 }]);
  });
});
