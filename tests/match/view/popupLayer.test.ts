// tests/match/view/popupLayer.test.ts — the pooled pop-ups: when the pool runs out the
// oldest shout is recycled, and its trait line must go with it (#647).
import { describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import { PopupLayer } from '../../../src/match/view/popupLayer';
import { POPUP_EDGE, popupSafeView, type Popup, type PopupView } from '../../../src/match/view/popups';

/** Just enough of a Phaser Text for the layer. */
class FakeText {
  visible = false;
  x = 0;
  y = 0;
  scale = 1;
  alpha = 1;
  get width() { return Math.max(0, ...this.lines.map(line => line.length)) * 9; }
  get height() { return this.lines.length * 20; }
  lines: string[] = [];
  setOrigin() { return this; }
  setDepth() { return this; }
  setVisible(v: boolean) { this.visible = v; return this; }
  setText(t: string | string[]) { this.lines = Array.isArray(t) ? t : [t]; return this; }
  setFontSize() { return this; }
  setColor() { return this; }
  setAlpha(v: number) { this.alpha = v; return this; }
  setScale(scale: number) { this.scale = scale; return this; }
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  destroy() {}
}

function makeLayer(): { layer: PopupLayer; texts: FakeText[] } {
  const texts: FakeText[] = [];
  const scene = { add: { text: () => { const t = new FakeText(); texts.push(t); return t; } } };
  return { layer: new PopupLayer(scene as never, 1), texts };
}

const pop = (word: string, trait?: string): Popup => ({ word, sub: 'SMITH', tone: 'attack', big: false, ms: 1200, ...(trait ? { trait } : {}) });
const feet = () => ({ x: 10, y: 10 });

/** The layer's live entries (private). */
const liveOf = (l: PopupLayer) => (l as unknown as { live: { text: FakeText; parent?: unknown }[] }).live;

describe('PopupLayer recycling', () => {
  it('moves clamped labels to the side of a large player without shifting ordinary calls', () => {
    const { layer, texts } = makeLayer();
    const at = () => ({ x: 420, y: 148 });
    const view = { left: 0, top: 0, width: 844, height: 390 };
    layer.show(pop('OFFLOAD!'), 'home', 1);
    layer.update(16, 1, at, view);
    expect(texts[0]!.x).toBe(at().x);
    layer.update(16, 1, at, view, true);
    expect(texts[0]!.x).toBeGreaterThan(at().x + 100);
    expect(texts[0]!.lines).toEqual(['OFFLOAD!', 'SMITH']);
  });

  it.each(['TRY!', 'BONUS TRY!'])('clears an unclamped %s in the large-player view only', word => {
    const { layer, texts } = makeLayer();
    const at = () => ({ x: 420, y: 240 });
    const view = { left: 0, top: 0, width: 844, height: 390 };
    layer.show(pop(word), 'home', 1);
    layer.update(16, 1, at, view);
    expect(texts[0]!.x).toBe(at().x);
    layer.update(16, 1, at, view, true);
    expect(Math.abs(texts[0]!.x - at().x)).toBeGreaterThanOrEqual(92);
  });

  it('leaves no live entry whose parent has gone when the pool is full', () => {
    const { layer: l } = makeLayer();
    l.show(pop('TRY', 'DANCING FEET'), 'home', 1); // a shout and its trait line: two texts
    for (let slot = 2; slot <= 5; slot++) l.show(pop('BREAK'), 'home', slot); // the other four
    expect(liveOf(l)).toHaveLength(6);
    l.show(pop('TACKLE'), 'away', 3); // pool empty: recycles the oldest, the TRY
    const live = liveOf(l);
    for (const e of live) if (e.parent) expect(live).toContain(e.parent);
  });

  it('shows no text that no live entry owns', () => {
    const { layer: l, texts } = makeLayer();
    l.show(pop('TRY', 'DANCING FEET'), 'home', 1);
    for (let slot = 2; slot <= 5; slot++) l.show(pop('BREAK'), 'home', slot);
    l.show(pop('TACKLE'), 'away', 3);
    const owned = liveOf(l).map((e) => e.text);
    for (const t of texts) if (t.visible) expect(owned).toContain(t);
  });

  it('clear() leaves nothing visible', () => {
    const { layer: l, texts } = makeLayer();
    l.show(pop('TRY', 'DANCING FEET'), 'home', 1);
    l.show(pop('BREAK'), 'home', 2);
    l.update(16, 1, feet);
    l.clear();
    expect(texts.some((t) => t.visible)).toBe(false);
    expect(liveOf(l)).toHaveLength(0);
  });
});


function bounds(text: FakeText): PopupView {
  const width = text.width * text.scale;
  const height = text.height * text.scale;
  return { left: text.x - width / 2, top: text.y - height, width, height };
}

function overlaps(a: PopupView, b: PopupView): boolean {
  return a.left < b.left + b.width && a.left + a.width > b.left
    && a.top < b.top + b.height && a.top + a.height > b.top;
}

describe('PopupLayer placement during play', () => {
  const zoom = 2;
  const view = { left: 0, top: 0, width: 422, height: 195 };

  it('keeps the word, surname and attached trait clear of a nearby player and the ball', () => {
    const { layer, texts } = makeLayer();
    const at = () => ({ x: 210, y: 160 });
    const obstacles = [
      { left: 198, top: 133, width: 24, height: 29 }, // player who made the play
      { left: 200, top: 102, width: 22, height: 28 }, // player in the default label position
      { left: 227, top: 115, width: 6, height: 6 }, // ball beside the nearby player
    ];
    layer.show(pop('OFFLOAD!', 'DANCING FEET'), 'home', 1);
    layer.update(200, zoom, at, view, false, obstacles);

    const [main, trait] = texts.filter(t => t.visible);
    expect(main?.lines).toEqual(['OFFLOAD!', 'SMITH']);
    expect(trait?.lines).toEqual(['DANCING FEET']);
    for (const label of [main!, trait!]) {
      expect(obstacles.some(obstacle => overlaps(bounds(label), obstacle))).toBe(false);
    }
    expect(trait!.x).toBe(main!.x);
    expect(bounds(trait!).top - main!.y).toBeGreaterThanOrEqual(-0.001);
    expect(bounds(trait!).top - main!.y).toBeLessThanOrEqual(4 / zoom);

    layer.clear();
    layer.update(16, zoom, at, view, false, obstacles);
    expect(texts.some(t => t.visible)).toBe(false);
  });

  it('moves the whole label when only the trait would cover the ball', () => {
    const { layer, texts } = makeLayer();
    const at = () => ({ x: 210, y: 160 });
    layer.show(pop('OFFLOAD!', 'DANCING FEET'), 'home', 1);
    layer.update(200, zoom, at, view, false, []);
    const [main, trait] = texts.filter(t => t.visible);
    const traitBox = bounds(trait!);
    const ball = { left: traitBox.left + 1, top: traitBox.top + 1, width: 4, height: 4 };
    expect(overlaps(bounds(main!), ball)).toBe(false);
    expect(overlaps(traitBox, ball)).toBe(true);

    layer.update(16, zoom, at, view, false, [ball]);
    expect(overlaps(bounds(main!), ball)).toBe(false);
    expect(overlaps(bounds(trait!), ball)).toBe(false);
    expect(trait!.x).toBe(main!.x);
  });

  it('keeps two simultaneous interchange labels apart and stable as the players move slightly', () => {
    const { layer, texts } = makeLayer();
    let movement = 0;
    const at = (_side: 'home' | 'away', slot: number) => ({ x: 206 + slot * 4 + movement, y: 155 });
    const obstacles = [
      { left: 198, top: 101, width: 28, height: 27 },
      { left: 199, top: 130, width: 27, height: 27 },
    ];
    layer.show({ ...pop('INTERCHANGE'), sub: 'BROWN' }, 'home', 1);
    layer.show({ ...pop('INTERCHANGE'), sub: 'JONES' }, 'away', 2);
    layer.update(200, zoom, at, view, false, obstacles);
    const visible = texts.filter(t => t.visible);
    expect(visible.map(t => t.lines[1])).toEqual(['BROWN', 'JONES']);
    const [a, b] = visible;
    expect(overlaps(bounds(a!), bounds(b!))).toBe(false);
    for (const label of visible) {
      expect(obstacles.some(obstacle => overlaps(bounds(label), obstacle))).toBe(false);
    }

    const previous = visible.map(({ x, y }) => ({ x, y }));
    movement = 0.25;
    layer.update(16, zoom, at, view, false, obstacles);
    expect(overlaps(bounds(a!), bounds(b!))).toBe(false);
    for (const [i, label] of visible.entries()) {
      expect(Math.hypot(label.x - previous[i]!.x, label.y - previous[i]!.y)).toBeLessThan(2);
    }
  });

  it('waits for space without recycling a hidden call or orphaning the skill', () => {
    const { layer, texts } = makeLayer();
    const at = () => ({ x: 200, y: 150 });
    layer.show(pop('STEP!', 'DANCING FEET'), 'home', 1);
    layer.update(200, zoom, at, view, false, [view]);
    expect(texts.filter(t => t.visible).map(t => t.alpha)).toEqual([0, 0]);
    layer.show(pop('OFFLOAD!'), 'away', 2);
    layer.update(16, zoom, at, view, false, []);
    expect(texts.filter(t => t.visible && t.alpha > 0).map(t => t.lines[0]))
      .toEqual(['STEP!', 'DANCING FEET', 'OFFLOAD!']);
  });

  it('keeps a long surname and trait inside the safe area at the corner of a short viewport', () => {
    const { layer, texts } = makeLayer();
    const at = () => ({ x: 417, y: 80 });
    const obstacles = [{ left: 405, top: 53, width: 17, height: 29 }];
    layer.show({ ...pop('INTERCHANGE', 'DANCING FEET'), sub: 'WRIGHT-HARGREAVES' }, 'away', 2);
    layer.update(200, zoom, at, view, false, obstacles);

    const safe = popupSafeView(view, zoom);
    const margin = POPUP_EDGE / zoom;
    const visible = texts.filter(t => t.visible);
    expect(visible.map(t => t.lines)).toEqual([['INTERCHANGE', 'WRIGHT-HARGREAVES'], ['DANCING FEET']]);
    for (const label of visible) {
      const box = bounds(label);
      expect(box.left).toBeGreaterThanOrEqual(safe.left + margin - 0.001);
      expect(box.left + box.width).toBeLessThanOrEqual(safe.left + safe.width - margin + 0.001);
      expect(box.top).toBeGreaterThanOrEqual(safe.top + margin - 0.001);
      expect(box.top + box.height).toBeLessThanOrEqual(safe.top + safe.height - margin + 0.001);
      expect(overlaps(box, obstacles[0]!)).toBe(false);
    }
  });
});
