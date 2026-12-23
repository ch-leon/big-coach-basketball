import { afterEach, expect, it, vi } from 'vitest';
import { SPECIALISTS_EDGES, SPECIALISTS_MIDDLE, SPECIALISTS_ONE } from '../../src/data/rogueliteSpecialists';
import { TRAITS } from '../../src/data/traits';
import { cardFloorMan, cardOfferView, openingCardView, plantCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { cardFacts } from '../../src/ui/cardWeekPresentation';
import { POSITION_SHORT } from '../../src/systems/lineup';
import { fmtMoney } from '../../src/utils/money';
import { stubDocument } from './stubDom';

afterEach(() => vi.unstubAllGlobals());

it('shows the actual signing fee, wage, strengths, weak spot and role on each specialist face', async () => {
  stubDocument();
  const waiting = new Set([...SPECIALISTS_ONE, ...SPECIALISTS_EDGES, ...SPECIALISTS_MIDDLE]);
  for (const seed of [7, 30, 60, 574]) {
    const state = await prepareLeagueCareer({ clubName: 'Local', seed, roguelite: true });
    state.roguelite!.opening = { ...state.roguelite!.opening, confirmed: true, remaining: [] };
    for (const def of waiting) {
      const pick = plantCard(state, def.id);
      if (typeof pick === 'string') continue;
      const face = cardOfferView(pick).cards[0]!;
      const card = cardFacts(face);
      const { name, position, age } = def.profile;
      const description = card.querySelector('.nrl-cardpart')?.getAttribute('aria-description');
      const fee = def.tier[0]!.toUpperCase() + def.tier.slice(1) + ' fee · ' + fmtMoney(face.price);
      for (const text of [def.title, name, 'Age ' + age, fee, fmtMoney(face.player!.salary) + ' a year',
        face.specialist!.strengths, 'Weak spot · ' + face.specialist!.weakness, def.role,
        TRAITS[def.signature].name + ' I', face.floor!.line]) {
        expect(card.textContent).toContain(text);
        expect(description).toContain(text);
      }
      expect(card.textContent).toContain(POSITION_SHORT[position]);
      expect(description).toContain(position);
      waiting.delete(def);
    }
    if (!waiting.size) break;
  }
  expect([...waiting]).toEqual([]);
});

it('shows and announces why the Academy can hold a shared founding centre', async () => {
  stubDocument();
  const state = await prepareLeagueCareer({
    clubName: 'Academy', seed: 3, startingClub: 'academy', roguelite: true, deckVersionForQA: 3, difficulty: 'normal',
  });
  const pack = state.roguelite!.opening.pack;
  const index = pack.findIndex(card => card.cardId === 'specialist:wonderkid');
  const face = openingCardView(state, pack[index]!, index);
  const incumbent = cardFloorMan(state.squad, 'centre');
  const card = cardFacts(face);
  const description = card.querySelector('.nrl-cardpart')?.getAttribute('aria-description');
  for (const text of [`${incumbent.man!.name} ${incumbent.rating}`, 'Kobi Berrigan (47)', 'Hold for a squad change']) {
    expect(card.textContent).toContain(text);
    expect(description).toContain(text);
  }
});
