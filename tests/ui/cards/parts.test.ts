import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STAR_BANDS } from '../../../src/config';
import { CARDS, cardDefById, type CardKind } from '../../../src/data/cards';
import { ROGUELITE_SETS } from '../../../src/data/rogueliteSets';
import { MICK_CARD } from '../../../src/data/mickDerby';
import { playerCardTier } from '../../../src/data/player';
import {
  cardBack, cardFace, miniCard, priceBadge, formatCardPrice, ensureCardPartStyles,
  cardPartStyles, CARD_FAMILY_COLOURS, type CardPrice, type CardView,
} from '../../../src/ui/cards';
import { AA_TEXT, blend, contrastRatio, parseColor } from '../../../src/ui/contrast';
import { COLOR_TOKENS as T } from '../../../src/ui/tokens';
import { StubNode, stubDocument } from '../stubDom';

function stub(node: HTMLElement): StubNode {
  return node as unknown as StubNode;
}

beforeEach(() => {
  stubDocument();
  Object.assign(document, { createElementNS: (_ns: string, tag: string) => new StubNode(tag) });
});
afterEach(() => vi.unstubAllGlobals());

const currency = { kind: 'currency', currency: 'electrolytes', amount: 8, was: 10 } as const;
const mixed = [{ kind: 'cash', amount: 24_500 }, currency] as const;
const club = { family: 'Club', type: 'Staff', title: 'Welfare Manager' } as const;

const shopItems: readonly CardView[] = [
  { family: 'Squad', type: 'Player', title: 'Kade Moana', player: { overall: 72, position: 'WG', age: 23, portraitSrc: 'portrait.png' }, facts: [['$38k a year']], promise: 'Sign', price: mixed },
  { family: 'Squad', type: 'Trait', title: 'Last Line', effect: '+2 defence' },
  { family: 'Squad', type: 'Trait', title: 'Hothead', badTrait: true, effect: '+5% penalty risk' },
  { family: 'Squad', type: 'Trait', title: 'Offload King', bandWord: 'Headline trait', effect: '+2 handling' },
  { family: 'Squad', type: 'Gear', title: 'Nan’s Scarf', facts: [['Worn by Moana']], hint: 'From Show and Tell', promise: 'Worn' },
  { ...club, facts: [['$800 a week']], price: { kind: 'cash', amount: 14000, rate: 'once' }, promise: 'Hire' },
  { ...club, type: 'Attack coach', title: 'Direct attack', facts: [['$800 a week']], hint: 'Staff & Board opens in Round 4' },
  { ...club, type: 'Width play', title: 'Block play', facts: [[{ kind: 'pill', text: 'IQ 62' }]], hint: 'When: off a quick play-the-ball', promise: 'Playbook' },
  { ...club, type: 'Facility', title: 'Training Paddock', level: { current: 2 }, artTag: '2×2', facts: [[{ ...currency, suffix: ' / week' }]], hint: 'Opens Chase the Ute' },
  { ...club, type: 'Sponsor', title: 'Bert’s Tyres', promise: 'Deal', price: { kind: 'pays', amount: 20_000 } },
  { ...club, type: 'Mission', title: 'Show and Tell', artTag: 'Away 1 wk', effect: '+5 supporters', hint: 'Needs a Canteen' },
  { ...club, type: 'Outreach day', title: 'School visit', effect: '+3 supporters', promise: 'Book day', price: [{ kind: 'cash', amount: 800 }, { kind: 'currency', currency: 'snags', amount: 3 }] },
  { family: 'Matchday', type: 'Drill', title: 'Pause It There, Gaz', artTag: 'Paddock', effect: '+2 Footy IQ', price: { kind: 'currency', currency: 'smarts', amount: 4 } },
  { family: 'Special', type: 'Choice', title: 'Ask the board', bandWord: 'Default', facts: [[{ kind: 'pill', text: 'Sure', tone: 'positive' }, { kind: 'pill', text: 'Risk', tone: 'caution' }]], effect: '+2 patience' },
];

function expectParts(view: CardView): void {
  for (const [part, size] of [[cardFace, 'face'], [miniCard, 'mini']] as const) {
    const node = stub(part(view));
    expect(node.getAttribute('data-family')).toBe(view.family);
    expect(node.querySelector('.nrl-cardpart-type')?.textContent).toBe(view.type);
    expect(node.querySelector('.nrl-cardpart-title')?.textContent).toBe(view.title);
    expect(stub(cardBack(size)).getAttribute('aria-label')).toBe('Face-down card');
    expect(stub(cardBack(size)).classList.contains(`nrl-cardpart-${size}`)).toBe(true);
  }
}

describe('shared card faces', () => {
  it('gives every deck kind a family and a type', () => {
    const kinds = {
      player: 'Squad', dilemma: 'Special', staff: 'Club', setPlay: 'Club',
      trait: 'Squad', cash: 'Special', decree: 'Special', recovery: 'Matchday',
      blueprint: 'Club', capBoost: 'Special', training: 'Matchday',
      booster: 'Matchday', sponsor: 'Club', partnerDrill: 'Matchday', preparation: 'Matchday', clubExpense: 'Club',
    } satisfies Record<CardKind, keyof typeof CARD_FAMILY_COLOURS>;

    const all = [...CARDS, ...ROGUELITE_SETS.flatMap(set => set.cards)];
    for (const def of all) {
      expect(def.family, def.id).toBe(kinds[def.kind]);
      expect(def.type.trim(), def.id).not.toBe('');
    }
    expect(new Set(all.map(def => def.kind))).toEqual(new Set(Object.keys(kinds)));
  });

  it('renders the deck and dynamically defined cards from plain data', () => {
    const dynamic = [MICK_CARD, 'steal-player:centre:rival:1', 'steal-play:block-play', 'staff-play:block-play'];
    for (const def of [...CARDS, ...dynamic.map(id => cardDefById(id)!)]) {
      const base = { family: def.family, type: def.type, title: def.title, tier: def.tier };
      expectParts(def.kind === 'player'
        ? { ...base, title: 'Kade Moana', player: { overall: 72, cardName: def.title } }
        : base);
    }
  });

  it.each(shopItems)('renders $type · $title', view => expectParts(view));

  it('uses the draw name for accessibility and the player name on the face', () => {
    const view: CardView = {
      family: 'Squad', type: 'Player', tier: 'common', title: 'Kade Moana', price: mixed,
      player: { overall: 82, cardName: 'Centre off the market', position: 'CE', age: 23, portraitSrc: 'portrait.png' },
    };
    for (const builder of [cardFace, miniCard]) {
      const node = stub(builder(view));
      expect(node.querySelector('.nrl-cardpart-title')?.textContent).toBe('Kade Moana');
      expect(node.querySelector('.nrl-cardpart-portrait')?.getAttribute('src')).toBe('portrait.png');
      expect(node.getAttribute('aria-label')).toBe('Player, Gold, Centre off the market, $24,500 and 8 Protein');
      expect(node.getAttribute('aria-description')).toContain('Kade Moana, 5 stars, Overall rating 82, Age 23');
      expect(node.hasAttribute('data-five-star')).toBe(true);
    }
    expect(stub(cardFace(view)).querySelector('.nrl-cardpart-facts')?.textContent).toContain('Overall 82');
    expect(stub(cardFace(club)).getAttribute('aria-label')).toBe('Staff, Welfare Manager');
  });

  it('keeps player art out of locked and uncollected faces and minis', () => {
    const player: CardView = { family: 'Squad', type: 'Player', title: 'Kade Moana', price: mixed,
      player: { overall: 82, position: 'CE', portraitSrc: 'private.png' } };
    for (const build of [cardFace, miniCard]) {
      const locked = stub(build({ ...player, availability: { kind: 'locked', reason: 'Opens Round 4' } }));
      const unknown = stub(build({ ...player, availability: { kind: 'uncollected' } }));
      for (const card of [locked, unknown]) {
        expect(card.querySelector('.nrl-cardpart-portrait')).toBeNull();
        expect(card.querySelector('[src="private.png"]')).toBeNull();
      }
      expect(locked.getAttribute('aria-description')).toContain('Opens Round 4');
      expect(locked.getAttribute('aria-label')).not.toContain('$24,500');
      expect(unknown.getAttribute('aria-label')).toBe('Player, Not collected yet');
      expect(unknown.words()).not.toContain(player.title);
      expect(unknown.getAttribute('aria-description')).toBeNull();
    }
  });

  it('selects with a single button and keeps unavailable cards visible with reasons', () => {
    const select = vi.fn();
    for (const builder of [cardFace, miniCard]) {
      const active = stub(builder(club, { selected: true, onSelect: select }));
      expect(active.tagName).toBe('BUTTON');
      expect(active.getAttribute('aria-pressed')).toBe('true');
      expect(active.hasAttribute('data-selected')).toBe(true);
      expect(active.all().some(node => node.tagName === 'BUTTON')).toBe(false);
      active.click();

      for (const kind of ['refused', 'locked'] as const) {
        const reason = 'Staff & Board opens in Round 4';
        const off = stub(builder({ ...club, availability: { kind, reason } }, { onSelect: select }));
        // Stays focusable and selectable so the bar can say why (spec §5, §6 Recruit).
        expect(off.disabled).toBe(false);
        expect(off.getAttribute('aria-disabled')).toBe('true');
        expect(off.querySelector('.nrl-cardpart-reason')?.textContent).toBe(reason);
        expect(off.getAttribute('aria-description')).toBe(reason);
        off.click();
      }
    }
    expect(select).toHaveBeenCalledTimes(6);
  });

  it('shows kept, staff source, new, upgrade, alert and undiscovered states', () => {
    const view: CardView = { ...shopItems[2]!, ribbon: 'From your Welfare Manager', chip: { text: 'New', tone: 'new' } };
    const face = stub(cardFace(view));
    expect(face.hasAttribute('data-bad-trait')).toBe(true);
    expect(face.querySelector('.nrl-cardpart-ribbon')?.textContent).toBe('From your Welfare Manager');
    expect(face.querySelector('.nrl-cardpart-chip')?.getAttribute('data-tone')).toBe('new');
    const duplicate = stub(cardFace({ ...view, level: { current: 1, upgrading: true } }));
    expect(duplicate.querySelector('.nrl-cardpart-chip')?.textContent).toBe('Upgrade → II');
    expect(duplicate.querySelectorAll('[data-pip="on"]')).toHaveLength(1);
    expect(duplicate.querySelectorAll('[data-pip="next"]')).toHaveLength(1);
    expect(duplicate.querySelector('.nrl-cardpart-promise')?.textContent).toBe('No hand slot');
    const slotted = stub(cardFace({ ...view, promise: 'Joins now', level: { current: 1, upgrading: true, takesSlot: true } }));
    expect(slotted.querySelector('.nrl-cardpart-chip')?.textContent).toBe('Upgrade → II');
    expect(slotted.querySelector('.nrl-cardpart-promise')?.textContent).toBe('Joins now');
    expect(stub(cardFace({ ...view, availability: { kind: 'kept' } })).querySelector('.nrl-cardpart-stamp')?.textContent).toBe('Kept');

    const unknown = stub(miniCard({ ...view, gearId: 'goldLaces', tier: 'gold', availability: { kind: 'uncollected' } }));
    expect(unknown.getAttribute('aria-label')).toBe('Trait, Not collected yet');
    expect(unknown.querySelector('.nrl-cardpart-question')?.textContent).toBe('?');
    expect(unknown.querySelector('.nrl-cardpart-title')).toBeNull();
    expect(unknown.hasAttribute('data-tier')).toBe(false);
    expect(unknown.querySelector('[data-gear-icon]')).toBeNull();
  });
});

describe('player card tiers', () => {
  it.each([
    [49, 'common', false], [50, 'rare', false], [71, 'rare', false],
    [72, 'gold', false], [81, 'gold', false], [82, 'gold', true],
  ] as const)('at overall %s is %s (holo %s)', (overall, tier, fiveStar) => {
    expect(playerCardTier(overall)).toEqual({ tier, fiveStar });
  });

  it('follows each configured star band', () => {
    for (const { stars, minOverall } of STAR_BANDS) {
      expect(playerCardTier(minOverall)).toEqual({
        tier: stars <= 2.5 ? 'common' : stars <= 4 ? 'rare' : 'gold',
        fiveStar: stars === 5,
      });
    }
  });
});

describe('price badges', () => {
  it.each<[CardPrice, string, string, string]>([
    [{ kind: 'cash', amount: 24_500 }, '$24.5k', '$24,500', 'cash'],
    [{ kind: 'cash', amount: 0 }, 'Free', 'Free', 'free'],
    [{ kind: 'free' }, 'Free', 'Free', 'free'],
    [{ kind: 'pays', amount: 20_000 }, 'Pays $20k', 'Pays $20,000', 'pays'],
    [{ kind: 'gain', amount: 40_000 }, '+$40k', 'Pays $40,000', 'pays'],
    [{ kind: 'short', amount: 3_660 }, 'Need $3.7k', 'Need $3,660', 'short'],
    [{ kind: 'cash', amount: 800, rate: 'week' }, '$800/wk', '$800 per week', 'cash'],
    [{ kind: 'cash', amount: 14_000, rate: 'once' }, '$14k once', '$14,000 once', 'cash'],
  ])('supports %j', (price, short, long, tone) => {
    expect(stub(priceBadge(price)).textContent).toBe(short);
    expect(stub(priceBadge(price)).querySelector('[data-price-tone]')?.getAttribute('data-price-tone')).toBe(tone);
    expect(stub(priceBadge(price, 'long')).textContent).toBe(long);
    expect(formatCardPrice(price)).toBe(long);
  });

  it('uses the club-loop icons and strikes the usual amount in a mixed price', () => {
    for (const form of ['short', 'long'] as const) {
      const badge = stub(priceBadge(mixed, form));
      expect(badge.getAttribute('data-price-form')).toBe(form);
      expect(badge.querySelectorAll('[data-price-tone]')).toHaveLength(2);
      expect(badge.querySelector('.nrl-loop-icon-electrolytes')?.textContent).toContain('<svg');
      const old = badge.querySelector('[data-loop-was="10"]')?.querySelector('.nrl-loop-was');
      expect(old?.tagName).toBe('S');
      expect(old?.textContent).toBe('10');
      expect(badge.querySelector('.nrl-loop-label')?.textContent).toBe(' Protein');
    }
    const cash = stub(priceBadge({ kind: 'cash', amount: 600, was: 800 }));
    expect(cash.querySelector('.nrl-loop-was')?.textContent).toBe('$800');
  });

  it('uses the unlock line for a locked card in place of its price', () => {
    const face = stub(cardFace({ ...club, price: mixed, availability: { kind: 'locked', reason: 'Opens Round 4' } }));
    expect(face.querySelector('.nrl-cardpart-prices')).toBeNull();
    expect(face.getAttribute('aria-label')).toBe('Staff, Welfare Manager');
    expect(face.querySelector('.nrl-cardpart-reason')?.textContent).toBe('Opens Round 4');
  });
});

describe('card styles', () => {
  it('installs the styles once and removes both animations for reduced motion', () => {
    ensureCardPartStyles();
    ensureCardPartStyles();
    expect(stub(document.head).children.filter(node => node.id === 'nrl-cardpart-styles')).toHaveLength(1);
    const reduced = cardPartStyles.split('@media (prefers-reduced-motion: reduce)')[1];
    expect(reduced).toContain('--nrl-cardpart-sweep: none');
    expect(reduced).toContain('--nrl-cardpart-pulse: none');
    expect(reduced).toMatch(/\.nrl-cardpart-foil\s*\{[^}]*display: none/);
  });

  it('meets AA on card text surfaces, including at the brightest part of the foil', () => {
    const tint = (ink: string, alpha: number, paper = T.panel as string) =>
      blend(`rgba(${parseColor(ink).slice(0, 3).join(', ')}, ${alpha})`, paper);
    const pairs: [string, string][] = [
      ...[T.text, T.text2, T.muted].map((ink): [string, string] => [ink, T.panel]),
      ...[T.text, T.muted, T.pos, T.neg].map((ink): [string, string] => [ink, T.raised]),
      ...[T.text, T.text2, T.muted, T.neg, T.accent, '#f2c14e', '#dbe8ff'].map((ink): [string, string] => [ink, T.ink]),
      [T.ink, T.text],
      [T.accent, '#111b38'], [T.accent, T.navy], [T.text, '#111b38'], [T.text, T.navy],
      [T.pos, tint(T.pos, .12)], [T.neg, tint(T.neg, .12)],
      [T.ink, T.alert], [T.text, tint(T.alert, .23)],
      ...Object.values(CARD_FAMILY_COLOURS).flatMap((colour): [string, string][] => [
        [T.ink, colour], [colour, T.panel], [T.text, tint(colour, .23)],
        [colour, tint(colour, .1)],
      ]),
    ];
    for (const [ink, paper] of pairs) {
      expect(contrastRatio(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(AA_TEXT);
      // A white overlay at .34 × .12 bounds the brightness of all sweep colours.
      if (ink !== T.ink) expect(contrastRatio(ink, tint(T.text, .34 * .12, paper)), `${ink} on foiled ${paper}`).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });
});
