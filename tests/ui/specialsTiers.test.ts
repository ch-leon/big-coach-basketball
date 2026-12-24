// Specials 5/6 (#1584): trait levels I, II and III show as the card design's Common, Rare
// and Gold on the player card, the gear card and the rival squad's table. Display only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../src/art/portrait', async original => ({ ...await original<typeof import('../../src/art/portrait')>(), portraitDataUrl: () => '' }));
import { StubNode, stubDocument } from './stubDom';
import { bus } from '../../src/core/events';
import { createNewGame, getState, setState, type Player, type RivalClub } from '../../src/core/state';
import { GEAR, gearDef } from '../../src/data/gear';
import { playerCardTier } from '../../src/data/player';
import { playerTraitTier, type TraitInstance } from '../../src/data/traits';
import { initLeague } from '../../src/systems/fixtures';
import { cardFace, CARD_TIER_FRAMES } from '../../src/ui/cards';
import { CARD_TIER_FRAMES as FRAMES, tierFrameImage } from '../../src/ui/cards/tierFrames';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { gearTier } from '../../src/ui/gearCopy';
import { PARTS_CSS, playerCard } from '../../src/ui/parts';
import { openRivalSquad, rivalSquadRows } from '../../src/ui/screens/rivalSquad';

const node = (n: unknown): StubNode => n as StubNode;
const card = (tier?: 'common' | 'rare' | 'gold') => node(playerCard({
  portrait: '', name: 'J. Mere', stars: 4, position: 'FB', fitness: { tone: 'pos', word: 'Fit 92%' }, ...(tier ? { tier } : {}),
}));

beforeEach(() => {
  bus.clear();
  stubDocument();
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { closeModal(); closeScreen(); bus.clear(); vi.unstubAllGlobals(); });

describe("a player card's tier", () => {
  it.each([
    [[], undefined],
    [[{ id: 'jets', level: 1 }], 'common'],
    [[{ id: 'jets', level: 1 }, { id: 'shadow', level: 2 }], 'rare'],
    [[{ id: 'shadow', level: 2 }, { id: 'jets', level: 3 }], 'gold'],
    // A downside is not a frame: Hothead III alone is no tier, beside Jets I it is Common.
    [[{ id: 'hothead', level: 3 }], undefined],
    [[{ id: 'hothead', level: 3 }, { id: 'jets', level: 1 }], 'common'],
  ] as [TraitInstance[], string | undefined][])('%j is %s', (traits, tier) => {
    expect(playerTraitTier(traits)).toBe(tier);
  });

  it('wears the frame and says the tier, after the stars', () => {
    const gold = card('gold');
    expect(gold.attrs['data-tier']).toBe('gold');
    expect(gold.attrs['aria-label']).toBe('J. Mere, FB, 4 stars, Gold traits, Fit 92%');
    expect(card('rare').attrs['data-tier']).toBe('rare');
    const plain = card();
    expect(plain.attrs['data-tier']).toBeUndefined();
    expect(plain.attrs['aria-label']).toBe('J. Mere, FB, 4 stars, Fit 92%');
  });

  it("draws each tier with the card design's own frame, over the edge so a screen's ring still shows", () => {
    for (const tier of ['common', 'rare', 'gold'] as const)
      expect(PARTS_CSS).toContain(`.nrl-pcard[data-tier="${tier}"] { --nrl-pcard-frame: ${tierFrameImage(tier)}; }`);
    expect(PARTS_CSS).toMatch(/\.nrl-pcard\[data-tier\]::after \{[^}]*pointer-events: none/);
    expect(tierFrameImage('common')).toBe(`linear-gradient(${FRAMES.common}, ${FRAMES.common})`);
    expect(tierFrameImage('gold')).toBe(FRAMES.gold);
  });

  it("leaves Card Week's player cards on their rating's tier and the five-star holo", () => {
    expect(CARD_TIER_FRAMES).toBe(FRAMES);
    for (const overall of [40, 70, 99]) {
      const face = node(cardFace({ family: 'Squad', type: 'Player', title: 'J. Mere', tier: 'common', player: { overall } }));
      const { tier, fiveStar } = playerCardTier(overall);
      expect(face.attrs['data-tier']).toBe(tier);
      expect('data-five-star' in face.attrs).toBe(fiveStar);
    }
    expect(playerCardTier(99).fiveStar).toBe(true);
  });
});

describe("a gear card's tier", () => {
  it("is its lent trait's level, and Common for gear that lends nothing", () => {
    expect(gearTier(gearDef('kevsLastPair'))).toBe('rare');
    expect(gearTier(gearDef('goFasters'))).toBe('gold');
    for (const item of GEAR.filter(g => !g.lend)) expect(gearTier(item)).toBe('common');
  });
});

describe("the rival squad's tiers", () => {
  const traits: TraitInstance[] = [{ id: 'jets', level: 3 }, { id: 'shadow', level: 2 }, { id: 'marksman', level: 1 }];
  const withStar = (club: RivalClub): RivalClub => {
    const squad = club.squad!.map((p: Player) => ({ ...p, traits: [] as TraitInstance[] }));
    squad[0] = { ...squad[0]!, traits };
    return { ...club, squad };
  };

  beforeEach(() => {
    setState(createNewGame('Test Club', 2301));
    initLeague(getState());
  });

  it('gives each trait in a row its tier label', () => {
    const club = withStar(getState().league.clubs.find((c) => c.squad?.length)!);
    const star = rivalSquadRows(club).find((r) => r.id === club.squad![0]!.id)!;
    expect(star.traits).toBe('Jets III · Shadow II · Marksman I');
    expect(star.tiers.map((t) => t.label)).toEqual(['Jets III, Gold', 'Shadow II, Rare', 'Marksman I, Common']);
  });

  it('frames the star on the court and each of his chips in the table', () => {
    const club = withStar(getState().league.clubs.find((c) => c.squad?.length)!);
    setState({ league: { ...getState().league, clubs: getState().league.clubs.map((c) => (c.id === club.id ? club : c)) } });
    const id = club.squad![0]!.id;
    const screen = node(openRivalSquad(club));
    const onCourt = screen.querySelector(`[data-player-open="${id}"]`);
    expect(onCourt?.attrs['data-tier']).toBe('gold');
    // Nobody else holds a trait, so no other card is framed.
    expect(screen.querySelectorAll('.nrl-pcard').filter((c) => c.attrs['data-tier']).length).toBe(1);
    screen.all().find((n) => n.tagName === 'BUTTON' && (n.textContent ?? '').startsWith('List'))!.click();
    const chips = node(document.body).querySelectorAll('.nrl-rival-traits').flatMap((td) => td.querySelectorAll('.nrl-chip'));
    expect(chips.map((c) => [c.textContent, c.attrs['data-tier'], c.attrs['aria-label']])).toEqual([
      ['Jets III', 'gold', 'Jets III, Gold'], ['Shadow II', 'rare', 'Shadow II, Rare'], ['Marksman I', 'common', 'Marksman I, Common'],
    ]);
  });
});
