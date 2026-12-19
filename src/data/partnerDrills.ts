import type { CardBase, TrainingCardDef } from './cards';

export type DrillStat = TrainingCardDef['stat'];
export type PartnerRole = 'half' | 'outside back' | 'middle' | 'hooker' | 'mentor' | 'junior'
  | 'bench' | 'starter' | 'second-rower' | 'centre';
interface Assignment {
  role: PartnerRole;
  gains: readonly DrillStat[];
  fatigue?: number;
}

export interface PartnerDrillCardDef extends CardBase {
  kind: 'partnerDrill';
  effect: string;
  pair: readonly [Assignment, Assignment];
}

const chase = { role: 'outside back', gains: ['stamina'] } as const;
const mentorCost = 5;

/** Weekly, one use. No Assistant Coach supply or founding copies. */
export const PARTNER_DRILLS: readonly PartnerDrillCardDef[] = ([
  { id: 'drawAndPass', title: 'Draw and Pass', effect: 'Half +1 Footy IQ. Outside back +1 speed.',
    pair: [{ role: 'half', gains: ['footyIQ'] }, { role: 'outside back', gains: ['speed'] }] },
  { id: 'chaseInPairs', title: 'Chase in Pairs', effect: 'Two outside backs gain 1 stamina each. Cover in the starting nine counts.',
    pair: [chase, chase] },
  { id: 'hitTheBags', title: 'Hit the Bags', effect: 'Prop or lock +1 strength. Hooker +1 stamina.',
    pair: [{ role: 'middle', gains: ['strength'] }, { role: 'hooker', gains: ['stamina'] }] },
  { id: 'mentorSession', title: 'Mentor Session',
    effect: `Junior (21 or under) +1 Footy IQ and stamina. Mentor (30+) takes ${mentorCost} fatigue.`,
    pair: [{ role: 'mentor', gains: [], fatigue: mentorCost }, { role: 'junior', gains: ['footyIQ', 'stamina'] }] },
  { id: 'coverTraining', title: 'Cover Training', effect: 'Bench +1 Footy IQ. Starter in a related position +1 strength.',
    pair: [{ role: 'bench', gains: ['footyIQ'] }, { role: 'starter', gains: ['strength'] }] },
  { id: 'edgeCombination', title: 'Edge Combination', effect: 'Second-rower +1 speed. Centre +1 strength.',
    pair: [{ role: 'second-rower', gains: ['speed'] }, { role: 'centre', gains: ['strength'] }] },
] satisfies Pick<PartnerDrillCardDef, 'id' | 'title' | 'effect' | 'pair'>[]).map(drill => ({
  ...drill, kind: 'partnerDrill', family: 'Matchday', type: 'Partner drill', tier: 'common', weight: 3,
}));
