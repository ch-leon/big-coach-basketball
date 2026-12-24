// tests/match/hoops/colours.test.ts — two sides anybody can tell apart: every pairing of the
// lab's clubs and of the career's, to full colour vision and to the three colour-blind kinds.
import { afterEach, describe, expect, it } from 'vitest';
import { hexToInt } from '../../../src/art/pixel';
import { AU_PACK } from '../../../src/content/au';
import { matchKits } from '../../../src/match/club/kits';
import { dressSides, KIT_BASE } from '../../../src/match/hoops/view/art/look';
import { stripFor } from '../../../src/match/hoops/view/art/hooper/body';
import { warmUps } from '../../../src/match/hoops/view/art/crowd';
import { apart, BLIND_GAP, boardColours, clearance, colourGap, dyed, EYES, KIT_GAP, kitsFor, labKits, visitorsWear, type Eyes } from '../../../src/match/hoops/view/colours';
import { CLUBS, clubById, LAB_TEAMS } from '../../../src/match/hoops/words/clubs';

const ALL = Object.keys(EYES) as Eyes[];
const club = (id: string) => clubById(id)!;

describe('the measure', () => {
  it('sees colour as the eye does, near enough', () => {
    expect(colourGap(0x123456, 0x123456)).toBe(0);
    // White stays white and black black, whoever is looking.
    for (const e of ALL) expect(colourGap(0x000000, 0xffffff, e), e).toBeCloseTo(100, 0);
    expect(colourGap(0xc62828, 0x1e4fa8)).toBeGreaterThan(KIT_GAP);
    expect(colourGap(0xc62828, 0xb02222)).toBeLessThan(KIT_GAP);
  });

  it('knows which pairs each kind of colour-blind eye mixes up', () => {
    // A red and a green of the same lightness, far apart to most and close to the red-green kinds.
    const [red, green] = [0xc85a3c, 0x6f8f2a];
    expect(colourGap(red, green)).toBeGreaterThan(KIT_GAP);
    expect(Math.min(colourGap(red, green, 'redBlind'), colourGap(red, green, 'greenBlind'))).toBeLessThan(BLIND_GAP);
    expect(apart(red, green)).toBe(false);
    // Blue and green, to the blue-yellow kind.
    const [blue, teal] = [0x2a7fd0, 0x1f9a7a];
    expect(colourGap(blue, teal)).toBeGreaterThan(KIT_GAP);
    expect(colourGap(blue, teal, 'blueBlind')).toBeLessThan(BLIND_GAP);
  });
});

describe('every pairing', () => {
  it('of the lab\'s sides can be told apart by anybody, and only the visitors change', () => {
    let changed = 0;
    for (const { id: home } of LAB_TEAMS) for (const { id: away } of LAB_TEAMS) {
      const k = labKits(home, away);
      for (const e of ALL) expect(colourGap(k.home.jersey, k.away.jersey, e), `${home} v ${away}, ${e}`).toBeGreaterThanOrEqual(e === 'full' ? KIT_GAP : BLIND_GAP);
      const [h, a] = [clubById(home), clubById(away)];
      if (!h || !a) continue;
      expect(k).toEqual(kitsFor(h, a));
      expect(k.home).toEqual(dyed(h.home));
      const own = apart(k.home.jersey, dyed(a.home).jersey);
      expect(k.away).toEqual(dyed(own ? a.home : a.away));
      if (!own) changed++;
    }
    // Including a club against its own second string.
    expect(changed).toBeGreaterThanOrEqual(CLUBS.length);
    expect(changed).toBeLessThan(CLUBS.length * CLUBS.length * 0.7);
  });

  it('of the career\'s clubs too, whatever colours a coach picks for theirs', () => {
    const mine = ['#ffffff', '#000000', '#c62828', '#2e7d32', '#1565c0', '#f9a825', '#8e24aa', '#ef6c00', '#808080', '#a1887f'];
    const clubs = [...AU_PACK.clubs.map((c) => ({ clubId: c.id, colors: c.colors })), ...mine.map((c, i) => ({ clubId: `mine-${i}`, colors: [c, mine[(i + 3) % mine.length]!] as [string, string] }))];
    for (const home of clubs) for (const away of clubs) {
      const k = matchKits(home, away);
      expect(clearance(k.home.jersey, k.away.jersey), `${home.clubId} v ${away.clubId}`).toBeGreaterThanOrEqual(1);
      expect(k.home.jersey).toBe(hexToInt(home.colors[0]));
    }
  });

  it('settles for the nearest thing when nothing they have will do', () => {
    expect(visitorsWear({ jersey: 0x808080 }, [{ jersey: 0x828282 }, { jersey: 0x909090 }, { jersey: 0x858585 }])).toEqual({ jersey: 0x909090 });
  });

  it('shows the trim on the singlet', () => {
    for (const c of CLUBS) for (const k of [dyed(c.home), dyed(c.away)]) expect(colourGap(k.jersey, k.trim), c.id).toBeGreaterThan(30);
  });
});

describe('the same colours everywhere', () => {
  afterEach(() => dressSides());

  it('on the floor, the bench, the scoreboard and the charts', () => {
    const kits = labKits('cassowaries', 'barrels');
    dressSides(kits);
    const boards = boardColours(kits);
    for (const side of ['home', 'away'] as const) {
      expect(KIT_BASE[side]).toEqual(kits[side]);
      expect(stripFor(side).kit.jersey).toBe(kits[side].jersey);
      expect(warmUps(side).jersey).toBe(kits[side].jersey);
      expect(hexToInt(boards[side].jersey)).toBe(kits[side].jersey);
      // Its lettering reads on it.
      expect(colourGap(hexToInt(boards[side].ink === '#fff' ? '#ffffff' : boards[side].ink), kits[side].jersey)).toBeGreaterThan(30);
    }
  });

  it('red v blue as ever in the plain lab, and a club in its own', () => {
    dressSides();
    expect(labKits('red', 'blue')).toEqual(KIT_BASE);
    expect(labKits('mozzies', 'blue').home).toEqual(dyed(club('mozzies').home));
    expect(labKits('blue', 'red').home).toEqual(labKits('red', 'blue').away);
  });
});
