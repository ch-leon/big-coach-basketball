// Finished art on the management cards (#1722): painted once, after the screen opens, with
// nothing over it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outreachArt } from '../../../src/art/cards/outreachLots';
import { sponsorArt } from '../../../src/art/cards/sponsorLots';
import { buildKit } from '../../../src/art/match/kit';
import { PixelBuffer } from '../../../src/art/pixel';
import { createNewGame } from '../../../src/core/state';
import { DRILLS } from '../../../src/data/drills';
import { OUTREACH_DAYS, type OutreachDayId } from '../../../src/data/outreach';
import { SPONSORS, type SponsorId } from '../../../src/data/sponsors';
import { PLAYER_ID } from '../../../src/systems/fixtures';
import { cardFace, type CardPicture, type CardView } from '../../../src/ui/cards';
import { drillPicture, facilityPicture, outreachPicture } from '../../../src/ui/cards/clubPictures';
import { pixelCanvas } from '../../../src/ui/cards/picture';
import { StubNode, stubDocument } from '../stubDom';

let frames: (() => void)[];
let clock: number;

/** Run the frames asked for so far. Returns how many there were. */
function frame(): number {
  const due = frames;
  frames = [];
  due.forEach(run => run());
  return due.length;
}

class Canvas extends StubNode {
  width = 0;
  height = 0;
  drawn: unknown[] = [];
  override getContext(): null {
    return { drawImage: (art: unknown) => this.drawn.push(art), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} } as unknown as null;
  }
}

beforeEach(() => {
  frames = [];
  clock = 0;
  stubDocument();
  Object.assign(document, { createElement: (tag: string) => tag === 'canvas' ? new Canvas(tag) : new StubNode(tag) });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
  vi.stubGlobal('setTimeout', (run: () => void) => run());
  vi.stubGlobal('performance', { now: () => clock });
});
afterEach(() => {
  while (frame());
  vi.unstubAllGlobals();
});

const facility: CardView = { family: 'Club', type: 'Facility', title: 'Canteen', artTag: 'One only', level: { current: 1 }, chip: { text: 'New' } };

/** A picture that takes `cost` ms to paint. */
function picture(slot: string, version = '1', cost = 1): CardPicture & { paint: ReturnType<typeof vi.fn> } {
  return { slot, version, paint: vi.fn(() => { clock += cost; return pixelCanvas(new PixelBuffer(4, 3)); }) };
}

function open(view: CardView): Canvas {
  const node = cardFace(view) as unknown as StubNode;
  (document.body as unknown as StubNode).append(node);
  return node.querySelector('.nrl-cardpart-picture') as Canvas;
}

describe('a card picture', () => {
  it('leaves the art clear, with the tag, level and chip in a row beneath it', () => {
    const node = cardFace({ ...facility, picture: picture('test:clear') }) as unknown as StubNode;
    const art = node.querySelector('.nrl-cardpart-art')!;
    expect(art.children).toHaveLength(1);
    expect(art.textContent).toBe('');
    const caption = node.querySelector('.nrl-cardpart-caption')!;
    expect(caption.querySelector('.nrl-cardpart-tag')!.textContent).toBe('One only');
    expect(caption.querySelector('.nrl-cardpart-pips')).not.toBeNull();
    expect(caption.querySelector('.nrl-cardpart-chip')!.textContent).toBe('New');
  });

  it('leaves a card without one as it was: an icon, with its tag and level over the art', () => {
    const node = cardFace(facility) as unknown as StubNode;
    expect(node.querySelector('.nrl-cardpart-picture')).toBeNull();
    expect(node.querySelector('.nrl-cardpart-caption')).toBeNull();
    const art = node.querySelector('.nrl-cardpart-art')!;
    for (const part of ['icon', 'tag', 'pips', 'chip']) expect(art.querySelector(`.nrl-cardpart-${part}`), part).not.toBeNull();
  });

  it('is painted after the screen opens, then copied straight on to later cards', () => {
    const art = picture('test:once');
    const first = open({ ...facility, picture: art });
    expect(art.paint).not.toHaveBeenCalled();
    expect(first.hasAttribute('data-painted')).toBe(false);
    frame();
    expect(first.hasAttribute('data-painted')).toBe(true);
    const again = open({ ...facility, picture: art });
    expect(again.hasAttribute('data-painted')).toBe(true);
    expect(again.drawn).toHaveLength(1);
    expect(art.paint).toHaveBeenCalledTimes(1);
    expect(frame()).toBe(0);
  });

  it('is painted again when its level, kit or cast changes', () => {
    open({ ...facility, picture: picture('test:version', '1') });
    frame();
    const upgraded = picture('test:version', '2');
    const canvas = open({ ...facility, picture: upgraded });
    expect(canvas.hasAttribute('data-painted')).toBe(false);
    frame();
    expect(upgraded.paint).toHaveBeenCalledTimes(1);
    expect(canvas.hasAttribute('data-painted')).toBe(true);
  });

  it('shares the painting out over frames, so a slow phone can still take taps', () => {
    const slow = ['a', 'b', 'c'].map(id => picture(`test:slow-${id}`, '1', 20));
    slow.forEach(art => open({ ...facility, picture: art }));
    for (let done = 1; done <= 3; done++) {
      frame();
      expect(slow.filter(art => art.paint.mock.calls.length).length).toBe(done);
    }
    expect(frame()).toBe(0);
  });

  it('that fails, or has no canvas to paint on, does not hold up the others', () => {
    const pictures: CardPicture[] = [
      { ...picture('test:broken'), paint: () => { throw new Error('no canvas'); } },
      { ...picture('test:none'), paint: () => null },
      picture('test:fine'),
    ];
    const canvases = pictures.map(art => open({ ...facility, picture: art }));
    expect(frame).toThrow('no canvas');
    while (frame());
    expect(canvases.map(canvas => canvas.hasAttribute('data-painted'))).toEqual([false, false, true]);
  });

  it('is skipped when the screen closes first', () => {
    const art = picture('test:closed');
    const canvas = open({ ...facility, picture: art });
    canvas.parentNode!.remove();
    frame();
    expect(art.paint).not.toHaveBeenCalled();
  });
});

describe('what the club cards picture', () => {
  const kit = buildKit(0x2f6fd1, 0xf4c430, 'hoops');
  const opaque = (buf: PixelBuffer): number => buf.data.reduce((n, v, i) => n + (i % 4 === 3 && v > 0 ? 1 : 0), 0);

  it('has different finished art for every sponsor and outreach day, the same every time', () => {
    const paint = () => [
      ...(Object.keys(SPONSORS) as SponsorId[]).map(sponsorArt),
      ...(Object.keys(OUTREACH_DAYS) as OutreachDayId[]).map(id => outreachArt(id, kit)),
    ];
    const art = paint();
    for (const buf of art) expect(opaque(buf)).toBeGreaterThan(buf.w * buf.h * 0.3);
    const prints = art.map(buf => Buffer.from(buf.data).toString('base64'));
    expect(new Set(prints).size).toBe(art.length);
    expect(paint().map(buf => Buffer.from(buf.data).toString('base64'))).toEqual(prints);
  }, 120_000);

  it('repaints a building for its level, and people for the club’s colours or squad', () => {
    expect(facilityPicture('canteen', 1).version).not.toBe(facilityPicture('canteen', 3).version);
    const state = createNewGame('Test', 1101);
    const before = { day: outreachPicture('nanDay', state).version, drills: DRILLS.map(d => drillPicture(d.id, state)) };
    expect(new Set(before.drills.map(p => p.slot)).size).toBe(DRILLS.length);
    expect(DRILLS.map(d => drillPicture(d.id, state).version)).toEqual(before.drills.map(p => p.version));
    const traded = { league: state.league, squad: state.squad.slice(1) };
    expect(drillPicture('chaseTheUte', traded).version).not.toBe(before.drills[0]!.version);
    expect(drillPicture('chaseTheUte', { league: state.league, squad: [] }).version).not.toBe('');
    state.league.clubs = [{ id: PLAYER_ID, colors: ['#123456', '#abcdef'] } as (typeof state.league.clubs)[number]];
    expect(outreachPicture('nanDay', state).version).not.toBe(before.day);
  });
});
