import { expect, it } from 'vitest';
import { cardOfferView, plantCard, playPickCard } from '../../src/systems/cardWeek';
import { lineupBoosterLabels } from '../../src/systems/matchBoosters';
import { drillChangeLine } from '../../src/systems/partnerDrills';
import { action, eligibleSide, offeredPreparation, preparedLineup, reload } from '../helpers/rogueliteSheet';

const stamina = 46.10000000000004;

async function side(ceiling = 60) {
  const club = await eligibleSide('academy');
  return { ...club, squad: club.squad.map(p => ({
    ...p, stats: { ...p.stats, stamina }, ceilings: { ...p.ceilings, stamina: ceiling },
  })) };
}

it('keeps booster targets, receipts and the saved team sheet readable without rounding the stat', async () => {
  const before = await side();
  const club = action(plantCard(before, 'booster:stamina'));
  const face = cardOfferView(club).cards[0]!;
  const target = face.targets![0]!;
  if (!('label' in target)) throw new Error('Missing booster label');
  const line = 'Stamina 46.1 → 56.1 for ';
  expect(face.detail).toContain(line);
  expect(target.label).toContain(line);
  const played = action(playPickCard(club, 0, target.playerId));
  expect(played.news[0]!.text).toContain(line);
  const saved = reload(played.state);
  expect(lineupBoosterLabels(saved).get(target.playerId)).toContain(line);
  expect(saved.squad.find(p => p.id === target.playerId)!.stats.stamina).toBe(stamina);
});

it('uses the same training numbers on both sides of confirmation, including a partial gain', async () => {
  const before = await side(47.75);
  const offer = action(plantCard(before, 'training:stamina'));
  const target = cardOfferView(offer).cards[0]!.targets![0]!;
  if (!('label' in target)) throw new Error('Missing training label');
  expect(target.label).toBe('Stamina 46.1 → 47.75');
  const played = action(playPickCard(offer, 0, target.playerId));
  expect(played.news[0]!.text).toContain(target.label);
  expect(played.state.squad.find(p => p.id === target.playerId)!.stats.stamina).toBe(47.75);
  expect(before.squad.find(p => p.id === target.playerId)!.stats.stamina).toBe(stamina);
});

it('keeps drill ceilings and preparation exchanges short, without losing a real fraction', async () => {
  const state = preparedLineup(await side());
  const offer = offeredPreparation(state, 'heavyRotation');
  const labels = cardOfferView(offer).cards[0]!.preparation!.rows.map(r => r.label);
  expect(labels.some(label => label.includes('46.1 → 49.1'))).toBe(true);
  expect(labels.some(label => label.includes('46.1 → 44.1'))).toBe(true);
  expect(drillChangeLine({ stat: 'stamina', before: stamina, after: stamina + 1, ceiling: 63.25 }))
    .toBe('Stamina 46.1 → 47.1 · ceiling 63.25');
});

it('leaves ordinary Card Week labels untouched', async () => {
  const { roguelite: _unused, ...regular } = await side();
  const offer = action(plantCard(regular, 'booster:stamina'));
  const target = cardOfferView(offer).cards[0]!.targets![0]!;
  if (!('label' in target)) throw new Error('Missing booster label');
  expect(target.label).toContain(String(stamina) + ' → ' + (stamina + 10));
  expect(action(playPickCard(offer, 0, target.playerId)).news[0]!.text).toContain(target.label);
});
