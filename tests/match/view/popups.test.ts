// tests/match/view/popups.test.ts — which events get shouted about (BAK-208 §6).
import { describe, it, expect } from 'vitest';
import {
  BONUS_SUB,
  callPaidPopup,
  POPUP_BIG_MS,
  POPUP_EDGE,
  POPUP_LINE_H,
  POPUP_MS,
  TONE_COLOR,
  POPUP_GAP,
  POPUP_HALF_W,
  clampPopupAnchor,
  placePopup,
  popupFor,
  popupTextHeight,
  popupSafeView,
  surnameOf,
} from '../../../src/match/view/popups';
import type { SimEvent } from '../../../src/match/core/snapshot';

const ev = (kind: string, player = 'Jarrah Kavanagh'): SimEvent => ({ tick: 10, kind, text: '', side: 'home', slot: 3, player });

describe('popupFor', () => {
  it('announces breaks, fends, offloads, big hits, errors, kicks and tries with the surname', () => {
    expect(popupFor(ev('break-tackle'))).toEqual({ word: 'BUST!', sub: 'KAVANAGH', tone: 'attack', big: true, ms: POPUP_BIG_MS });
    expect(popupFor(ev('fend'))).toMatchObject({ word: 'FEND!', big: false, ms: POPUP_MS });
    expect(popupFor(ev('offload'))).toMatchObject({ word: 'OFFLOAD!', tone: 'attack' });
    expect(popupFor(ev('big-hit'))).toMatchObject({ word: 'BIG HIT!', tone: 'defence', big: true });
    expect(popupFor(ev('error'))).toMatchObject({ word: 'KNOCK-ON!', tone: 'bad' });
    expect(popupFor(ev('kick'))).toMatchObject({ word: 'KICK!', tone: 'neutral' });
    expect(popupFor(ev('try'))).toMatchObject({ word: 'TRY!', big: true });
    expect(popupFor(ev('handover'))).toMatchObject({ word: 'HANDOVER' });
  });
  it('points a bonus try at the zone (#77): its second line says where it came from', () => {
    expect(popupFor({ ...ev('try'), detail: 'bonus' })).toEqual({ word: 'BONUS TRY!', sub: BONUS_SUB, tone: 'attack', big: true, ms: POPUP_BIG_MS });
    expect(BONUS_SUB).toBe('FROM THE ZONE');
    expect(popupFor({ ...ev('dart'), detail: 'tired-marker' })).toMatchObject({ word: 'DART!', sub: 'TIRED MARKER' });
    expect(popupFor(ev('dart'))).toMatchObject({ word: 'DART!', sub: 'KAVANAGH' });
    expect(popupFor(ev('try'))?.sub).toBe('KAVANAGH');
  });
  it('distinguishes a forward pass, tackle zero and a stolen scrum feed', () => {
    expect(popupFor({ ...ev('error'), detail: 'forward-pass' })?.word).toBe('FORWARD PASS!');
    expect(popupFor({ ...ev('advantage-over'), detail: 'tackle-zero' })?.word).toBe('TACKLE ZERO');
    expect(popupFor(ev('scrum'))?.word).toBe('SCRUM');
    expect(popupFor({ ...ev('scrum-win'), detail: 'steal' })?.word).toBe('AGAINST THE FEED!');
  });
  it('calls a forced drop-out at the grounding, separate from an ordinary dead ball and the restart', () => {
    expect(popupFor({ ...ev('dead-ball'), detail: 'drop-out' })).toMatchObject({ word: 'DROP-OUT!', sub: 'FORCED IN-GOAL', big: true });
    expect(popupFor({ ...ev('dead-ball'), detail: '20m' })?.word).toBe('DEAD BALL');
    expect(popupFor(ev('drop-out'))?.word).toBe('DROP-OUT');
  });
  it('leaves a held-up handover to the replay and commentary but shows other handovers', () => {
    const handover = ev('handover'), hold = ev('held-up');
    expect(popupFor(handover, [hold, handover])).toBeNull();
    expect(popupFor(handover, [{ ...hold, tick: 9 }])?.word).toBe('HANDOVER');
    expect(popupFor(hold, [hold, handover])).toMatchObject({ word: 'HELD UP!', sub: 'KAVANAGH', save: true });
    for (const detail of ['try-saver', 'ankle-tap']) expect(popupFor({ ...ev('tackle'), detail })?.save).toBe(true);
  });

  it('stays quiet for routine events', () => {
    for (const k of ['tackle', 'set-start', 'kickoff', 'pass', 'turnover']) expect(popupFor(ev(k))).toBeNull();
  });
  it('names a firing trait on a third line, and shouts a tackle only when a trait shaped it', () => {
    const step = popupFor({ ...ev('step'), trait: 'Dancing Feet II' });
    expect(step).toMatchObject({ word: 'STEP!', sub: 'KAVANAGH', trait: 'DANCING FEET II' });
    expect(popupFor(ev('step'))?.trait).toBeUndefined();
    expect(popupFor({ ...ev('tackle'), trait: 'Wrecking Ball I' })).toMatchObject({ word: 'DRIVE!', tone: 'attack', trait: 'WRECKING BALL I' });
    expect(popupFor(ev('cut-out'))).toMatchObject({ word: 'CUT-OUT!', tone: 'attack' });
    expect(popupFor(ev('gamble'))).toMatchObject({ word: 'GAMBLED!', tone: 'bad' });
  });
  it('copes with a missing name and knows the future kinds', () => {
    expect(popupFor({ tick: 1, kind: 'fend', text: '', side: 'home', slot: 1 })?.sub).toBe('');
    expect(surnameOf('  Lachie   Tuilagi ')).toBe('Tuilagi');
    expect(surnameOf(undefined)).toBe('');
    for (const k of ['step', 'strip', 'intercept']) expect(popupFor(ev(k))).not.toBeNull();
  });
  it('the wrestle and legs: a late bust breaks free, a quick play-the-ball and a gassed player are shouted, a slow ruck is not', () => {
    expect(popupFor({ ...ev('break-tackle'), detail: 'wrestle' })).toMatchObject({ word: 'BROKE FREE!', tone: 'attack', big: true });
    expect(popupFor(ev('quick-ptb'))).toMatchObject({ word: 'QUICK PTB!', tone: 'attack', big: false });
    expect(popupFor(ev('gassed'))).toMatchObject({ word: 'COOKED!', tone: 'bad' });
    expect(popupFor(ev('slow-ptb'))).toBeNull();
    expect(popupFor(ev('run-down'))).toMatchObject({ word: 'RUN DOWN!', tone: 'defence', big: true });
    expect(popupFor(ev('blown'))).toBeNull(); // out of gas is commentary, not a shout
  });
  it('keeps a pop-up inside the view, including one lifted off the top at ×8', () => {
    const phone = { left: 0, top: 0, width: 844, height: 390 };
    const mid = { x: 400, y: 200 };
    const h = popupTextHeight(2, 1);
    expect(clampPopupAnchor(mid, h, phone, 1)).toEqual(mid);
    // ×8: the view is an eighth of the screen, and a 40 px world lift (BASE_LIFT) over a man near the top walks off it.
    const zoom = 8;
    const view = { left: 200, top: 100, width: 844 / zoom, height: 390 / zoom };
    const feetY = view.top + 6;
    const lifted = { x: view.left + view.width / 2, y: feetY - 40 };
    const textH = popupTextHeight(2, zoom);
    const clamped = clampPopupAnchor(lifted, textH, view, zoom);
    const top = view.top + POPUP_EDGE / zoom;
    expect(lifted.y).toBeLessThan(top);
    expect(clamped.y - textH).toBeGreaterThanOrEqual(top - 1e-6);
    expect(clamped.y).toBeLessThanOrEqual(view.top + view.height - POPUP_EDGE / zoom + 1e-6);
    expect(clamped.x).toBe(lifted.x);
    // The left edge keeps half a word on screen.
    const wide = clampPopupAnchor({ x: view.left, y: view.top + view.height / 2 }, popupTextHeight(1, zoom), view, zoom);
    expect(wide.x).toBeCloseTo(view.left + Math.min(64 / zoom, view.width / 2));
    expect(POPUP_LINE_H).toBeGreaterThan(0);
  });
  it('moves only an overlapping large-player try shout beside the scorer when there is room', () => {
    const view = { left: 0, top: 0, width: 600, height: 300 };
    const feet = { x: 300, y: 180 };
    const h = popupTextHeight(2, 1); // TRY! and its scorer name
    const anchor = { x: feet.x, y: feet.y - 40 };
    const ordinary = placePopup(anchor, h, [], view, 1, feet);
    const largeTry = placePopup(anchor, h, [], view, 1, feet, true);
    expect(ordinary.x).toBe(feet.x);
    expect(largeTry.x).not.toBe(feet.x);
    expect(Math.abs(largeTry.x - feet.x)).toBeGreaterThanOrEqual(POPUP_HALF_W + 28);
    expect(largeTry.y).toBe(ordinary.y);
  });
  it('keeps the large-player try layout if a narrow view has no clear side', () => {
    const view = { left: 0, top: 0, width: 160, height: 180 };
    const feet = { x: 80, y: 120 };
    const h = popupTextHeight(2, 1);
    const anchor = { x: feet.x, y: feet.y - 40 };
    const standard = placePopup(anchor, h, [], view, 1, feet);
    const largeTry = placePopup(anchor, h, [], view, 1, feet, true);
    expect(largeTry).toEqual(standard);
  });
  it('separates two shouts the clamp would pin to the same edge', () => {
    const zoom = 8;
    const view = { left: 200, top: 100, width: 844 / zoom, height: 390 / zoom };
    const textH = popupTextHeight(2, zoom);
    const a = { x: view.left + view.width / 2, y: view.top - 10 };
    const b = { x: a.x + 1, y: view.top - 4 };
    const first = placePopup(a, textH, [], view, zoom);
    const second = placePopup(b, textH, [{ x: first.x, y: first.y, h: textH }], view, zoom);
    const half = POPUP_HALF_W / zoom;
    const overlapX = Math.abs(first.x - second.x) < half * 2;
    const overlapY = second.y > first.y - textH && second.y - textH < first.y;
    expect(overlapX && overlapY).toBe(false);
    const top = view.top + POPUP_EDGE / zoom;
    const bottom = view.top + view.height - POPUP_EDGE / zoom;
    expect(second.y - textH).toBeGreaterThanOrEqual(top - 1e-6);
    expect(second.y).toBeLessThanOrEqual(bottom + 1e-6);
    expect(POPUP_GAP).toBeGreaterThan(0);
    // A view only one shout tall cannot drop the second one, so it steps aside.
    const short = { left: 0, top: 0, width: 400, height: 60 };
    const tall = 44;
    const left = placePopup({ x: 200, y: 30 }, tall, [], short, 1);
    const right = placePopup({ x: 200, y: 30 }, tall, [{ x: left.x, y: left.y, h: tall }], short, 1);
    const still = Math.abs(left.x - right.x) < POPUP_HALF_W * 2 && right.y > left.y - tall && right.y - tall < left.y;
    expect(still).toBe(false);
  });
  it('big moments last longer', () => {
    expect(POPUP_BIG_MS).toBeGreaterThan(POPUP_MS);
    for (const tone of ['attack', 'defence', 'neutral', 'bad'] as const) expect(TONE_COLOR[tone]).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('callPaidPopup (#639)', () => {
  it('says COACH\'S CALL! over the result, as long as a big moment and with no slow-motion beat', () => {
    expect(callPaidPopup('Shift left +18m')).toMatchObject({ word: "COACH'S CALL!", sub: 'SHIFT LEFT +18M', tone: 'attack', big: false, ms: POPUP_BIG_MS });
  });
});

it('keeps two-line corner saves below the phone score and tackle chips at every zoom', () => {
  for (const zoom of [1, 2, 4, 8]) {
    const camera = { left: 20, top: 30, width: 568 / zoom, height: 320 / zoom };
    const view = popupSafeView(camera, zoom);
    const h = popupTextHeight(2, zoom);
    const p = placePopup({ x: 0, y: 0 }, h, [], view, zoom);
    expect((p.y - h - camera.top) * zoom).toBeGreaterThanOrEqual(100);
    expect(view.top + view.height).toBe(camera.top + camera.height);
    for (const x of [254, 474]) {
      const feet = { x: camera.left + x / zoom, y: camera.top + 148 / zoom };
      const call = placePopup({ x: feet.x, y: feet.y - 40 }, h, [], view, zoom, feet);
      expect(Math.abs(call.x - feet.x) * zoom).toBeGreaterThanOrEqual(2 * POPUP_HALF_W);
      expect((call.x - camera.left) * zoom).toBeGreaterThanOrEqual(POPUP_HALF_W);
      expect((call.x - camera.left) * zoom).toBeLessThanOrEqual(568 - POPUP_HALF_W);
      expect((call.y - h - camera.top) * zoom).toBeGreaterThanOrEqual(100);
    }
  }
});
