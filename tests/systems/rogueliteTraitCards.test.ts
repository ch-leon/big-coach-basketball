import { describe, expect, it } from 'vitest';
import { importSave } from '../../src/core/save';
import type { GameState } from '../../src/core/state';
import { cardFor, deckCards, deckVersion, drawWeights } from '../../src/data/rogueliteDeck';
import { TRAITS_ONE, TRAITS_TWO } from '../../src/data/rogueliteTraits';
import { TRAITS, traitLevel, withTrait } from '../../src/data/traits';
import { cardOfferView, drawOffer, drawRogueliteOpening, openingCardAction, plantCard, playPickCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { traitMult } from '../../src/systems/training';
import { cardTargetRows } from '../../src/ui/cardWeekPresentation';

function value<T>(out: T | string): T {
  if (typeof out === 'string') throw new Error(out);
  return out;
}

const fresh = (seed = 574) => prepareLeagueCareer({ clubName: 'Possums', seed, roguelite: true });
const next = (state: GameState, id: string) => value(plantCard(state, id));
const additions = [...TRAITS_ONE, ...TRAITS_TWO];

describe('dedicated Roguelite traits', () => {
  it.each(additions)('targets, plays and upgrades $title without replacing another trait', async def => {
    const state = await fresh();
    const player = state.squad.find(p => !traitLevel(p.traits, def.trait))!;
    const original = structuredClone(player.traits);
    const first = next(state, def.id);
    const face = cardOfferView(first).cards[0]!;
    const target = cardTargetRows(first, face).find(row => row.playerId === player.id)!;
    expect(target.label).toContain('new → I');
    expect(target.suited).toBe(TRAITS[def.trait].fit?.includes(player.position) ?? true);
    expect(face.trait?.blurb).toBeTruthy();
    expect(typeof playPickCard(first, 0)).toBe('string');
    expect(typeof playPickCard(first, 0, 'gone')).toBe('string');
    let current = first;
    for (const level of [1, 2, 3]) {
      if (level !== 1) {
        current = next(current, def.id);
        const upgrade = cardOfferView(current).cards[0]!;
        expect(upgrade.effect).toContain(player.name);
        expect(typeof playPickCard(current, 0, 'wrong-target')).toBe('string');
      }
      const result = value(playPickCard(current, 0, player.id));
      current = result.state;
      const recipient = current.squad.find(p => p.id === player.id)!;
      expect(traitLevel(recipient.traits, def.trait)).toBe(level);
      expect(recipient.traits.filter(t => t.id !== def.trait)).toEqual(original);
      expect(recipient.stats).toEqual(player.stats);
      expect(current.money).toBe(state.money);
      expect(current.cardWeek!.active.filter(c => c.cardId === def.id)).toHaveLength(1);
      expect(current.cardWeek!.cardTraits.filter(t => t.playerId === player.id && t.trait === def.trait)).toHaveLength(1);
      expect(importSave(JSON.stringify(current)).ok).toBe(true);
    }
    expect(typeof plantCard(current, def.id)).toBe('string');
    expect(player.traits).toEqual(original);
    const legacy = await prepareLeagueCareer({ clubName: 'Possums', seed: 574, cardWeek: true });
    expect(cardFor(legacy, def.id)).toBeUndefined();
    expect(typeof plantCard(legacy, def.id)).toBe('string');
  });

  it('respects the shared trait weight and actually deals every added trait at both sources', async () => {
    const state = await fresh();
    const available = deckCards(deckVersion(state), 'match').filter(card => card.kind === 'trait');
    const weights = drawWeights(deckVersion(state), available)!;
    expect(available.reduce((total, c) => total + weights.get(c)!, 0)).toBeCloseTo(25);
    const weekly = new Set(additions.map(def => def.id));
    const founding = new Set(weekly);
    for (let seed = 1; seed <= 2500 && weekly.size; seed++) {
      const draw = drawOffer({ ...state, cardWeek: { ...state.cardWeek!, rng: Math.imul(seed, 0x9e3779b1) >>> 0 } });
      for (const card of draw.offer!.cards) weekly.delete(card.cardId);
    }
    // Reuse a real allocation, vary the opening card stream only.
    for (let seed = 1; seed <= 1000 && founding.size; seed++) {
      const { pack } = drawRogueliteOpening(state, seed, []);
      for (const card of pack) founding.delete(card.cardId);
    }
    expect([...weekly, ...founding]).toEqual([]);
  });

  it.each(TRAITS_TWO)('shows the existing trigger and position fit for $title', async def => {
    const state = next(await fresh(451), def.id);
    const face = cardOfferView(state).cards[0]!;
    expect(face.trait?.blurb).toBe(TRAITS[def.trait].blurb);
    const targets = cardTargetRows(state, face);
    expect(targets.some(t => t.suited)).toBe(true);
    expect(targets.some(t => !t.suited)).toBe(true);
    if (def.trait === 'bigBoot') {
      const half = state.squad.find(p => p.position === 'halfback')!;
      state.lineup.kicker = half.id;
      expect(cardOfferView(state).cards[0]?.pairingLines?.[0]).toContain(half.name);
    }
    if (def.trait === 'hitman') {
      expect(face.trait?.blurb).toContain('one-on-one');
      expect(TRAITS.brickWall.blurb).toContain('two-man');
    }
  });

  it('shows the training effect for a natural Workhorse and skips capped recipients', async () => {
    const state = next(await fresh(12), 'workhorse');
    const [first, max] = state.squad;
    first.traits = withTrait(first.traits.filter(t => t.id !== 'workhorse'), 'workhorse', 1);
    max.traits = withTrait(max.traits, 'workhorse', 3);
    const face = cardOfferView(state).cards[0]!;
    expect(face.trait?.blurb).toContain('Training XP · I ×1.2 · II ×1.32 · III ×1.44');
    expect(face.targets?.find(t => t.playerId === first.id)).toMatchObject({ current: 1, level: 2 });
    expect(face.targets?.some(t => t.playerId === max.id)).toBe(false);
    expect(typeof playPickCard(state, 0, max.id)).toBe('string');
    const after = value(playPickCard(state, 0, first.id)).state.squad.find(p => p.id === first.id)!;
    expect(traitMult(after) / traitMult(first)).toBeCloseTo(1.32 / 1.2);
  });

  it.each(['jets', 'offloadKing'] as const)('shows support and the missing office after applying %s first', async id => {
    const state = await fresh();
    const prop = state.squad.find(p => p.position === 'prop')!;
    const back = state.squad.find(p => p.position === 'fullback')!;
    for (const p of state.squad) p.traits = p.traits.filter(t => t.id !== 'jets' && t.id !== 'offloadKing');
    const opening = state.roguelite!.opening;
    opening.confirmed = true;
    opening.pack = [{ kind: 'trait', cardId: 'jets' }, { kind: 'trait', cardId: 'offloadKing' }];
    opening.remaining = ['jets', 'offloadKing'];
    const target = (trait: string) => trait === 'jets' ? back : prop;
    const first = value(openingCardAction(state, id, 'play', target(id).id)).state;
    const other = id === 'jets' ? 'offloadKing' : 'jets';
    const face = cardOfferView(next(first, other)).cards[0]!;
    const hint = face.pairingLines!.join(' ');
    expect(hint).toContain(prop.name);
    expect(hint).toContain(back.name);
    expect(hint).toContain('Coach’s Office');
    const second = value(openingCardAction(first, other, 'play', target(other).id)).state;
    expect(second.roguelite!.opening.remaining).toEqual([]);
    expect(second.cardWeek!.active.map(c => c.cardId)).toEqual([id, other]);
  });
});
